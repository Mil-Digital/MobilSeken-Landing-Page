// Penyimpanan katalog mobil.
// - Data: Neon Postgres (tabel cars) bila DATABASE_URL ada; selain itu file content/catalog/cars.json.
// - Foto: Vercel Blob bila BLOB_READ_WRITE_TOKEN ada (store harus bertipe Public); di laptop, bila Blob
//   belum bisa dipakai, foto disimpan ke public/catalog supaya impor tetap jalan.

import { neon } from "@neondatabase/serverless";
import { put } from "@vercel/blob";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, normalize, sep } from "node:path";
import type { Car, CarImage, CarStatus } from "@/lib/cars";
import { isCategory, suggestCategory } from "@/lib/category";

const CATALOG_FILE = join(process.cwd(), "content", "catalog", "cars.json");
const MEDIA_ROOT = join(process.cwd(), "public", "catalog");

export type StoredCar = Car & {
  source: "olx";
  olx: { listingId: string; url: string; sellerId: string | null; status: string | null; syncedAt: string; title: string };
};

const db = () => (process.env.DATABASE_URL ? neon(process.env.DATABASE_URL) : null);
export const usingDatabase = () => !!process.env.DATABASE_URL;

/** Bisa menyimpan? Dengan database: ya. Tanpa database: hanya di laptop (disk Vercel read-only). */
export const storageWritable = () => usingDatabase() || !process.env.VERCEL;

// ───────────── baca ─────────────

type Row = {
  id: string;
  status: CarStatus;
  featured: boolean;
  brand: string;
  model: string;
  variant: string;
  year: number;
  price: string | number;
  mileage_km: number;
  transmission: "Otomatis" | "Manual";
  fuel: string;
  color: string;
  body_type: string;
  category: string | null;
  location: string;
  description: string;
  specs: { label: string; value: string }[];
  images: CarImage[];
  created_at: string;
  olx_listing_id: string | null;
  olx_url: string | null;
  olx_seller_id: string | null;
  olx_status: string | null;
  olx_title: string | null;
  synced_at: string | Date | null;
  inventory_code?: string | null;
};

const fromRow = (r: Row): StoredCar => ({
  id: r.id,
  status: r.status,
  featured: r.featured,
  brand: r.brand,
  model: r.model,
  variant: r.variant,
  year: r.year,
  price: Number(r.price),
  mileageKm: r.mileage_km,
  transmission: r.transmission,
  fuel: r.fuel,
  color: r.color,
  bodyType: r.body_type,
  category: isCategory(r.category) ? r.category : suggestCategory({ model: r.model, variant: r.variant, bodyType: r.body_type }),
  location: r.location,
  description: r.description,
  specs: r.specs ?? [],
  images: r.images ?? [],
  createdAt: r.created_at,
  inventoryCode: r.inventory_code ?? null,
  source: "olx",
  olx: {
    listingId: r.olx_listing_id ?? "",
    url: r.olx_url ?? "",
    sellerId: r.olx_seller_id,
    status: r.olx_status,
    syncedAt: r.synced_at ? new Date(r.synced_at).toISOString() : "",
    title: r.olx_title ?? "",
  },
});

function readFileCars(): StoredCar[] {
  try {
    const cars = JSON.parse(readFileSync(CATALOG_FILE, "utf8")) as StoredCar[];
    return cars.map((c) => (isCategory(c.category) ? c : { ...c, category: suggestCategory(c) }));
  } catch {
    return [];
  }
}

/** Semua mobil katalog, terbaru dulu. */
export async function readStoredCars(): Promise<StoredCar[]> {
  const sql = db();
  if (!sql) return readFileCars();
  const rows = (await sql`select * from cars order by created_at desc, id desc`) as Row[];
  return rows.map(fromRow);
}

// ───────────── tulis ─────────────

function writeFileCars(cars: StoredCar[]) {
  mkdirSync(dirname(CATALOG_FILE), { recursive: true });
  const tmp = CATALOG_FILE + ".tmp";
  writeFileSync(tmp, JSON.stringify(cars, null, 1) + "\n");
  renameSync(tmp, CATALOG_FILE); // tulis atomik
}

/**
 * Simpan mobil (baru atau pembaruan). Untuk mobil baru, `insertOnly` mencegah menimpa kode unit
 * yang kebetulan baru dipakai impor lain: kembalikan false bila kode sudah terpakai.
 */
