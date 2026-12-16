import "server-only";

import sharp from "sharp";
import type { CarImage } from "@/lib/cars";
import { saveCar } from "@/lib/store/local";
import { fetchImage, mapLimit, photoHash, processPhoto, storedPhotoHash } from "./import";
import { olxImageUrl } from "./parse";
import type { CarSync } from "./sync-plan";

/** Selisih rata-rata kecerahan (0–255) di bawah ini = foto yang sama (mis. diunggah ulang ke OLX). */
const SAME_PHOTO = 8;

async function fingerprint(buf: Buffer): Promise<Uint8Array> {
  const { data } = await sharp(buf).rotate().resize(16, 16, { fit: "fill" }).grayscale().raw().toBuffer({ resolveWithObject: true });
  return data;
}
const distance = (a: Uint8Array, b: Uint8Array) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;

/** Cari foto website yang sama dengan foto OLX: hash isi dulu, lalu kemiripan gambar (versi 480px). */
async function findSamePhoto(images: CarImage[], buf: Buffer): Promise<number> {
  const hash = photoHash(buf);
  const exact = images.findIndex((img) => storedPhotoHash(img.src) === hash);
  if (exact >= 0) return exact;
  const target = await fingerprint(buf);
  const dist = await mapLimit(images, 4, async (img) => {
    if (!/^https?:\/\//.test(img.src)) return Infinity;
    try {
      const small = await fetchImage(img.src.replace(/-1080\.webp$/, "-480.webp"));
      return distance(target, await fingerprint(small));
    } catch {
      return Infinity;
    }
  });
  const best = Math.min(...dist);
  return best <= SAME_PHOTO ? dist.indexOf(best) : -1;
}

const moveToFront = (images: CarImage[], k: number, olx: string) => [{ ...images[k], olx }, ...images.filter((_, i) => i !== k)];

/**
 * Samakan foto sampul dengan OLX. Hanya sampul: foto lain di galeri tidak diubah.
 * - sampul OLX = foto yang sudah ada di galeri → foto itu dipindah ke depan;
 * - foto baru → diunduh, diproses, dan dipasang paling depan (sampul lama tetap ada di galeri).
 * ID foto OLX disimpan di foto (img.olx) supaya sync berikutnya tidak perlu mengunduh ulang.
 */
async function syncCover(s: CarSync, dryRun: boolean): Promise<{ images: CarImage[]; how: "same" | "moved" | "new" } | null> {
  const images = s.car.images;
  const cover = s.coverId;
  if (!cover || images[0]?.olx === cover) return null;
  const known = images.findIndex((img) => img.olx === cover);
  if (known > 0) return { images: moveToFront(images, known, cover), how: "moved" };
  const buf = await fetchImage(olxImageUrl(cover));
  const k = await findSamePhoto(images, buf);
  if (k === 0) return { images: [{ ...images[0], olx: cover }, ...images.slice(1)], how: "same" };
  if (k > 0) return { images: moveToFront(images, k, cover), how: "moved" };
  if (dryRun) return { images, how: "new" };
  const photo = await processPhoto(s.car.id, buf, cover);
  return { images: [photo, ...images], how: "new" };
}

export type AppliedCar = CarSync & { error?: string };

/** Terapkan rencana sync ke database (dan Blob untuk foto sampul baru). dryRun: hanya periksa, tidak menyimpan. */
export async function applyOlxSync(cars: CarSync[], dryRun = false): Promise<AppliedCar[]> {
  return mapLimit(cars, 3, async (s): Promise<AppliedCar> => {
    const out: AppliedCar = { ...s, changes: [...s.changes] };
    try {
      const cover = await syncCover(s, dryRun);
      if (cover) {
        out.car = { ...s.car, images: cover.images };
        if (cover.how !== "same") out.changes.push({ kind: "cover", how: cover.how });
      }
    } catch (e) {
      out.error = `Foto sampul belum bisa disamakan (${(e as Error).message})`;
    }
    if (dryRun) return out;
    try {
      await saveCar(out.car);
    } catch (e) {
      out.error = `Gagal menyimpan: ${(e as Error).message}`;
      out.changes = [];
    }
    return out;
  });
}
