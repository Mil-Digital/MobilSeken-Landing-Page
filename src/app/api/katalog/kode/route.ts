// Daftar kode mobil katalog untuk Apps Script "Advertising Log" (spreadsheet Brand Tracking): kode website (MS-0012),
// kode Vehicle Inventory (MSB-073, bila sudah diisi di /admin/katalog), nama, dan ID iklan OLX. Dipakai untuk mengenali
// iklan Meta yang menyebut kode website atau mengarah ke iklan OLX / halaman mobil di website.
// Hanya data yang memang sudah publik (nama, status, ID iklan OLX) + kode inventaris; tanpa harga/foto/kontak.

import { connection } from "next/server";
import { carPath, carTitle } from "@/lib/cars";
import { readStoredCars } from "@/lib/store/local";

export async function GET() {
  await connection(); // selalu data terbaru (Apps Script membaca ±1× per jam)
  const cars = await readStoredCars();
  return Response.json(
    {
      ok: true,
      cars: cars.map((c) => ({
        id: c.id,
        inventoryCode: c.inventoryCode ?? null,
        name: carTitle(c),
        olxTitle: c.olx.title || null,
        olxId: c.olx.listingId || null,
        status: c.status,
        path: carPath(c),
      })),
    },
    { headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } },
  );
}
