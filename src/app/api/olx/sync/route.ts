// Sync katalog OLX OTOMATIS dari extension MS Leads Tracker (Chrome perangkat utama, tiap jam sesuai jadwal auto-sync).
// OLX menolak akses dari server, jadi extension yang membaca iklan akun OLX showroom lalu mengirimnya ke sini.
// Kunci: "Authorization: Bearer <kunci sambungan>" — sama dengan /api/leads/ingest.
// GET  = ID penjual OLX & ID iklan yang sudah ada di katalog (extension hanya mengirim iklan yang perlu).
// POST = { items, device?, version? } → samakan katalog (harga, deskripsi, data, status, foto sampul) dan
//        tambahkan iklan mobil baru lengkap dengan foto & deskripsi (status Ready).

import { revalidateTag } from "next/cache";
import { checkBearer } from "@/lib/admin-auth";
import { importListing } from "@/lib/olx/import";
import { normalizeOlx, OlxParseError } from "@/lib/olx/parse";
import { runOlxSync } from "@/lib/olx/run";
import { olxSellerIds } from "@/lib/olx/sellers";
import { recentOlxRuns, saveOlxRun, type OlxAutoRun } from "@/lib/olx/sync-log";
import { readStoredCars, storageWritable } from "@/lib/store/local";

export const maxDuration = 300;

/** Lewat dari ini tidak memulai impor mobil baru lagi (tiap mobil bisa ±20 foto); sisanya di kiriman berikutnya. */
const IMPORT_BUDGET_MS = 180_000;

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const label = (v: unknown, max = 80) => (typeof v === "string" ? v.slice(0, max) : null);

function gate(req: Request) {
  const g = checkBearer(req.headers.get("authorization"));
  if (g === "unconfigured") return json({ ok: false, error: "Admin belum diaktifkan (ADMIN_PASSWORD kosong)" }, 503);
  if (g === "denied") return json({ ok: false, error: "Kunci sambungan salah" }, 401);
  if (!storageWritable()) return json({ ok: false, error: "Penyimpanan belum tersambung" }, 503);
  return null;
}

export async function GET(req: Request) {
  const bad = gate(req);
  if (bad) return bad;
  const [cars, runs] = await Promise.all([readStoredCars(), recentOlxRuns(1)]);
  return json({
    ok: true,
    sellers: olxSellerIds(),
    known: cars.map((c) => c.olx.listingId).filter(Boolean),
    last: runs[0] ? { at: runs[0].at, ok: runs[0].ok } : null,
  });
}

export async function POST(req: Request) {
  const started = Date.now();
  const bad = gate(req);
  if (bad) return bad;
  const text = await req.text();
  if (text.length > 4_000_000) return json({ ok: false, error: "Kiriman terlalu besar" }, 413);
  let body: { items?: unknown; device?: unknown; version?: unknown; error?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return json({ ok: false, error: "Bukan JSON" }, 400);
  }
  const run: OlxAutoRun = { at: new Date().toISOString(), ok: false, device: label(body?.device), version: label(body?.version, 20) };

  // extension gagal membaca OLX → cukup dicatat, supaya terlihat di /admin/katalog
  const extError = label(body?.error, 300);
  if (extError && !Array.isArray(body?.items)) {
    await saveOlxRun({ ...run, error: extError }).catch(() => {});
    return json({ ok: true, logged: true });
  }
  if (!Array.isArray(body?.items)) return json({ ok: false, error: "items harus berupa daftar iklan" }, 400);

  try {
    const res = await runOlxSync(body?.items, false);
    if (!res.ok) {
      await saveOlxRun({ ...run, error: res.error }).catch(() => {});
      return json(res, 422);
    }

    const added: NonNullable<OlxAutoRun["added"]> = [];
    let pending = 0;
    for (const ad of res.newAds) {
      if (Date.now() - started > IMPORT_BUDGET_MS) {
        pending++;
        continue;
      }
      try {
        const r = await importListing(normalizeOlx(ad.payload), "ready");
        added.push({ title: ad.title, ok: true, text: `${r.id} · ${r.photos} foto` });
      } catch (e) {
        const msg = e instanceof OlxParseError ? e.message : (e as Error).message;
        added.push({ title: ad.title, ok: false, text: `Gagal ditambahkan: ${msg}` });
      }
    }

    // perubahan langsung tampil di landing page (pengunjung berikutnya tidak melihat data lama)
    if (res.updated.length || added.some((a) => a.ok)) revalidateTag("cars", { expire: 0 });

    Object.assign(run, {
      ok: true,
      read: res.read,
      checked: res.checked,
      updated: res.updated,
      added,
      pending,
      warnings: res.warnings,
      errors: res.errors,
    } satisfies Partial<OlxAutoRun>);
    await saveOlxRun(run).catch((e) => console.error("[olx/sync] log", e));
    return json({
      ok: true,
      read: res.read,
      checked: res.checked,
      updated: res.updated.length,
      added: added.filter((a) => a.ok).length,
      failed: added.filter((a) => !a.ok).length + res.errors.length,
      pending,
      warnings: res.warnings.length,
    });
  } catch (e) {
    console.error("[olx/sync]", e);
    await saveOlxRun({ ...run, error: `Gagal: ${(e as Error).message}` }).catch(() => {});
    return json({ ok: false, error: "Gagal menyamakan katalog" }, 500);
  }
}
