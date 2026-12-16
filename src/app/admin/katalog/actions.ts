"use server";

import { updateTag } from "next/cache";
import { headers } from "next/headers";
import { checkAdmin } from "@/lib/admin-auth";
import { priceShort } from "@/lib/format";
import { olxSellerIds } from "@/lib/olx/sellers";
import { applyOlxSync } from "@/lib/olx/sync";
import { describeChange, planOlxSync, statusWarning, type NewAd } from "@/lib/olx/sync-plan";
import { readStoredCars, storageWritable } from "@/lib/store/local";

export type OlxSyncResult =
  | {
      ok: true;
      /** true = hanya pemeriksaan ("Cek dulu"), tidak ada yang disimpan. */
      dryRun: boolean;
      read: number;
      checked: number;
      updated: { id: string; name: string; changes: string[] }[];
      warnings: { id: string; name: string; text: string }[];
      errors: { id: string; name: string; text: string }[];
      /** Iklan mobil aktif yang belum ada di website (payload dipakai importFromOlx). */
      newAds: NewAd[];
      skipped: { title: string; reason: string }[];
    }
  | { ok: false; error: string };

/**
 * "Sync dengan OLX": data iklan dibaca extension MS Leads Tracker di Chrome admin (OLX menolak akses dari server),
 * lalu di sini disamakan ke katalog: harga, deskripsi, data mobil, status iklan, dan foto sampul.
 * Iklan mobil baru dikembalikan ke halaman untuk ditambahkan satu per satu (importFromOlx).
 */
export async function syncOlxCatalog(items: unknown, dryRun = false): Promise<OlxSyncResult> {
  const gate = checkAdmin((await headers()).get("authorization"));
  if (gate !== "ok" && gate !== "open") return { ok: false, error: "Sesi admin tidak valid. Muat ulang halaman lalu login." };
  if (!Array.isArray(items) || items.length > 2000) return { ok: false, error: "Data iklan OLX tidak valid." };
  if (!storageWritable()) return { ok: false, error: "Penyimpanan belum tersambung." };

  const stored = await readStoredCars();
  const plan = planOlxSync(stored, items, olxSellerIds());
  if (plan.read === 0) return { ok: false, error: "Tidak ada iklan akun OLX MS Garage yang terbaca. Pastikan Chrome ini login OLX lalu coba lagi." };

  const applied = await applyOlxSync(plan.cars, dryRun === true);
  if (dryRun !== true) updateTag("cars");

  const name = (c: { brand: string; model: string; year: number }) => `${c.brand} ${c.model} ${c.year}`;
  return {
    ok: true,
    dryRun: dryRun === true,
    read: plan.read,
    checked: applied.length,
    updated: applied
      .filter((a) => a.changes.length)
      .map((a) => ({ id: a.car.id, name: name(a.car), changes: a.changes.map((c) => describeChange(c, priceShort)) })),
    warnings: applied.flatMap((a) => {
      const text = statusWarning(a.car.status, a.olxStatus);
      return text ? [{ id: a.car.id, name: name(a.car), text }] : [];
    }),
    errors: applied.flatMap((a) => (a.error ? [{ id: a.car.id, name: name(a.car), text: a.error }] : [])),
    newAds: plan.newAds,
    skipped: plan.skipped,
  };
}
