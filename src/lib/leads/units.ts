// Cocokkan "unit" yang terdeteksi extension di chat (mis. "Volkswagen Tiguan 2021", "Fiat 500", atau judul iklan OLX)
// dengan mobil di katalog. Dikelompokkan per MODEL (merek + model): chat jarang menyebut varian/tahun, dan satu model
// bisa punya beberapa unit (mis. 2 Tiguan Allspace 2021). Modul murni — dipakai server (data website) & browser (chat).

export type CatalogCar = {
  id: string;
  brand: string;
  model: string;
  year: number;
  status: string;
  category: string | null;
  price: number;
  olxTitle: string | null;
};

export type Family = {
  key: string;
  /** Nama tampilan, mis. "Volkswagen Tiguan Allspace". */
  name: string;
  category: string | null;
  units: { id: string; year: number; status: string; price: number }[];
};

export type UnitMatch = { family: string } | { other: string; label: string };

// Nama merek dalam chat → kunci merek di katalog (setelah tokenisasi: huruf kecil, tanpa tanda hubung).
const BRAND_ALIAS: Record<string, string> = {
  vw: "volkswagen",
  mercy: "mercedesbenz",
  mercedes: "mercedesbenz",
  benz: "mercedesbenz",
  mb: "mercedesbenz",
  cherry: "chery",
  piagio: "piaggio",
};
// Sebutan lain untuk model yang sama, per merek.
const MODEL_ALIAS: Record<string, Record<string, string>> = {
  toyota: { kijang: "innova", zenix: "innova", veloz: "avanza" },
  fiat: { "500": "abarth", "595": "abarth" },
  jeep: { wrangler: "sahara", rubicon: "sahara", jk: "sahara" },
};
// Kata depan nama model yang bukan nama modelnya (mis. "Kijang Innova", "Grand Sedona", "New CR-V").
const LEAD_WORDS = new Set(["new", "all", "grand", "the"]);

export function tokens(s: string): string[] {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/mercedes[\s-]+benz/g, "mercedesbenz")
    .replace(/(\w)-(?=\w)/g, "$1") // CR-V → crv, CX-5 → cx5
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((t) => BRAND_ALIAS[t] ?? t);
}

const brandKey = (brand: string) => tokens(brand).join("");

/** Kata kunci model sebuah mobil katalog: kata pertama nama model (setelah sebutan lain diseragamkan). */
function modelKey(brand: string, model: string): string {
  const b = brandKey(brand);
  const alias = MODEL_ALIAS[b] ?? {};
  const ws = tokens(model).map((t) => alias[t] ?? t);
  return ws.find((t) => !LEAD_WORDS.has(t)) ?? ws[0] ?? model.toLowerCase();
}

export function familyKey(c: Pick<CatalogCar, "brand" | "model">) {
  return `${brandKey(c.brand)}:${modelKey(c.brand, c.model)}`;
}

