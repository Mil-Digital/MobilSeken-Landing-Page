// "Sync dengan OLX" (admin/katalog): bandingkan iklan akun OLX showroom (dibaca extension MS Leads Tracker di
// Chrome admin) dengan katalog website. Modul ini murni (tanpa jaringan/DB) supaya bisa dites; mengunduh foto
// sampul & menyimpan ada di sync.ts.

import type { CarStatus } from "@/lib/cars";
import type { StoredCar } from "@/lib/store/local";
import { normalizeOlx, type OlxListing, type OlxPayload } from "./parse";

/** Kategori OLX "Mobil Bekas". Iklan lain (motor, barang, lowongan) tidak masuk katalog. */
export const OLX_CAR_CATEGORY = "198";

export const OLX_STATUS_LABEL: Record<string, string> = {
  active: "Aktif",
  outdated: "Kedaluwarsa",
  disabled: "Nonaktif",
  limited: "Tidak dipasang",
  sold: "Terjual",
  pending: "Menunggu moderasi",
  moderated: "Ditolak OLX",
  deleted: "Dihapus dari OLX",
};
export const olxStatusLabel = (s: string | null | undefined) => (s ? (OLX_STATUS_LABEL[s] ?? s) : "-");

/** Spesifikasi yang ditampilkan di halaman mobil (sama untuk impor & sync). */
export function specsFor(listing: OlxListing) {
  return [
    listing.engine && { label: "Kapasitas mesin", value: listing.engine },
    listing.mileageLabel && { label: "Jarak tempuh (OLX)", value: listing.mileageLabel },
    { label: "Kode iklan OLX", value: listing.listingId },
  ].filter(Boolean) as { label: string; value: string }[];
}

/** Satu iklan dari extension: payload seperti tombol "Kirim ke MS Garage" + category_id OLX. */
export type OlxSyncItem = OlxPayload & { category?: string };

type RawItem = { url?: unknown; category?: unknown; ad?: { id?: unknown; title?: unknown; status?: unknown; user?: unknown; price?: unknown } };
const str = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "");

const DETAIL_FIELDS = [
  ["brand", "merek"],
  ["model", "model"],
  ["variant", "varian"],
  ["year", "tahun"],
  ["mileageKm", "kilometer"],
  ["transmission", "transmisi"],
  ["fuel", "bahan bakar"],
  ["color", "warna"],
  ["bodyType", "bentuk bodi"],
] as const;

export type CarChange =
  | { kind: "price"; from: number; to: number }
  | { kind: "description" }
  | { kind: "details"; fields: string[] }
  | { kind: "sold" }
  | { kind: "cover"; how: "new" | "moved" };

export type CarSync = {
  /** Mobil setelah disamakan (foto belum; foto sampul diurus saat diterapkan). */
  car: StoredCar;
  before: StoredCar;
  changes: CarChange[];
  /** Status iklan di OLX sekarang; "deleted" = tidak ada lagi di akun OLX. */
  olxStatus: string;
  /** ID foto sampul OLX sekarang (null bila tidak terbaca). */
  coverId: string | null;
};

export type NewAd = { listingId: string; title: string; price: number; url: string; payload: OlxSyncItem };

export type SyncPlan = {
  cars: CarSync[];
  /** Iklan mobil AKTIF di OLX yang belum ada di website. */
  newAds: NewAd[];
  /** Iklan aktif yang bukan mobil / datanya tidak lengkap (tidak dimasukkan). */
  skipped: { title: string; reason: string }[];
  /** Jumlah iklan akun OLX yang terbaca. */
  read: number;
};

function tryNormalize(item: unknown): OlxListing | null {
  try {
    return normalizeOlx(item);
  } catch {
    return null;
  }
}

/**
 * Rencana sync: apa yang berubah per mobil, iklan baru, dan peringatan status OLX.
 * Kategori (pilihan admin), status Ready/Booking, unggulan, tanggal masuk, dan kode unit tidak pernah diubah,
 * kecuali status menjadi Terjual bila iklannya ditandai terjual di OLX.
 */
