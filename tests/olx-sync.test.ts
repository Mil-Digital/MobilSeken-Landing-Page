import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { normalizeOlx, parseOlxHtml, type OlxPayload } from "../src/lib/olx/parse";
import { describeChange, planOlxSync, specsFor, statusWarning, type OlxSyncItem } from "../src/lib/olx/sync-plan";
import type { StoredCar } from "../src/lib/store/local";

// Iklan Jeep asli (fixture) → payload seperti yang dikirim extension (compactAd + category_id).
const html = readFileSync(join(__dirname, "fixtures/olx/iid-949414596.html"), "utf8");
const base = parseOlxHtml(html);
const SELLER = "44649495";

function item(patch: Partial<OlxPayload["ad"]> = {}, extra: { category?: string; url?: string } = {}): OlxSyncItem {
  const ad: OlxPayload["ad"] = {
    id: base.listingId,
    title: base.title,
    description: base.description,
    price: base.price,
    images: base.images.map((i) => [i.id, i.width, i.height] as [string, number, number]),
    params: [
      ["make", "jeep", "Jeep"],
      ["m_tipe", "wrangler", base.model],
      ["m_year", String(base.year), String(base.year)],
      ["mileage", "x", base.mileageLabel ?? ""],
      ["m_transmission", "automatic", "Otomatis"],
      ["m_fuel", "x", base.fuel],
      ["m_color", "x", base.color],
      ["m_body", "x", base.bodyType],
      ["m_engine_capacity", "x", base.engine ?? ""],
      ["m_tipe_variant", "x", base.variant],
    ],
    status: "active",
    user: SELLER,
    created: base.createdAt,
    ...patch,
  };
  return { v: 1, url: extra.url ?? base.url, category: extra.category ?? "198", ad };
}

/** Mobil di website persis hasil impor iklan di atas. */
function storedFrom(it: OlxSyncItem, over: Partial<StoredCar> = {}): StoredCar {
  const l = normalizeOlx(it);
  return {
    id: "MS-0007",
    status: "ready",
    featured: true,
    brand: l.brand,
    model: l.model,
    variant: l.variant,
    year: l.year,
    price: l.price,
    mileageKm: l.mileageKm,
    transmission: l.transmission,
    fuel: l.fuel,
    color: l.color,
    bodyType: l.bodyType,
    category: "SUV",
    location: "Bandung",
    description: l.description,
    specs: specsFor(l),
    images: [{ src: "https://x.public.blob.vercel-storage.com/cars/MS-0007/aaaaaaaaaaaaaaaa-1080.webp", width: 1080, height: 810, blurDataURL: "" }],
    createdAt: "2026-11-24",
    source: "olx",
    olx: { listingId: l.listingId, url: l.url, sellerId: SELLER, status: "active", syncedAt: "2026-11-24T00:00:00.000Z", title: l.title },
    ...over,
  };
}

const NOW = new Date("2026-12-16T06:00:00Z");

describe("Sync dengan OLX — rencana perubahan", () => {
  it("iklan yang sama persis: tidak ada perubahan, status & foto sampul terbaca", () => {
    const it0 = item();
    const plan = planOlxSync([storedFrom(it0)], [it0], [SELLER], NOW);
    expect(plan.read).toBe(1);
    expect(plan.cars).toHaveLength(1);
    expect(plan.cars[0].changes).toEqual([]);
    expect(plan.cars[0].olxStatus).toBe("active");
    expect(plan.cars[0].coverId).toBe(base.images[0].id);
    expect(plan.cars[0].car.olx.syncedAt).toBe(NOW.toISOString());
    expect(plan.newAds).toEqual([]);
  });

  it("harga, deskripsi, dan tahun berubah di OLX → disamakan; kategori & unggulan pilihan admin tetap", () => {
    const stored = storedFrom(item(), { category: "MPV", featured: false });
    const changed = item({
      price: 649_000_000,
      description: base.description + "\nNego halus.",
      params: item().ad.params.map((p) => (p[0] === "m_year" ? ["m_year", "2012", "2012"] : p)) as [string, string, string][],
    });
    const [c] = planOlxSync([stored], [changed], [SELLER], NOW).cars;
    expect(c.changes).toEqual([
      { kind: "price", from: base.price, to: 649_000_000 },
      { kind: "description" },
      { kind: "details", fields: ["tahun"] },
    ]);
    expect(c.car.price).toBe(649_000_000);
    expect(c.car.year).toBe(2012);
    expect(c.car.category).toBe("MPV");
    expect(c.car.featured).toBe(false);
    expect(c.car.id).toBe("MS-0007");
    expect(describeChange(c.changes[0], (n) => `${n / 1e6} jt`)).toBe(`Harga ${base.price / 1e6} jt → 649 jt`);
  });

  it("ditandai terjual di OLX → Terjual di website", () => {
    const [c] = planOlxSync([storedFrom(item())], [item({ status: "sold" })], [SELLER], NOW).cars;
    expect(c.car.status).toBe("sold");
    expect(c.changes).toContainEqual({ kind: "sold" });
    expect(statusWarning(c.car.status, c.olxStatus)).toBeNull();
  });

  it("kedaluwarsa / hilang dari akun OLX → status OLX tercatat + peringatan, mobil tidak diubah", () => {
    const stored = storedFrom(item());
    const [expired] = planOlxSync([stored], [item({ status: "outdated" })], [SELLER], NOW).cars;
    expect(expired.car.status).toBe("ready");
    expect(expired.car.olx.status).toBe("outdated");
    expect(statusWarning("ready", "outdated")).toMatch(/kedaluwarsa/i);

    const [gone] = planOlxSync([stored], [item({ id: "111" })], [SELLER], NOW).cars;
    expect(gone.olxStatus).toBe("deleted");
    expect(gone.car.price).toBe(stored.price);
    expect(statusWarning("ready", "deleted")).toMatch(/tidak ada lagi/);
    expect(statusWarning("sold", "active")).toMatch(/masih aktif/);
  });

  it("iklan baru: hanya mobil AKTIF milik akun showroom yang ditambahkan", () => {
    const stored = storedFrom(item());
    const plan = planOlxSync(
      [stored],
      [
        item(),
        item({ id: "222", title: "BYD Atto 1 2025" }, { url: "https://www.olx.co.id/item/byd-iid-222" }),
        item({ id: "333", status: "outdated" }),
        item({ id: "444", user: "999" }),
        item({ id: "555", title: "Vespa GTS 250" }, { category: "200" }),
        item({ id: "666", title: "Mobil tanpa harga", price: null }),
      ],
      [SELLER],
      NOW,
    );
    expect(plan.read).toBe(5); // akun lain tidak dihitung
    expect(plan.newAds.map((a) => a.listingId)).toEqual(["222"]);
    expect(plan.newAds[0].payload.ad.id).toBe("222");
    expect(plan.skipped.map((s) => s.title)).toEqual(["Vespa GTS 250", "Mobil tanpa harga"]);
  });
});
