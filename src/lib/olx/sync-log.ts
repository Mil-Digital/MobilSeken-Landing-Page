import "server-only";

// Riwayat sync katalog OLX otomatis (extension MS Leads Tracker → /api/olx/sync), ditampilkan di /admin/katalog.
// Tabel dibuat otomatis bila belum ada (juga tercatat di db/schema.sql). Hanya ±300 catatan terakhir disimpan.

import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

type Sql = NeonQueryFunction<false, false>;

export type OlxAutoRun = {
  at: string;
  ok: boolean;
  error?: string;
  read?: number;
  checked?: number;
  updated?: { id: string; name: string; changes: string[] }[];
  added?: { title: string; ok: boolean; text: string }[];
  /** Iklan baru yang belum sempat diproses (batas waktu), dilanjutkan kiriman berikutnya. */
  pending?: number;
  warnings?: { id: string; name: string; text: string }[];
  errors?: { id: string; name: string; text: string }[];
  device?: string | null;
  version?: string | null;
};

let ready: Promise<void> | null = null;
function ensure(sql: Sql) {
  ready ??= (async () => {
    await sql`create table if not exists olx_sync_log (id bigserial primary key, at timestamptz not null default now(), data jsonb not null)`;
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}
const db = (): Sql | null => (process.env.DATABASE_URL ? neon(process.env.DATABASE_URL) : null);

export async function saveOlxRun(run: OlxAutoRun) {
  const sql = db();
  if (!sql) return;
  await ensure(sql);
  await sql`insert into olx_sync_log (at, data) values (${run.at}, ${JSON.stringify(run)}::jsonb)`;
  await sql`delete from olx_sync_log where id <= (select id from olx_sync_log order by id desc offset 300 limit 1)`;
}

/** Catatan sync otomatis terbaru (paling baru dulu). */
export async function recentOlxRuns(limit = 40): Promise<OlxAutoRun[]> {
  const sql = db();
  if (!sql) return [];
  try {
    await ensure(sql);
    const rows = (await sql`select data from olx_sync_log order by id desc limit ${limit}`) as { data: OlxAutoRun }[];
    return rows.map((r) => r.data);
  } catch (e) {
    console.error("[olx_sync_log]", e);
    return [];
  }
}
