// Menerima snapshot lead dari extension MS Leads Tracker (Chrome) dan mengembalikan edit dari website.
// Kunci: header "Authorization: Bearer <ADMIN_PASSWORD>" (password yang sama dengan halaman /admin).
// GET = tes koneksi (jumlah lead tersimpan). Isi chat tidak disimpan, hanya cuplikan pesan terakhir.

import { checkBearer } from "@/lib/admin-auth";
import { currentDevice, leadsDbReady, leadsSummary, listEdits, saveSnapshot } from "@/lib/leads/db";
import { deviceGate, IngestBody, toSnapshot } from "@/lib/leads/ingest";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

function gate(req: Request) {
  const g = checkBearer(req.headers.get("authorization"));
  if (g === "unconfigured") return json({ ok: false, error: "Admin belum diaktifkan (ADMIN_PASSWORD kosong)" }, 503);
  if (g === "denied") return json({ ok: false, error: "Password admin salah" }, 401);
  if (!leadsDbReady()) return json({ ok: false, error: "Database belum tersambung" }, 503);
  return null;
}

export async function GET(req: Request) {
  const bad = gate(req);
  if (bad) return bad;
  const s = await leadsSummary();
  return json({ ok: true, leads: s?.leads ?? 0, pushedAt: s?.pushedAt ?? null });
}

export async function POST(req: Request) {
  const bad = gate(req);
  if (bad) return bad;
  const text = await req.text();
  if (text.length > 8_000_000) return json({ ok: false, error: "Kiriman terlalu besar" }, 413);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return json({ ok: false, error: "Bukan JSON" }, 400);
  }
  const parsed = IngestBody.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return json({ ok: false, error: `Format data tidak dikenali (${first?.path.join(".")}: ${first?.message})` }, 400);
  }
  const { snapshot, ack, takeover } = toSnapshot(parsed.data);
  try {
    // hanya perangkat utama yang boleh mengganti data (lihat deviceGate)
    const cur = await currentDevice();
    const g = deviceGate(cur.device, cur.pushedAt, snapshot.device ?? null, takeover, snapshot.tz);
    if (!g.ok) return json({ ok: false, code: g.code, error: g.error, primary: g.primary }, 409);
    const r = await saveSnapshot(snapshot, ack);
    const edits = await listEdits();
    return json({ ok: true, stored: r.stored, edits: edits.map((e) => ({ id: `${e.key}@${e.at}`, ...e })) });
  } catch (e) {
    console.error("[leads/ingest]", e);
    return json({ ok: false, error: "Gagal menyimpan ke database" }, 500);
  }
}
