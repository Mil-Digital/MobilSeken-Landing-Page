import "server-only";

import { createHash } from "node:crypto";
import sharp from "sharp";
import { allKnownIds, carPath, type CarImage, type CarStatus } from "@/lib/cars";
import { isLegacyId } from "@/lib/inventory-code";
import { putMedia, readStoredCars, saveCar, type StoredCar } from "@/lib/store/local";
import { suggestCategory, type Category } from "@/lib/category";
import type { OlxListing } from "./parse";
import { specsFor } from "./sync-plan";

const IMG_TIMEOUT = 15_000;

export async function fetchImage(url: string): Promise<Buffer> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(IMG_TIMEOUT) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
    }
  }
  throw new Error(`Foto gagal diunduh (${(lastErr as Error)?.message ?? "?"})`);
}

/** Jalankan tugas dengan batas paralel kecil (sopan terhadap server foto). */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    }),
  );
  return out;
}

/** Hash isi foto (16 huruf hex), juga dipakai sebagai nama file: "MS-0007/<hash>-1080.webp". */
export const photoHash = (buf: Buffer) => createHash("sha1").update(buf).digest("hex").slice(0, 16);

/** Hash foto yang sudah tersimpan, dibaca dari nama filenya (null bila bukan hasil impor). */
export const storedPhotoHash = (src: string) => src.match(/([0-9a-f]{16})-1080\.webp$/)?.[1] ?? null;

/** Proses satu foto (1080px + 480px + blur) lalu simpan. Watermark tidak disentuh. */
export async function processPhoto(carId: string, buf: Buffer, olxId?: string): Promise<CarImage> {
  const hash = photoHash(buf);
  const base = sharp(buf).rotate(); // perbaiki orientasi EXIF
  // Ukuran 1080px (utama) + 480px (thumbnail), langsung dari Blob tanpa optimasi gambar Vercel.
  const large = await base.clone().resize({ width: 1080, withoutEnlargement: true }).webp({ quality: 88 }).toBuffer({ resolveWithObject: true });
  const src = await putMedia(`${carId}/${hash}-1080.webp`, large.data);
  // Versi kecil untuk thumbnail & kartu (dipakai src/lib/image-loader.ts).
  const small = await base.clone().resize({ width: 480, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  await putMedia(`${carId}/${hash}-480.webp`, small);
  const blur = await base.clone().resize(20).webp({ quality: 40 }).toBuffer();
  return {
    src,
    width: large.info.width,
    height: large.info.height,
    blurDataURL: `data:image/webp;base64,${blur.toString("base64")}`,
    ...(olxId ? { olx: olxId } : {}),
  };
}

/** Unduh semua foto iklan, buang duplikat (hash isi), proses, simpan. */
async function processImages(carId: string, listing: OlxListing): Promise<CarImage[]> {
  const raw = await mapLimit(listing.images, 3, (img) => fetchImage(img.url));
  const seen = new Set<string>();
  const images: CarImage[] = [];
  for (const [i, buf] of raw.entries()) {
    const hash = photoHash(buf);
    if (seen.has(hash)) continue;
    seen.add(hash);
    images.push(await processPhoto(carId, buf, listing.images[i].id));
  }
  return images;
}

/**
 * Kode unit sementara untuk mobil baru (MS-00xx), dipakai sampai kode Vehicle Inventory-nya diisi di /admin/katalog.
 * Tidak pernah memakai ulang kode MS yang pernah ada (termasuk yang sudah diganti ke kode MSB).
 */
async function nextId(stored: StoredCar[], bump = 0): Promise<string> {
  const used = new Set([...(await allKnownIds()), ...stored.map((c) => c.id)]);
  const max = Math.max(0, ...[...used].filter(isLegacyId).map((id) => Number(id.slice(3))));
  return `MS-${String(max + 1 + bump).padStart(4, "0")}`;
}

export type ImportResult = { id: string; path: string; created: boolean; photos: number };

/**
 * Simpan/perbarui satu iklan OLX sebagai mobil di landing page.
 * Iklan yang sama (ID iklan OLX) selalu memperbarui kode unit yang sama.
 */
export async function importListing(listing: OlxListing, status: CarStatus, category?: Category): Promise<ImportResult> {
  const stored = await readStoredCars();
  const existing = stored.find((c) => c.olx.listingId === listing.listingId);
  let id = existing?.id ?? (await nextId(stored));
  const images = await processImages(id, listing);
  if (images.length === 0) throw new Error("Tidak ada foto yang berhasil diproses.");

  const specs = specsFor(listing);

  const car: StoredCar = {
    id,
    status,
    featured: existing?.featured ?? true,
    brand: listing.brand,
    model: listing.model,
    variant: listing.variant,
    year: listing.year,
    price: listing.price,
    mileageKm: listing.mileageKm,
    transmission: listing.transmission,
    fuel: listing.fuel,
    color: listing.color,
    bodyType: listing.bodyType,
    // Pilihan admin di layar impor > kategori yang sudah ada > saran otomatis.
    category: category ?? existing?.category ?? suggestCategory(listing),
    location: "Bandung",
    description: listing.description,
    specs,
    images,
    createdAt: existing?.createdAt ?? new Date().toISOString().slice(0, 10),
    inventoryCode: existing?.inventoryCode ?? null,
    source: "olx",
    olx: {
      listingId: listing.listingId,
      url: listing.url,
      sellerId: listing.sellerId,
      status: listing.olxStatus,
      syncedAt: new Date().toISOString(),
      title: listing.title,
    },
  };

  if (existing) {
    await saveCar(car);
  } else {
    // Mobil baru: jangan pernah menimpa kode unit yang baru saja dipakai impor lain.
    let attempt = 0;
    while (!(await saveCar({ ...car, id }, true))) {
      if (++attempt > 5) throw new Error("Kode unit bentrok terus, coba lagi.");
      id = await nextId(await readStoredCars(), attempt);
    }
    car.id = id;
  }
  return { id, path: carPath(car), created: !existing, photos: images.length };
}
