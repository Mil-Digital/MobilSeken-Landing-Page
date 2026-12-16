import "server-only";

// Satu proses "Sync dengan OLX" untuk tombol di /admin/katalog dan sync otomatis dari extension (/api/olx/sync):
// rencana (sync-plan) → terapkan ke database & Blob (sync) → ringkasan yang bisa ditampilkan.

import { priceShort } from "@/lib/format";
import { olxSellerIds } from "@/lib/olx/sellers";
import { applyOlxSync } from "@/lib/olx/sync";
import { describeChange, planOlxSync, statusWarning, type NewAd } from "@/lib/olx/sync-plan";
import { readStoredCars, storageWritable } from "@/lib/store/local";

export type OlxSyncReport = {
  /** true = hanya pemeriksaan ("Cek dulu"), tidak ada yang disimpan. */
  dryRun: boolean;
  read: number;
  checked: number;
  updated: { id: string; name: string; changes: string[] }[];
  warnings: { id: string; name: string; text: string }[];
  errors: { id: string; name: string; text: string }[];
  /** Iklan mobil aktif yang belum ada di website (payload dipakai untuk impor). */
  newAds: NewAd[];
  skipped: { title: string; reason: string }[];
};

export type OlxSyncResult = ({ ok: true } & OlxSyncReport) | { ok: false; error: string };

const carName = (c: { brand: string; model: string; year: number }) => `${c.brand} ${c.model} ${c.year}`;

export async function runOlxSync(items: unknown, dryRun: boolean): Promise<OlxSyncResult> {
  if (!Array.isArray(items) || items.length > 2000) return { ok: false, error: "Data iklan OLX tidak valid." };
  if (!storageWritable()) return { ok: false, error: "Penyimpanan belum tersambung." };

  const plan = planOlxSync(await readStoredCars(), items, olxSellerIds());
  if (plan.read === 0) return { ok: false, error: "Tidak ada iklan akun OLX MS Garage yang terbaca. Pastikan Chrome ini login OLX lalu coba lagi." };

  const applied = await applyOlxSync(plan.cars, dryRun);
  return {
    ok: true,
    dryRun,
    read: plan.read,
    checked: applied.length,
    updated: applied
      .filter((a) => a.changes.length)
      .map((a) => ({ id: a.car.id, name: carName(a.car), changes: a.changes.map((c) => describeChange(c, priceShort)) })),
    warnings: applied.flatMap((a) => {
      const text = statusWarning(a.car.status, a.olxStatus);
      return text ? [{ id: a.car.id, name: carName(a.car), text }] : [];
    }),
    errors: applied.flatMap((a) => (a.error ? [{ id: a.car.id, name: carName(a.car), text: a.error }] : [])),
    newAds: plan.newAds,
    skipped: plan.skipped,
  };
}
