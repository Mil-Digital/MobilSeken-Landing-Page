"use server";

import { updateTag } from "next/cache";
import { headers } from "next/headers";
import { checkAdmin } from "@/lib/admin-auth";
import type { CarStatus } from "@/lib/cars";
import { isCategory, type Category } from "@/lib/category";
import { normalizeInventoryCode } from "@/lib/inventory-code";
import { readStoredCars, setStoredInventoryCode, storageWritable, updateStoredCar } from "@/lib/store/local";

/** Ubah status mobil: Ready / Booking / Terjual. Terjual = disembunyikan dari daftar, data tetap ada. */
export async function setCarStatus(id: string, status: CarStatus): Promise<{ ok: boolean; error?: string }> {
  const gate = checkAdmin((await headers()).get("authorization"));
  if (gate !== "ok" && gate !== "open") return { ok: false, error: "Sesi admin tidak valid." };
  if (!["ready", "booking", "sold"].includes(status)) return { ok: false, error: "Status tidak dikenal." };
  if (!/^MS-\d{4}$/.test(id)) return { ok: false, error: "Kode unit tidak valid." };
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
  if (!/^MS-\d{4}$/.test(id)) return { ok: false, error: "Kode unit tidak valid." };
  if (!storageWritable()) return { ok: false, error: "Penyimpanan belum tersambung." };
  if (!(await updateStoredCar(id, { category }))) return { ok: false, error: "Mobil tidak ditemukan." };
  updateTag("cars");
  return { ok: true };
}

/**
 * Isi / ubah / hapus (teks kosong) kode Vehicle Inventory satu mobil, mis. "msb 73" → "MSB-073".
 * sharedWith: mobil katalog lain dengan kode yang sama (di Vehicle Inventory ada kode yang dipakai dua mobil).
 */
export async function setCarInventoryCode(
  id: string,
  raw: string,
): Promise<{ ok: boolean; code?: string | null; sharedWith?: string[]; error?: string }> {
  const gate = checkAdmin((await headers()).get("authorization"));
  if (gate !== "ok" && gate !== "open") return { ok: false, error: "Sesi admin tidak valid." };
  if (!/^MS-\d{4}$/.test(id)) return { ok: false, error: "Kode unit tidak valid." };
  const code = normalizeInventoryCode(raw);
  if (code === undefined) return { ok: false, error: "Format kode: MSB-073" };
  if (!storageWritable()) return { ok: false, error: "Penyimpanan belum tersambung." };
  if (!(await setStoredInventoryCode(id, code))) return { ok: false, error: "Mobil tidak ditemukan." };
  const sharedWith = code ? (await readStoredCars()).filter((c) => c.id !== id && c.inventoryCode === code).map((c) => c.id) : [];
  updateTag("cars");
  return { ok: true, code, sharedWith };
}

/** Paksa halaman publik memuat data mobil terbaru (mis. setelah impor dari laptop). */
export async function refreshWeb(): Promise<{ ok: boolean; error?: string }> {
  const gate = checkAdmin((await headers()).get("authorization"));
  if (gate !== "ok" && gate !== "open") return { ok: false, error: "Sesi admin tidak valid." };
  updateTag("cars");
  return { ok: true };
}