export async function saveCar(car: StoredCar, insertOnly = false): Promise<boolean> {
  const sql = db();
  if (!sql) {
    const cars = readFileCars();
    if (insertOnly && cars.some((c) => c.id === car.id)) return false;
    writeFileCars([car, ...cars.filter((c) => c.id !== car.id)]);
    return true;
  }
  const values = [
    car.id, car.status, car.featured, car.brand, car.model, car.variant, car.year, car.price, car.mileageKm,
    car.transmission, car.fuel, car.color, car.bodyType, car.location, car.description, JSON.stringify(car.specs),
    JSON.stringify(car.images), car.createdAt, car.olx.listingId, car.olx.url, car.olx.sellerId, car.olx.status,
    car.olx.title, car.olx.syncedAt, car.category,
  ];
  const insert = `insert into cars (id, status, featured, brand, model, variant, year, price, mileage_km, transmission,
      fuel, color, body_type, location, description, specs, images, created_at, olx_listing_id, olx_url, olx_seller_id,
      olx_status, olx_title, synced_at, category)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb,$17::jsonb,$18,$19,$20,$21,$22,$23,$24,$25)`;
  if (insertOnly) {
    const rows = await sql.query(`${insert} on conflict (id) do nothing returning id`, values);
    return (rows as unknown[]).length > 0;
  }
  await sql.query(
    `${insert} on conflict (id) do update set
      status = excluded.status, featured = excluded.featured, brand = excluded.brand, model = excluded.model,
      variant = excluded.variant, year = excluded.year, price = excluded.price, mileage_km = excluded.mileage_km,
      transmission = excluded.transmission, fuel = excluded.fuel, color = excluded.color, body_type = excluded.body_type,
      location = excluded.location, description = excluded.description, specs = excluded.specs, images = excluded.images,
      olx_listing_id = excluded.olx_listing_id, olx_url = excluded.olx_url, olx_seller_id = excluded.olx_seller_id,
      olx_status = excluded.olx_status, olx_title = excluded.olx_title, synced_at = excluded.synced_at,
      category = excluded.category, updated_at = now()`,
    values,
  );
  return true;
}

/** Ubah sebagian data satu mobil (mis. status). Data mobil tidak pernah dihapus. */
export async function updateStoredCar(id: string, patch: Partial<Pick<StoredCar, "status" | "featured" | "category">>): Promise<boolean> {
  const sql = db();
  if (!sql) {
    const cars = readFileCars();
    const i = cars.findIndex((c) => c.id === id);
    if (i < 0) return false;
    cars[i] = { ...cars[i], ...patch };
    writeFileCars(cars);
    return true;
  }
  const rows = await sql`
    update cars set
      status = coalesce(${patch.status ?? null}, status),
      featured = coalesce(${patch.featured ?? null}, featured),
      category = coalesce(${patch.category ?? null}, category),
      updated_at = now()
    where id = ${id}
    returning id`;
  return rows.length > 0;
}

let inventoryColumn: Promise<unknown> | null = null;
/** Kolom inventory_code ditambahkan Des 2026; dibuat otomatis bila belum ada (lihat db/schema.sql). */
function ensureInventoryColumn(sql: NonNullable<ReturnType<typeof db>>) {
  inventoryColumn ??= sql`alter table cars add column if not exists inventory_code text`.catch((e) => {
    inventoryColumn = null;
    throw e;
  });
  return inventoryColumn;
}

// ───────────── kode unit lama (setelah diganti ke kode Vehicle Inventory) ─────────────

const ALIAS_FILE = join(process.cwd(), "content", "catalog", "aliases.json");

function readFileAliases(): Record<string, string> {
  try {
    return JSON.parse(readFileSync(ALIAS_FILE, "utf8")) as Record<string, string>;
  } catch {
    return {};
  }
}

let aliasTable: Promise<unknown> | null = null;
/** Tabel car_aliases (Des 2026): kode unit lama → kode sekarang. Dibuat otomatis bila belum ada (lihat db/schema.sql). */
function ensureAliasTable(sql: NonNullable<ReturnType<typeof db>>) {
  aliasTable ??= sql`create table if not exists car_aliases (
      old_id text primary key, new_id text not null, renamed_at timestamptz not null default now())`.catch((e) => {
    aliasTable = null;
    throw e;
  });
  return aliasTable;
}

/** Semua kode unit lama → kode sekarang, mis. { "MS-0012": "MSB-073" }. */
export async function readCarAliases(): Promise<Record<string, string>> {
  const sql = db();
  if (!sql) return readFileAliases();
  await ensureAliasTable(sql);
  const rows = (await sql`select old_id, new_id from car_aliases`) as { old_id: string; new_id: string }[];
  return Object.fromEntries(rows.map((r) => [r.old_id, r.new_id]));
}

/**
 * Kode lama → kode sekarang, untuk link lama (iklan, OLX, Google) dan halaman lama yang masih terbuka di browser.
 * Kode yang tidak pernah diganti dikembalikan apa adanya.
 */
