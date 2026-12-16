// Daftar kode mobil katalog untuk Apps Script "Advertising Log" (spreadsheet Brand Tracking): kode unit (MSB-073, atau
// kode sementara MS-00xx), kode Vehicle Inventory, kode lama yang sudah diganti (legacyIds, mis. MS-0012), nama, dan ID
// iklan OLX. Dipakai untuk mengenali iklan Meta yang menyebut kode / mengarah ke iklan OLX atau halaman mobil.
// Hanya data yang memang sudah publik (nama, status, ID iklan OLX) + kode inventaris; tanpa harga/foto/kontak.

import { connection } from "next/server";
import { carPath, carTitle } from "@/lib/cars";
import { readCarAliases, readStoredCars } from "@/lib/store/local";

export async function GET() {
  await connection(); // selalu data terbaru (Apps Script membaca ±1× per jam)
  const [cars, aliases] = await Promise.all([readStoredCars(), readCarAliases()]);
  const legacy: Record<string, string[]> = {};
  for (const [old, now] of Object.entries(aliases)) (legacy[now] ??= []).push(old);
  return Response.json(
    {
      ok: true,
      cars: cars.map((c) => ({
        id: c.id,
        inventoryCode: c.inventoryCode ?? null,
        legacyIds: legacy[c.id] ?? [],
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