export function planOlxSync(stored: StoredCar[], items: unknown[], sellers: string[], now = new Date()): SyncPlan {
  const own = (items as RawItem[]).filter((it) => it && it.ad && sellers.includes(str(it.ad.user)) && str(it.ad.id));
  const byId = new Map(own.map((it) => [str(it.ad!.id), it]));
  const syncedAt = now.toISOString();
  const cars: CarSync[] = [];

  for (const before of stored) {
    if (!before.olx.listingId) continue;
    const raw = byId.get(before.olx.listingId);
    if (!raw) {
      cars.push({ car: { ...before, olx: { ...before.olx, status: "deleted", syncedAt } }, before, changes: [], olxStatus: "deleted", coverId: null });
      continue;
    }
    const olxStatus = str(raw.ad!.status) || "unknown";
    const listing = tryNormalize(raw);
    const car: StoredCar = { ...before, olx: { ...before.olx, status: olxStatus, syncedAt } };
    const changes: CarChange[] = [];
    if (listing) {
      car.olx.title = listing.title;
      if (listing.url) car.olx.url = listing.url;
      if (listing.price !== before.price) {
        changes.push({ kind: "price", from: before.price, to: listing.price });
        car.price = listing.price;
      }
      if (listing.description !== before.description) {
        changes.push({ kind: "description" });
        car.description = listing.description;
      }
      const fields: string[] = [];
      for (const [key, label] of DETAIL_FIELDS) {
        if (listing[key] !== before[key]) {
          fields.push(label);
          (car as Record<string, unknown>)[key] = listing[key];
        }
      }
      const specs = specsFor(listing);
      if (JSON.stringify(specs) !== JSON.stringify(before.specs)) {
        if (!fields.length) fields.push("spesifikasi");
        car.specs = specs;
      }
      if (fields.length) changes.push({ kind: "details", fields });
    }
    if (olxStatus === "sold" && before.status !== "sold") {
      car.status = "sold" satisfies CarStatus;
      changes.push({ kind: "sold" });
    }
    const cover = listing?.images[0]?.id ?? null;
    cars.push({ car, before, changes, olxStatus, coverId: cover });
  }

  const known = new Set(stored.map((c) => c.olx.listingId));
  const newAds: NewAd[] = [];
  const skipped: SyncPlan["skipped"] = [];
  for (const raw of own) {
    const id = str(raw.ad!.id);
    if (known.has(id) || str(raw.ad!.status) !== "active") continue;
    const title = str(raw.ad!.title) || `Iklan ${id}`;
    const category = str(raw.category);
    if (category && category !== OLX_CAR_CATEGORY) {
      skipped.push({ title, reason: "bukan kategori mobil" });
      continue;
    }
    const listing = tryNormalize(raw);
    if (!listing) {
      skipped.push({ title, reason: "data iklan tidak lengkap (merek/model/tahun/harga/foto)" });
      continue;
    }
    newAds.push({ listingId: id, title: listing.title, price: listing.price, url: listing.url, payload: raw as OlxSyncItem });
  }
  return { cars, newAds, skipped, read: own.length };
}

/** Kalimat singkat untuk laporan sync. */
export function describeChange(c: CarChange, rupiah: (n: number) => string): string {
  switch (c.kind) {
    case "price":
      return `Harga ${rupiah(c.from)} → ${rupiah(c.to)}`;
    case "description":
      return "Deskripsi diperbarui";
    case "details":
      return `Data mobil diperbarui (${c.fields.join(", ")})`;
    case "sold":
      return "Ditandai Terjual (terjual di OLX)";
    case "cover":
      return c.how === "new" ? "Foto sampul baru dari OLX" : "Foto sampul diganti (urutan foto OLX)";
  }
}

/** Peringatan status iklan OLX untuk mobil yang masih dijual di website. */
export function statusWarning(carStatus: CarStatus, olxStatus: string): string | null {
  if (carStatus === "sold") return olxStatus === "active" ? "Terjual di website, tapi iklan OLX masih aktif" : null;
  switch (olxStatus) {
    case "active":
      return null;
    case "outdated":
      return "Iklan OLX kedaluwarsa. Perpanjang di OLX kalau mobil masih ada, atau tandai Terjual";
    case "deleted":
      return "Iklan tidak ada lagi di akun OLX. Tandai Terjual kalau mobil sudah laku";
    default:
      return `Iklan OLX berstatus ${olxStatusLabel(olxStatus)}`;
  }
}
