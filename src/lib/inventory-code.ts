// Kode mobil di sheet "Vehicle Inventory" (acuan tim, mis. MSB-073). Kode website (MS-0012) tetap dipakai untuk
// URL, feed katalog Meta, dan Pixel; kode MSB dipakai untuk teks yang dibaca tim (WhatsApp, label kode unit) dan
// untuk mencocokkan iklan Meta ke Vehicle Inventory (Apps Script Advertising Log).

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

/** Kode yang ditampilkan ke pembeli & tim: kode Vehicle Inventory bila sudah diisi, selain itu kode website. */
export const displayCode = (car: { id: string; inventoryCode?: string | null }) => car.inventoryCode || car.id;
