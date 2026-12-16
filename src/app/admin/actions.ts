"use server";

import { updateTag } from "next/cache";
import { headers } from "next/headers";
import { checkAdmin } from "@/lib/admin-auth";
import { carPath, type CarStatus } from "@/lib/cars";
import { isCategory, type Category } from "@/lib/category";
import { isCarId, isLegacyId, normalizeInventoryCode, planRenames } from "@/lib/inventory-code";
import { readStoredCars, renameStoredCar, setStoredInventoryCode, storageWritable, updateStoredCar } from "@/lib/store/local";

/** Ubah status mobil: Ready / Booking / Terjual. Terjual = disembunyikan dari daftar, data tetap ada. */
export async function setCarStatus(id: string, status: CarStatus): Promise<{ ok: boolean; error?: string }> {
  const gate = checkAdmin((await headers()).get("authorization"));
  if (gate !== "ok" && gate !== "open") return { ok: false, error: "Sesi admin tidak valid." };
  if (!["ready", "booking", "sold"].includes(status)) return { ok: false, error: "Status tidak dikenal." };
  if (!isCarId(id)) return { ok: false, error: "Kode unit tidak valid." };
  if (!storageWritable()) return { ok: false, error: "Penyimpanan belum tersambung." };
  if (!(await updateStoredCar(id, { status }))) return { ok: false, error: "Mobil tidak ditemukan." };
  updateTag("cars");
  return { ok: true };
}

/** Ubah kelompok mobil di navigasi stok: SUV / MPV / Sedan. */
export async function setCarCategory(id: string, category: Category): Promise<{ ok: boolean; error?: string }> {
  const gate = checkAdmin((await headers()).get("authorization"));
  if (gate !== "ok" && gate !== "open") return { ok: false, error: "Sesi admin tidak valid." };
  if (!isCategory(category)) return { ok: false, error: "Kategori tidak dikenal." };
  if (!isCarId(id)) return { ok: false, error: "Kode unit tidak valid." };
  if (!storageWritable()) return { ok: false, error: "Penyimpanan belum tersambung." };
  if (!(await updateStoredCar(id, { category }))) return { ok: false, error: "Mobil tidak ditemukan." };
  updateTag("cars");
  return { ok: true };
}

/**
 * Isi / ubah kode Vehicle Inventory satu mobil, mis. "msb 73" → "MSB-073". Kode unit di website ikut diganti
 * (URL /mobil/MSB-073-…, feed katalog Meta, Pixel); link dengan kode lama dialihkan ke halaman yang sama.
 * Kode yang sudah dipakai mobil lain ditolak (kode unit tidak boleh dobel). Mobil berkode sementara (MS-00xx)
 * boleh dikosongkan lagi; yang sudah memakai kode MSB hanya bisa diganti ke kode MSB lain.
 */
export async function setCarInventoryCode(
  id: string,
  raw: string,
): Promise<{ ok: boolean; id?: string; code?: string | null; path?: string; error?: string }> {
  const gate = checkAdmin((await headers()).get("authorization"));
  if (gate !== "ok" && gate !== "open") return { ok: false, error: "Sesi admin tidak valid." };
  if (!isCarId(id)) return { ok: false, error: "Kode unit tidak valid." };
  const code = normalizeInventoryCode(raw);
  if (code === undefined) return { ok: false, error: "Format kode: MSB-073" };
  if (!storageWritable()) return { ok: false, error: "Penyimpanan belum tersambung." };
  const cars = await readStoredCars();
  const car = cars.find((c) => c.id === id);
  if (!car) return { ok: false, error: "Mobil tidak ditemukan." };
  if (code === null) {
    if (!isLegacyId(id)) return { ok: false, error: "Kode unit sudah memakai kode Vehicle Inventory; ganti dengan kode lain, tidak bisa dikosongkan." };
    await setStoredInventoryCode(id, null);
    updateTag("cars");
    return { ok: true, id, code: null, path: carPath(car) };
  }
  if (code === id) return { ok: true, id, code, path: carPath(car) };
  const other = cars.find((c) => c.id !== id && (c.id === code || c.inventoryCode === code));
  if (other) return { ok: false, error: `Kode ${code} sudah dipakai ${other.id} (${other.brand} ${other.model} ${other.year}). Cek Vehicle Inventory.` };
  const res = await renameStoredCar(id, code);
  if (!res.ok) return { ok: false, error: res.error };
  updateTag("cars");
  return { ok: true, id: code, code, path: carPath({ ...car, id: code }) };
}

/**
 * Ganti kode unit semua mobil yang kode Vehicle Inventory-nya sudah diisi dan tidak dobel (MS-0012 → MSB-073).
 * Yang dilewati dilaporkan beserta alasannya (belum ada kode / kode dobel).
 */
export async function renameAllToInventoryCodes(): Promise<{
  ok: boolean;
  renamed?: { from: string; to: string }[];
  skipped?: { id: string; code: string | null; reason: string }[];
  errors?: { id: string; error: string }[];
  error?: string;
}> {
  const gate = checkAdmin((await headers()).get("authorization"));
  if (gate !== "ok" && gate !== "open") return { ok: false, error: "Sesi admin tidak valid." };
  if (!storageWritable()) return { ok: false, error: "Penyimpanan belum tersambung." };
  const plan = planRenames(await readStoredCars());
  const renamed: { from: string; to: string }[] = [];
  const errors: { id: string; error: string }[] = [];
  for (const r of plan.renames) {
    const res = await renameStoredCar(r.from, r.to);
    if (res.ok) renamed.push(r);
    else errors.push({ id: r.from, error: res.error });
  }
  if (renamed.length) updateTag("cars");
  return { ok: errors.length === 0, renamed, skipped: plan.skipped, errors };
}

/** Paksa halaman publik memuat data mobil terbaru (mis. setelah impor dari laptop). */
export async function refreshWeb(): Promise<{ ok: boolean; error?: string }> {
  const gate = checkAdmin((await headers()).get("authorization"));
  if (gate !== "ok" && gate !== "open") return { ok: false, error: "Sesi admin tidak valid." };
  updateTag("cars");
  return { ok: true };
}
