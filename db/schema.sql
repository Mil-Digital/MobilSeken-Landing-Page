-- Skema database MS Garage (Neon Postgres). Aman dijalankan berulang (idempotent).

create table if not exists cars (
  id              text primary key,                -- kode unit: kode Vehicle Inventory (MSB-073) atau sementara MS-0045
  status          text not null check (status in ('ready', 'booking', 'sold')),
  featured        boolean not null default false,
  brand           text not null,
  model           text not null,
  variant         text not null default '',
  year            int not null,
  price           bigint not null,
  mileage_km      int not null default 0,
  transmission    text not null,
  fuel            text not null,
  color           text not null,
  body_type       text not null,
  location        text not null default 'Bandung',
  description     text not null default '',
  specs           jsonb not null default '[]',
  images          jsonb not null default '[]',     -- [{src, width, height, blurDataURL}]
  created_at      text not null,                   -- YYYY-MM-DD
  olx_listing_id  text unique,                     -- satu iklan OLX = satu mobil
  olx_url         text,
  olx_seller_id   text,
  olx_status      text,
  olx_title       text,
  synced_at       timestamptz,
  updated_at      timestamptz not null default now()
);

-- Kelompok navigasi stok (SUV / MPV / Sedan). Disarankan saat impor, bisa diubah di admin.
alter table cars add column if not exists category text check (category in ('SUV', 'MPV', 'Sedan'));

-- Kode mobil di sheet Vehicle Inventory (mis. MSB-073), diisi di /admin/katalog (Des 2026). Dipakai untuk teks WhatsApp /
-- label kode unit dan dibaca Apps Script Advertising Log lewat /api/katalog/kode. Juga dibuat otomatis oleh store/local.ts.
alter table cars add column if not exists inventory_code text;

-- Kode unit lama → kode sekarang (Des 2026). Kode unit = kode Vehicle Inventory (MSB-073); mobil baru dari OLX memakai
-- kode sementara MS-00xx sampai kode MSB diisi di /admin/katalog. Saat diganti, link lama (/mobil/MS-0012-…) dialihkan
-- ke kode baru dan events.car_id ikut dipindah. Juga dibuat otomatis oleh store/local.ts.
create table if not exists car_aliases (old_id text primary key, new_id text not null, renamed_at timestamptz not null default now());

-- Peristiwa pengunjung untuk dashboard: klik kartu, klik WhatsApp/telepon (leads), dll.
create table if not exists events (
  id            bigserial primary key,
  ts            timestamptz not null default now(),
  type          text not null,
  car_id        text,
  label         text,
  path          text,
  session       text,
  utm_source    text,
  utm_medium    text,
  utm_campaign  text,
  referrer      text,
  device        text
);
create index if not exists events_ts_idx on events (ts desc);
create index if not exists events_type_ts_idx on events (type, ts desc);
create index if not exists events_car_idx on events (car_id) where car_id is not null;

-- Analytics: atribusi iklan (Meta/Google) dan pengunjung unik.
alter table events add column if not exists visitor text;       -- id anonim per browser (localStorage)
alter table events add column if not exists utm_content text;   -- nama iklan (Meta: {{ad.name}})
alter table events add column if not exists utm_term text;      -- nama ad set (Meta: {{adset.name}})
alter table events add column if not exists click_id text;      -- 'fbclid' | 'gclid' | 'ttclid' (ada/tidaknya saja, bukan nilainya)
alter table events add column if not exists channel text;       -- meta_ads | meta_organic | google_ads | google | tiktok | direct | other
alter table events add column if not exists platform text;      -- facebook | instagram | messenger | audience_network | …
create index if not exists events_session_idx on events (session);
create index if not exists events_channel_ts_idx on events (channel, ts desc);

-- Kualitas lead & lokasi (Des 2026).
-- junk: klik WA/telepon yang tidak dihitung sebagai lead (klik ganda untuk mobil yang sama dalam 24 jam,
-- atau terjadi < 1,5 detik setelah halaman tampil = kemungkinan tersentuh tidak sengaja). Tidak dikirim ke Meta.
alter table events add column if not exists junk boolean not null default false;
-- Perkiraan lokasi dari alamat IP (header Vercel). Tidak menyimpan alamat IP.
alter table events add column if not exists city text;
alter table events add column if not exists region text;   -- kode provinsi ISO 3166-2, mis. JB, JK, BT
alter table events add column if not exists country text;  -- kode negara, mis. ID
create index if not exists events_lead_visitor_idx on events (visitor, ts desc) where type in ('wa_click', 'tel_click');

-- Leads chat ASLI dari extension MS Leads Tracker (Des 2026) — WhatsApp/ManyChat, Messenger & Instagram/Meta, OLX.
-- Juga dibuat otomatis oleh src/lib/leads/db.ts bila belum ada.
-- chat_leads: satu baris per kontak (snapshot terakhir dari extension, diganti utuh setiap kiriman).
create table if not exists chat_leads (key text primary key, day text not null, channel text not null, data jsonb not null);
create index if not exists chat_leads_day_idx on chat_leads (day);
-- chat_state: info sync, channel, kelengkapan data per hari (satu baris, id = 1).
create table if not exists chat_state (id int primary key, data jsonb not null, pushed_at timestamptz not null default now());
-- chat_edits: koreksi dari website (keluarkan / ubah tanggal) yang belum diterapkan extension.
create table if not exists chat_edits (key text primary key, excluded boolean, day text, at bigint not null);

-- Riwayat sync katalog OLX otomatis (extension MS Leads Tracker → /api/olx/sync), ±300 catatan terakhir.
-- Juga dibuat otomatis oleh src/lib/olx/sync-log.ts bila belum ada.
create table if not exists olx_sync_log (id bigserial primary key, at timestamptz not null default now(), data jsonb not null);
