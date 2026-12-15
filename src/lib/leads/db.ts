import "server-only";

// Penyimpanan leads chat di Neon.
// - chat_leads : satu baris per kontak (snapshot terakhir dari extension; diganti utuh setiap kiriman)
// - chat_state : info sync, channel, kelengkapan data per hari (satu baris)
// - chat_edits : edit dari website (keluarkan / ubah tanggal) yang belum dikonfirmasi extension
// Tabel dibuat otomatis bila belum ada (juga tercatat di db/schema.sql).

import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { inboxReach, type DeviceInfo, type Lead, type LeadEdit, type ReachMark, type Snapshot } from "./model";

type Sql = NeonQueryFunction<false, false>;

let ready: Promise<void> | null = null;
function ensure(sql: Sql) {
  ready ??= (async () => {
    await sql`create table if not exists chat_leads (key text primary key, day text not null, channel text not null, data jsonb not null)`;
    await sql`create index if not exists chat_leads_day_idx on chat_leads (day)`;
    await sql`create table if not exists chat_state (id int primary key, data jsonb not null, pushed_at timestamptz not null default now())`;
    await sql`create table if not exists chat_edits (key text primary key, excluded boolean, day text, at bigint not null)`;
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}
function db(): Sql | null {
  return process.env.DATABASE_URL ? neon(process.env.DATABASE_URL) : null;
}
export const leadsDbReady = () => Boolean(process.env.DATABASE_URL);

/** Simpan snapshot dari extension (ganti semua lead) dan hapus edit yang sudah diterapkan extension. */
export async function saveSnapshot(snapshot: Snapshot, ack: { key: string; at: number }[]) {
  const sql = db();
  if (!sql) throw new Error("DATABASE_URL kosong");
  await ensure(sql);
  const { leads, ...rest } = snapshot;
  // batas baca inbox dipertahankan antar kiriman (lastActive kontak lama bergeser maju saat ia chat lagi)
  const prev = (await sql`select data->'reach' as reach from chat_state where id = 1`) as { reach: Record<string, ReachMark> | null }[];
  const state = { ...rest, reach: inboxReach(leads, prev[0]?.reach) };
  const rows = JSON.stringify(leads.map((l) => ({ key: l.key, day: l.day, channel: l.channel, data: l })));
  await sql.transaction([
    sql`delete from chat_leads`,
    sql`insert into chat_leads (key, day, channel, data)
        select key, day, channel, data from jsonb_to_recordset(${rows}::jsonb) as x(key text, day text, channel text, data jsonb)
        on conflict (key) do update set day = excluded.day, channel = excluded.channel, data = excluded.data`,
    sql`insert into chat_state (id, data, pushed_at) values (1, ${JSON.stringify(state)}::jsonb, now())
        on conflict (id) do update set data = excluded.data, pushed_at = now()`,
    sql`delete from chat_edits e using jsonb_to_recordset(${JSON.stringify(ack)}::jsonb) as a(key text, at bigint)
        where e.key = a.key and e.at = a.at`,
  ]);
  return { stored: leads.length };
}

/** Perangkat utama saat ini (pengirim snapshot terakhir) & waktu kirimnya. */
export async function currentDevice(): Promise<{ device: DeviceInfo | null; at: number | null; hasData: boolean }> {
  const sql = db();
  if (!sql) return { device: null, at: null, hasData: false };
  await ensure(sql);
  const rows = (await sql`select (select data->'device' from chat_state where id = 1) as device,
                                 (select pushed_at from chat_state where id = 1) as pushed_at,
                                 exists (select 1 from chat_leads) as has_data`) as { device: DeviceInfo | null; pushed_at: string | Date | null; has_data: boolean }[];
  const r = rows[0];
  return { device: r?.device ?? null, at: r?.pushed_at ? new Date(r.pushed_at).getTime() : null, hasData: !!r?.has_data };
}

export async function listEdits(): Promise<LeadEdit[]> {
  const sql = db();
  if (!sql) return [];
  await ensure(sql);
  const rows = (await sql`select key, excluded, day, at from chat_edits order by at`) as { key: string; excluded: boolean | null; day: string | null; at: string | number }[];
  return rows.map((r) => ({ key: r.key, excluded: r.excluded, day: r.day, at: Number(r.at) }));
}

/** Edit dari website. day: "YYYY-MM-DD" = pindah tanggal, "" = kembalikan ke tanggal otomatis, null = tidak diubah. */
export async function saveEdit(key: string, patch: { excluded?: boolean | null; day?: string | null }) {
  const sql = db();
  if (!sql) throw new Error("DATABASE_URL kosong");
  await ensure(sql);
  const at = Date.now();
  await sql`insert into chat_edits (key, excluded, day, at) values (${key}, ${patch.excluded ?? null}, ${patch.day ?? null}, ${at})
            on conflict (key) do update set excluded = coalesce(excluded.excluded, chat_edits.excluded),
              day = coalesce(excluded.day, chat_edits.day), at = excluded.at`;
  return at;
}

export type LeadsData = { snapshot: (Snapshot & { receivedAt: number }) | null; edits: LeadEdit[] };

export async function loadLeads(): Promise<LeadsData> {
  const sql = db();
  if (!sql) return { snapshot: null, edits: [] };
  await ensure(sql);
  const [state, leads, edits] = await Promise.all([
    sql`select data, pushed_at from chat_state where id = 1`,
    sql`select data from chat_leads`,
    listEdits(),
  ]);
  if (!state.length) return { snapshot: null, edits };
  const s = state[0] as { data: Omit<Snapshot, "leads">; pushed_at: string | Date };
  return {
    snapshot: { ...s.data, leads: leads.map((r) => (r as { data: Lead }).data), receivedAt: new Date(s.pushed_at).getTime() },
    edits,
  };
}

export async function leadsSummary() {
  const sql = db();
  if (!sql) return null;
  await ensure(sql);
  const r = (await sql`select (select count(*)::int from chat_leads) as n, (select pushed_at from chat_state where id = 1) as at`) as { n: number; at: string | null }[];
  return { leads: r[0]?.n ?? 0, pushedAt: r[0]?.at ? new Date(r[0].at).getTime() : null };
}
