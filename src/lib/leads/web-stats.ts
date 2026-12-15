import "server-only";

// Data website (tabel events) untuk tab "Analisa" di Leads Chat, per periode [from, to] (tanggal Asia/Jakarta).
// Angka orang = pengunjung unik (visitor). Klik WA/telepon yang ditandai junk (ganda / tidak sengaja) tidak dihitung.
// Per mobil dikelompokkan per MODEL (lib/leads/units) supaya bisa disandingkan dengan chat yang menyebut unit.

import { neon } from "@neondatabase/serverless";
import { readStoredCars } from "@/lib/store/local";
import { buildFamilies, familyKey, type CatalogCar, type Family } from "./units";

export type WebStats = {
  from: string;
  to: string;
  /** Hari pertama website mencatat pengunjung (null = belum ada data). */
  since: string | null;
  /** Hari pertama lokasi (kota/provinsi) tercatat. */
  geoSince: string | null;
  totals: { visitors: number; meta: number; viewers: number; wa: number; tel: number; waClicks: number; junk: number };
  daily: { day: string; visitors: number; wa: number }[];
  /** Per model: orang yang melihat, orang yang klik WA / telepon, orang dari iklan Meta. */
  families: { key: string; viewers: number; wa: number; tel: number; meta: number }[];
  categories: { name: string; viewers: number; wa: number }[];
  /** Kode provinsi ISO (XX = luar negeri). */
  regions: { code: string; visitors: number; wa: number }[];
  cities: { name: string; region: string | null; visitors: number; wa: number }[];
  /** Orang yang klik WA dan lokasinya diketahui. */
  geoWa: number;
  catalog: (Family & { image: string | null })[];
  cars: CatalogCar[];
};

const n = (v: unknown) => Number(v ?? 0);
const day = (v: unknown) => (v ? new Date(v as string).toLocaleDateString("sv-SE", { timeZone: "Asia/Jakarta" }) : null);

export async function webStats(from: string, to: string): Promise<WebStats> {
  const stored = await readStoredCars();
  const cars: CatalogCar[] = stored.map((c) => ({
    id: c.id,
    brand: c.brand,
    model: c.model,
    year: c.year,
    status: c.status,
    category: c.category ?? null,
    price: c.price,
    olxTitle: c.olx?.title ?? null,
  }));
  const image = new Map(stored.map((c) => [c.id, c.images[0]?.src ?? null]));
  const catalog = buildFamilies(cars).map((f) => ({ ...f, image: image.get(f.units[0].id) ?? null }));
  const empty: WebStats = {
    from,
    to,
    since: null,
    geoSince: null,
    totals: { visitors: 0, meta: 0, viewers: 0, wa: 0, tel: 0, waClicks: 0, junk: 0 },
    daily: [],
    families: [],
    categories: [],
    regions: [],
    cities: [],
    geoWa: 0,
    catalog,
    cars,
  };
  const url = process.env.DATABASE_URL;
  if (!url) return empty;
  const sql = neon(url);
  const map = JSON.stringify(cars.map((c) => ({ id: c.id, fam: familyKey(c), cat: c.category ?? "" })));
  // batas periode sebagai timestamptz (pakai indeks ts)
  const lo = sql`(${from}::date)::timestamp at time zone 'Asia/Jakarta'`;
  const hi = sql`((${to}::date + 1)::timestamp at time zone 'Asia/Jakarta')`;

  const [totals, daily, families, categories, regions, cities, meta] = await Promise.all([
    sql`
      select count(distinct visitor) visitors,
        count(distinct visitor) filter (where channel = 'meta_ads') meta,
        count(distinct visitor) filter (where car_id is not null) viewers,
        count(distinct visitor) filter (where type = 'wa_click' and not junk) wa,
        count(distinct visitor) filter (where type = 'tel_click' and not junk) tel,
        count(*) filter (where type = 'wa_click' and not junk) wa_clicks,
        count(*) filter (where type in ('wa_click', 'tel_click') and junk) junk
      from events where ts >= ${lo} and ts < ${hi}`,
    sql`
      select to_char((ts at time zone 'Asia/Jakarta')::date, 'YYYY-MM-DD') as day, count(distinct visitor) visitors,
        count(distinct visitor) filter (where type = 'wa_click' and not junk) wa
      from events where ts >= ${lo} and ts < ${hi} group by 1 order by 1`,
    sql`
      select m.fam, count(distinct e.visitor) viewers,
        count(distinct e.visitor) filter (where e.type = 'wa_click' and not e.junk) wa,
        count(distinct e.visitor) filter (where e.type = 'tel_click' and not e.junk) tel,
        count(distinct e.visitor) filter (where e.channel = 'meta_ads') meta
      from events e join jsonb_to_recordset(${map}::jsonb) as m(id text, fam text, cat text) on m.id = e.car_id
      where e.ts >= ${lo} and e.ts < ${hi} group by m.fam`,
    sql`
      select coalesce(nullif(m.cat, ''), '-') as name, count(distinct e.visitor) viewers,
        count(distinct e.visitor) filter (where e.type = 'wa_click' and not e.junk) wa
      from events e join jsonb_to_recordset(${map}::jsonb) as m(id text, fam text, cat text) on m.id = e.car_id
      where e.ts >= ${lo} and e.ts < ${hi} group by 1`,
    sql`
      select case when country = 'ID' then region else 'XX' end as code, count(distinct visitor) visitors,
        count(distinct visitor) filter (where type = 'wa_click' and not junk) wa
      from events where ts >= ${lo} and ts < ${hi} and region is not null
      group by 1 order by 3 desc, 2 desc limit 12`,
    sql`
      select city as name, region, count(distinct visitor) visitors,
        count(distinct visitor) filter (where type = 'wa_click' and not junk) wa
      from events where ts >= ${lo} and ts < ${hi} and city is not null and country = 'ID'
      group by city, region order by 4 desc, 3 desc limit 10`,
    sql`
      select (select min(ts) from events) as since, (select min(ts) from events where city is not null) as geo_since,
        (select count(distinct visitor) from events where ts >= ${lo} and ts < ${hi} and region is not null and type = 'wa_click' and not junk) as geo_wa`,
  ]);
  const t = totals[0] ?? {};
  return {
    ...empty,
    since: day(meta[0]?.since),
    geoSince: day(meta[0]?.geo_since),
    totals: { visitors: n(t.visitors), meta: n(t.meta), viewers: n(t.viewers), wa: n(t.wa), tel: n(t.tel), waClicks: n(t.wa_clicks), junk: n(t.junk) },
    daily: daily.map((r) => ({ day: String(r.day), visitors: n(r.visitors), wa: n(r.wa) })),
    families: families.map((r) => ({ key: String(r.fam), viewers: n(r.viewers), wa: n(r.wa), tel: n(r.tel), meta: n(r.meta) })),
    categories: categories.map((r) => ({ name: String(r.name), viewers: n(r.viewers), wa: n(r.wa) })),
    regions: regions.map((r) => ({ code: String(r.code), visitors: n(r.visitors), wa: n(r.wa) })),
    cities: cities.map((r) => ({ name: String(r.name), region: (r.region as string) ?? null, visitors: n(r.visitors), wa: n(r.wa) })),
    geoWa: n(meta[0]?.geo_wa),
  };
}
