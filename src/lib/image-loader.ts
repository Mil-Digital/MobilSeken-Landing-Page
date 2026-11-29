"use client";

// Loader gambar untuk next/image.
// Foto mobil (Vercel Blob) sudah dikecilkan saat impor: ukuran 1080px + 480px untuk thumbnail/kartu kecil.
// Jadi semua gambar diambil langsung, tidak lewat optimasi gambar Vercel (kuotanya terbatas; bila habis,
// foto baru gagal tampil dengan status 402).

const BLOB = /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/.+-1080\.webp$/;
const SMALL = 480;

export default function imageLoader({ src, width, quality }: { src: string; width: number; quality?: number }) {
  if (BLOB.test(src)) return width <= SMALL ? src.replace(/-1080\.webp$/, `-${SMALL}.webp`) : src;
  void quality;
  // Gambar statis (/public, import gambar) sudah berukuran pas dan diberi hash: dipakai apa adanya.
  return src;
}
