// Kode unit = kode mobil di sheet "Vehicle Inventory" (acuan tim, mis. MSB-073). Dipakai di URL (/mobil/MSB-073-…),
// feed katalog Meta, Pixel, teks WhatsApp, dan untuk mencocokkan iklan Meta (Apps Script Advertising Log).
// Mobil baru dari OLX mendapat kode sementara MS-00xx sampai kode MSB-nya diisi di /admin/katalog. Saat diisi, kode
// unit diganti; kode lama dicatat (tabel car_aliases) supaya link lama dialihkan ke halaman yang sama.

/** Kode unit: MSB-073 (Vehicle Inventory) atau MS-0012 (kode sementara / kode lama). */
export const CAR_ID = /^(?:MSB-\d{3,4}|MS-\d{4})$/;
const LEGACY_ID = /^MS-\d{4}$/;

export const isCarId = (s: unknown): s is string => typeof s === "string" && CAR_ID.test(s);
/** Kode sementara / kode lama MS-00xx (bukan kode Vehicle Inventory). */
export const isLegacyId = (s: string) => LEGACY_ID.test(s);

/** Slug halaman detail "MSB-073-volkswagen-beetle-…" (atau "MS-0012-…") → kode unit. */
export function carIdFromSlug(slug: string): string | null {
  const m = /^(msb-\d{3,4}|ms-\d{4})(?:-.*)?$/i.exec(slug);
  return m ? m[1].toUpperCase() : null;
}

/**
 * Tulisan bebas → kode baku "MSB-073" (3 digit, seperti di sheet). Kosong → null (hapus kode).
 * Bukan kode MSB → undefined.
 */
export function normalizeInventoryCode(raw: string | null | undefined): string | null | undefined {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  const m = /^msb[\s-]?0*(\d{1,4})$/i.exec(s);
  if (!m || Number(m[1]) === 0) return undefined;
  return `MSB-${m[1].padStart(3, "0")}`;
}

/** Kode yang ditampilkan ke pembeli & tim: kode Vehicle Inventory bila sudah diisi, selain itu kode unit. */
export const displayCode = (car: { id: string; inventoryCode?: string | null }) => car.inventoryCode || car.id;

export type RenamePlan = {
  /** Mobil yang kode unitnya bisa langsung diganti ke kode Vehicle Inventory. */
  renames: { from: string; to: string }[];
  /** Mobil yang belum bisa: belum ada kode, atau kode dipakai lebih dari satu mobil. */
  skipped: { id: string; code: string | null; reason: string }[];
};

/** Mobil mana yang kode unitnya bisa diganti ke kode Vehicle Inventory (kode unit tidak boleh dobel). */
export function planRenames(cars: { id: string; inventoryCode?: string | null }[]): RenamePlan {
  const plan: RenamePlan = { renames: [], skipped: [] };
  const ids = new Set(cars.map((c) => c.id));
  for (const c of cars) {
    const code = c.inventoryCode || null;
    if (code === c.id) continue; // sudah memakai kode Vehicle Inventory
    if (!code) {
      if (isLegacyId(c.id)) plan.skipped.push({ id: c.id, code: null, reason: "kode Vehicle Inventory belum diisi" });
      continue;
    }
    const others = cars.filter((o) => o.id !== c.id && o.inventoryCode === code).map((o) => o.id);
    if (others.length) {
      plan.skipped.push({ id: c.id, code, reason: `kode ${code} juga dipakai ${others.join(", ")} — cek Vehicle Inventory` });
      continue;
    }
    if (ids.has(code)) {
      plan.skipped.push({ id: c.id, code, reason: `kode ${code} sudah dipakai mobil lain` });
      continue;
    }
    plan.renames.push({ from: c.id, to: code });
  }
  return plan;
}
