// Data bisnis. Sumber: website lama (mobilsekenbandung.com) kecuali yang bertanda TODO.
// Nilai bertanda TODO wajib dikonfirmasi pemilik sebelum rilis.

export const SITE = {
  brand: "MS Garage",
  legalName: "Mobil Seken Bandung",
  tagline: "Mobil bekas pilihan di Bandung",
  // Dari tombol WA di website lama. Bisa ditimpa env NEXT_PUBLIC_WA_NUMBER.
  waNumber: process.env.NEXT_PUBLIC_WA_NUMBER || "6282121356565",
  // TODO_NOMOR_TELEPON: website lama tidak mencantumkan nomor telepon terpisah.
  // Sementara memakai nomor WA yang sama.
  phoneNumber: process.env.NEXT_PUBLIC_PHONE_NUMBER || "+6282121356565",
  address: {
    street: "Jl. Sriwijaya No.29",
    area: "Cigereleng, Regol",
    city: "Kota Bandung, Jawa Barat 40253",
  },
  // Link Google Maps resmi dari pemilik (18 Nov 2026).
  mapsUrl: "https://share.google/qj4r9lz76cRVxYMxb",
  // Jam dari pemilik: 08.00–17.00. TODO_HARI_BUKA: hari libur belum dikonfirmasi.
  hoursShort: "08.00–17.00",
  hours: [{ days: "Jam buka", time: "08.00 – 17.00 WIB" }],
  // TODO_INSTAGRAM
  instagram: null as string | null,
  // Alamat publik untuk link di pesan WhatsApp, canonical, dan OG. Urutan: PUBLIC_HOST (domain sendiri nanti)
  // → domain produksi dari Vercel → domain vercel.app proyek ini. localhost hanya saat di laptop.
  siteUrl: `https://${
    process.env.PUBLIC_HOST ||
    process.env.VERCEL_PROJECT_PRODUCTION_URL ||
    (process.env.VERCEL ? "mobil-seken-landing-page.vercel.app" : "")
  }`.replace(/^https:\/\/$/, "http://localhost:3000"),
} as const;

/** Penanda di setiap pesan WhatsApp dari website: chat yang masuk berasal dari iklan / landing page. */
export const WA_SOURCE = "Source : ads";

/** Link WhatsApp untuk SEMUA tombol WA di website; pesan selalu diakhiri penanda sumber (tanpa link). */
export function waLink(text?: string) {
  const body = [text?.trim(), WA_SOURCE].filter(Boolean).join("\n\n");
  return `https://wa.me/${SITE.waNumber}?text=${encodeURIComponent(body)}`;
}

/** "6282121356565" / "+6282121356565" → "0821-2135-6565" */
export function phoneDisplay(n: string) {
  const d = n.replace(/\D/g, "").replace(/^62/, "0");
  return d.replace(/^(\d{4})(\d{4})(\d+)$/, "$1-$2-$3");
}

export function telLink() {
  return `tel:${SITE.phoneNumber.replace(/[^+\d]/g, "")}`;
}