/** Kelompokkan mobil katalog per model. Kategori = kategori terbanyak di model itu. */
export function buildFamilies(cars: CatalogCar[]): Family[] {
  const m = new Map<string, { cars: CatalogCar[] }>();
  for (const c of cars) {
    const k = familyKey(c);
    const f = m.get(k) ?? { cars: [] };
    f.cars.push(c);
    m.set(k, f);
  }
  return [...m.entries()].map(([key, { cars: cs }]) => {
    const first = cs[0];
    // nama: merek + bagian nama model yang sama di semua unit (mis. "Cooper 5 Door" & "Cooper S Hatchback" → "Cooper")
    const words = cs.map((c) => c.model.split(/\s+/));
    const common: string[] = [];
    for (let i = 0; i < words[0].length && words.every((w) => w[i]?.toLowerCase() === words[0][i].toLowerCase()); i++) common.push(words[0][i]);
    const name = `${first.brand} ${common.length ? common.join(" ") : first.model}`;
    const cats = new Map<string, number>();
    for (const c of cs) if (c.category) cats.set(c.category, (cats.get(c.category) ?? 0) + 1);
    const category = [...cats.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    return {
      key,
      name,
      category,
      units: cs
        .map((c) => ({ id: c.id, year: c.year, status: c.status, price: c.price }))
        .sort((a, b) => b.year - a.year || a.id.localeCompare(b.id)),
    };
  });
}

export type UnitIndex = {
  olx: Map<string, string>;
  byBrand: Map<string, { key: string; mk: string }[]>;
  all: { key: string; mk: string; brand: string }[];
};

const squash = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

export function unitIndex(cars: CatalogCar[]): UnitIndex {
  const olx = new Map<string, string>();
  const byBrand = new Map<string, { key: string; mk: string }[]>();
  const all: UnitIndex["all"] = [];
  const seen = new Set<string>();
  for (const c of cars) {
    const key = familyKey(c);
    if (c.olxTitle) olx.set(squash(c.olxTitle), key);
    if (seen.has(key)) continue;
    seen.add(key);
    const b = brandKey(c.brand);
    const mk = key.slice(b.length + 1);
    const list = byBrand.get(b) ?? [];
    list.push({ key, mk });
    byBrand.set(b, list);
    all.push({ key, mk, brand: b });
  }
  return { olx, byBrand, all };
}

/** Kata model cocok: sama persis, atau sebutan huruf saja untuk Mercedes bernomor ("CLA" = CLA200). */
function modelHit(t: string, mk: string) {
  return t === mk || (/^[a-z]{2,}$/.test(t) && new RegExp(`^${t}\\d{2,3}$`).test(mk));
}

/** Nama ringkas unit yang tidak ada di katalog: kata sebelum tahun / tanda kurung, maksimal 3 kata. */
function otherLabel(unit: string) {
  const cut = unit.split(/[(/]|\b(?:19[5-9]\d|20[0-4]\d)\b/)[0].trim() || unit.trim();
  return cut.split(/\s+/).slice(0, 3).join(" ").replace(/[!,.;:]+$/, "");
}

export function matchUnit(unit: string, idx: UnitIndex): UnitMatch {
  const exact = idx.olx.get(squash(unit));
  if (exact) return { family: exact };
  const ts = tokens(unit);
  const brands = ts.filter((t) => idx.byBrand.has(t));
  const pick = (cands: { key: string; mk: string; brand?: string }[], aliasOf: (t: string, brand?: string) => string) => {
    const hits = new Set<string>();
    for (const c of cands) for (const t of ts) if (modelHit(aliasOf(t, c.brand), c.mk)) hits.add(c.key);
    return hits.size === 1 ? [...hits][0] : null;
  };
  if (brands.length) {
    const b = brands[0];
    const alias = MODEL_ALIAS[b] ?? {};
    const hit = pick(idx.byBrand.get(b)!, (t) => alias[t] ?? t);
    if (hit) return { family: hit };
  } else if (!ts.some((t) => KNOWN_BRANDS.has(t))) {
    // tanpa nama merek (mis. judul iklan "Rare! Abarth 500 …"): cocok bila hanya satu model katalog yang pas
    const hit = pick(idx.all, (t, br) => (br ? (MODEL_ALIAS[br]?.[t] ?? t) : t));
    if (hit) return { family: hit };
  }
  const label = otherLabel(unit);
  const lt = tokens(label);
  return { other: lt.slice(0, 2).join(" ") || squash(unit), label };
}

// Merek lain yang umum di chat (bukan stok): supaya "Honda Jazz" tidak dicocokkan ke model lain yang kebetulan sama katanya.
const KNOWN_BRANDS = new Set(
  "toyota honda daihatsu suzuki mitsubishi nissan mazda hyundai kia wuling chery bmw mercedesbenz audi volkswagen mini fiat jeep chevrolet ford lexus subaru isuzu peugeot volvo porsche landrover rangerover dfsk byd mg tesla piaggio vespa brp yamaha kawasaki".split(
    " ",
  ),
);