export async function currentCarIds(ids: string[]): Promise<string[]> {
  const legacy = ids.filter((id) => /^MS-\d{4}$/.test(id));
  if (!legacy.length) return ids;
  let map: Record<string, string> = {};
  const sql = db();
  if (!sql) map = readFileAliases();
  else {
    try {
      const rows = (await sql`select old_id, new_id from car_aliases where old_id = any(${legacy})`) as { old_id: string; new_id: string }[];
      map = Object.fromEntries(rows.map((r) => [r.old_id, r.new_id]));
    } catch {
      return ids; // tabel belum ada = belum pernah ada kode yang diganti
    }
  }
  return ids.map((id) => map[id] ?? id);
}

/**
 * Ganti kode unit satu mobil (mis. MS-0012 → MSB-073), sekaligus: kode Vehicle Inventory, riwayat event pengunjung,
 * dan catatan kode lama (link lama dialihkan). Satu transaksi: berhasil semua atau tidak sama sekali.
 * Foto tidak dipindah (alamat foto tidak bergantung pada kode unit).
 */
export async function renameStoredCar(from: string, to: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const sql = db();
  if (!sql) {
    const cars = readFileCars();
    const i = cars.findIndex((c) => c.id === from);
    if (i < 0) return { ok: false, error: "Mobil tidak ditemukan." };
    if (cars.some((c) => c.id === to)) return { ok: false, error: `Kode ${to} sudah dipakai mobil lain.` };
    cars[i] = { ...cars[i], id: to, inventoryCode: to };
    writeFileCars(cars);
    const aliases = readFileAliases();
    for (const k of Object.keys(aliases)) if (aliases[k] === from) aliases[k] = to;
    delete aliases[to];
    aliases[from] = to;
    mkdirSync(dirname(ALIAS_FILE), { recursive: true });
    writeFileSync(ALIAS_FILE, JSON.stringify(aliases, null, 1) + "\n");
    return { ok: true };
  }
  await Promise.all([ensureInventoryColumn(sql), ensureAliasTable(sql)]);
  const [have, taken, events] = await Promise.all([
    sql`select 1 from cars where id = ${from}`,
    sql`select 1 from cars where id = ${to}`,
    sql`select to_regclass('public.events') is not null as ok`,
  ]);
  if (!have.length) return { ok: false, error: "Mobil tidak ditemukan." };
  if (taken.length) return { ok: false, error: `Kode ${to} sudah dipakai mobil lain.` };
  try {
    await sql.transaction([
      sql`update cars set id = ${to}, inventory_code = ${to}, updated_at = now() where id = ${from}`,
      ...(events[0]?.ok ? [sql`update events set car_id = ${to} where car_id = ${from}`] : []),
      sql`update car_aliases set new_id = ${to}, renamed_at = now() where new_id = ${from}`,
      sql`delete from car_aliases where old_id = ${to}`,
      sql`insert into car_aliases (old_id, new_id) values (${from}, ${to})
        on conflict (old_id) do update set new_id = excluded.new_id, renamed_at = now()`,
    ]);
  } catch (e) {
    return { ok: false, error: `Kode unit gagal diganti: ${(e as Error).message}` };
  }
  return { ok: true };
}

/** Simpan / hapus kode Vehicle Inventory satu mobil (null = hapus). Tidak disentuh impor & sync OLX. */
export async function setStoredInventoryCode(id: string, code: string | null): Promise<boolean> {
  const sql = db();
  if (!sql) {
    const cars = readFileCars();
    const i = cars.findIndex((c) => c.id === id);
    if (i < 0) return false;
    cars[i] = { ...cars[i], inventoryCode: code };
    writeFileCars(cars);
    return true;
  }
  await ensureInventoryColumn(sql);
  const rows = await sql`update cars set inventory_code = ${code}, updated_at = now() where id = ${id} returning id`;
  return rows.length > 0;
}

// ───────────── foto ─────────────

function putLocal(key: string, data: Buffer): string {
  const file = normalize(join(MEDIA_ROOT, key));
  if (!file.startsWith(MEDIA_ROOT + sep)) throw new Error("path foto tidak valid");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data);
  return `/catalog/${key}`;
}

/** Simpan foto, kembalikan URL publiknya. key: "MS-0007/abcd…-1080.webp" */
export async function putMedia(key: string, data: Buffer): Promise<string> {
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    try {
      const { url } = await put(`cars/${key}`, data, {
        access: "public",
        contentType: "image/webp",
        addRandomSuffix: false,
        allowOverwrite: true,
        cacheControlMaxAge: 31536000,
      });
      return url;
    } catch (e) {
      if (process.env.VERCEL) {
        throw new Error(
          /private/i.test((e as Error).message)
            ? "Store Vercel Blob bertipe Private. Buat store Blob baru bertipe Public."
            : `Foto gagal disimpan ke Blob: ${(e as Error).message}`,
        );
      }
      // Di laptop: tetap jalan dengan menyimpan ke public/catalog.
    }
  } else if (process.env.VERCEL) {
    throw new Error("Penyimpanan foto belum tersambung (BLOB_READ_WRITE_TOKEN).");
  }
  return putLocal(key, data);
}
