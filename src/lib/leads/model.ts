// Leads chat ASLI (bukan klik tombol) dari extension MS Leads Tracker: WhatsApp (ManyChat), Messenger & Instagram
// (Meta Business Suite), OLX. Extension membaca inbox di Chrome, mengirim snapshot ke /api/leads/ingest,
// halaman /admin/leads menghitung laporan dengan aturan yang SAMA dengan dashboard extension (lib/report.js):
// satu kontak = satu lead per channel, bertanggal pertama kali chat. Modul ini murni (dipakai server & browser).

export type ChannelKey = "wa" | "ig" | "fb" | "olx" | "mc_ig" | "mc_tt";
export type AccuracyLevel = "exact" | "good" | "approx" | "manual";

export type ChannelInfo = { key: ChannelKey; label: string; short: string; color: string; soft: string; source: string };
export type SourceInfo = { label: string; enabled: boolean; url: string };

export type Lead = {
  key: string;
  source: string;
  channel: ChannelKey;
  /** Tanggal lead (YYYY-MM-DD, zona waktu laporan). */
  day: string;
  /** false = waktu tampil di inbox melewati tengah malam → tanggal perkiraan ±1 hari. */
  certain: boolean;
  at: number;
  start: number;
  end: number;
  precision: string;
  timeSrc: string | null;
  accuracy: { level: AccuracyLevel; label: string };
  name: string;
  extId: string | null;
  phone: string | null;
  handle: string | null;
  unit: string | null;
  snippet: string | null;
  adReply: boolean;
  link: string | null;
  lastActive: number | null;
  firstSeen: number | null;
  /** Dihitung sebagai lead (channel aktif, tidak dikeluarkan). */
  counted: boolean;
  /**
   * user = dikeluarkan manual, rule = nama cocok daftar "Bukan lead", web = dikeluarkan dari website,
   * dup = pengaman dobel extension: orang yang sama sudah tercatat sebagai lead lain (dupOf).
   */
  excluded: "user" | "rule" | "web" | "dup" | null;
  dupOf?: string | null;
  manualDay: string | null;
  reeng: { at: number; gapDays: number; day: string; certain: boolean }[];
  /** Ada edit dari website yang belum diterapkan extension. */
  pendingEdit?: boolean;
};

export type SyncLogEntry = {
  trigger: string;
  startedAt: number;
  finishedAt: number | null;
  sources: Record<string, { status: string; error: string | null; added: number; notes: string[] }>;
};

export type Snapshot = {
  v: 1;
  app: string;
  tz: string;
  pushedAt: number;
  lastSync: number | null;
  reengageDays: number;
  detectAds: boolean;
  autoSync: { enabled: boolean; minutes: number; startHour: number; endHour: number };
  channels: ChannelInfo[];
  sources: Record<string, SourceInfo>;
  coverage: Record<string, { days: Record<string, "full" | "partial">; until: number | null }>;
  syncLog: SyncLogEntry[];
  leads: Lead[];
  /** v1.2.2+: aturan nama "bukan lead" di extension. */
  excludeNames?: string[];
  /** v1.2.3+: "Jangkauan mundur saat sync" (hari). Hari lebih lama dari ini tidak diambil otomatis. */
  lookbackDays?: number;
  /** v1.2.2+: perangkat (Chrome) yang mengirim snapshot ini = perangkat utama. */
  device?: DeviceInfo | null;
  /** Diisi SERVER saat menyimpan: chat paling lama yang pernah terbaca per channel (lihat inboxReach). */
  reach?: Record<string, ReachMark>;
};
/** Kontak dengan aktivitas terakhir paling lama yang terbaca di inbox satu channel = sampai mana inbox terbaca. */
export type ReachMark = { at: number; key: string };
export type DeviceInfo = { id: string; name: string };

export type LeadEdit = { key: string; excluded: boolean | null; day: string | null; at: number };

export type LeadEvent = { lead: Lead; day: string; certain: boolean; at: number; re: boolean };

// ───────────── waktu (tanpa library; zona waktu lewat Intl) ─────────────

export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;
export const ID_MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
export const ID_MONTHS_LONG = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
export const ID_DOW_LONG = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

const dtfCache = new Map<string, Intl.DateTimeFormat>();
function dtf(tz: string) {
  let f = dtfCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
    dtfCache.set(tz, f);
  }
  return f;
}
export function parts(ms: number, tz: string) {
  const o: Record<string, string> = {};
  for (const p of dtf(tz).formatToParts(new Date(ms))) o[p.type] = p.value;
  return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour % 24, mi: +o.minute };
}
const pad = (n: number) => String(n).padStart(2, "0");
export function dayKey(ms: number, tz: string) {
  const p = parts(ms, tz);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}
export function addDays(key: string, n: number) {
  const [y, m, d] = key.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}
export function dayRange(a: string, b: string) {
  const out: string[] = [];
  for (let k = a; k <= b && out.length < 2000; k = addDays(k, 1)) out.push(k);
  return out;
}
/** 0 = Minggu. */
export function weekday(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
export function intervalDay(start: number, end: number, tz: string) {
  const a = dayKey(start, tz);
  const b = dayKey(end, tz);
  return a === b ? { day: a, certain: true } : { day: dayKey(Math.round((start + end) / 2), tz), certain: false };
}
export function fmtDay(key: string, style?: "long" | "medium" | "short") {
  const [y, m, d] = key.split("-").map(Number);
  if (style === "long") return `${ID_DOW_LONG[weekday(key)]}, ${d} ${ID_MONTHS_LONG[m - 1]} ${y}`;
  if (style === "medium") return `${d} ${ID_MONTHS[m - 1]} ${y}`;
  return `${d} ${ID_MONTHS[m - 1]}`;
}
export function fmtTime(ms: number, tz: string) {
  const p = parts(ms, tz);
  return `${pad(p.h)}.${pad(p.mi)}`;
}
export function fmtDateTime(ms: number, tz: string) {
  return `${fmtDay(dayKey(ms, tz))} ${fmtTime(ms, tz)}`;
}
export function fmtAgo(ms: number, now = Date.now()) {
  const d = Math.max(0, now - ms);
  if (d < MIN) return "baru saja";
  if (d < HOUR) return `${Math.floor(d / MIN)} menit lalu`;
  if (d < DAY) return `${Math.floor(d / HOUR)} jam lalu`;
  return `${Math.floor(d / DAY)} hari lalu`;
}
export const fmt = (n: number) => Number(n || 0).toLocaleString("id-ID");
export function rangeText(a: string, b: string) {
  if (a === b) return fmtDay(a, "long");
  return `${fmtDay(a, a.slice(0, 4) === b.slice(0, 4) ? "short" : "medium")} – ${fmtDay(b, "medium")}`;
}

// ───────────── periode ─────────────

export const PRESETS = [
  { key: "today", seg: "Hari ini", label: "Hari ini" },
  { key: "yesterday", seg: "Kemarin", label: "Kemarin" },
  { key: "7d", seg: "7 hari", label: "7 hari terakhir" },
  { key: "14d", seg: "14 hari", label: "14 hari terakhir" },
  { key: "30d", seg: "30 hari", label: "30 hari terakhir" },
  { key: "month", seg: "Bulan ini", label: "Bulan ini" },
  { key: "lastmonth", seg: "Bulan lalu", label: "Bulan lalu" },
] as const;
export type PresetKey = (typeof PRESETS)[number]["key"];

export function presetRange(key: string, today: string): [string, string] | null {
  switch (key) {
    case "today":
      return [today, today];
    case "yesterday":
      return [addDays(today, -1), addDays(today, -1)];
    case "7d":
      return [addDays(today, -6), today];
    case "14d":
      return [addDays(today, -13), today];
    case "30d":
      return [addDays(today, -29), today];
    case "month":
      return [today.slice(0, 8) + "01", today];
    case "lastmonth": {
      const lastPrev = addDays(today.slice(0, 8) + "01", -1);
      return [lastPrev.slice(0, 8) + "01", lastPrev];
    }
    default:
      return null;
  }
}

// ───────────── edit dari website ─────────────

/**
 * Sama dengan lib/report.js extension: lead yang baru terbaca > 36 jam setelah waktunya (mis. "ambil data lama")
 * bertanggal chat TERAKHIR saat itu, bukan chat pertama — kecuali sumbernya waktu dibuat (ManyChat subscribed).
 */
export function lateSeen(l: Pick<Lead, "timeSrc" | "firstSeen" | "end">): boolean {
  return !/^created/.test(l.timeSrc ?? "") && !!l.firstSeen && l.firstSeen - l.end > 36 * 3600 * 1000;
}

/** Terapkan edit website (belum diterapkan extension) ke lead dari snapshot. */
export function applyEdits(leads: Lead[], edits: LeadEdit[], tz: string): Lead[] {
  if (!edits.length) return leads;
  const byKey = new Map(edits.map((e) => [e.key, e]));
  return leads.map((l) => {
    const e = byKey.get(l.key);
    if (!e) return l;
    const n: Lead = { ...l, pendingEdit: true };
    if (e.excluded === true) {
      n.excluded = "web";
      n.counted = false;
    } else if (e.excluded === false) {
      n.excluded = null;
      n.counted = true;
    }
    if (e.day) {
      n.day = e.day;
      n.certain = true;
      n.manualDay = e.day;
      n.accuracy = { level: "manual", label: "Diubah manual" };
    } else if (e.day === "") {
      const d = intervalDay(l.start, l.end, tz);
      n.day = d.day;
      n.certain = d.certain;
      n.manualDay = null;
      n.accuracy = lateSeen(l)
        ? { level: "approx", label: "Perkiraan (chat terakhir)" }
        : l.precision === "exact"
          ? { level: "exact", label: "Tepat" }
          : d.certain
            ? { level: "good", label: "Tanggal pasti" }
            : { level: "approx", label: "Perkiraan (±1 hari)" };
    }
    return n;
  });
}

// ───────────── laporan (port lib/report.js extension) ─────────────

export function events(leads: Lead[], reengageDays: number): LeadEvent[] {
  const out: LeadEvent[] = [];
  for (const l of leads) {
    if (!l.counted) continue;
    out.push({ lead: l, day: l.day, certain: l.certain, at: l.at, re: false });
    if (reengageDays > 0) for (const r of l.reeng) if (r.gapDays >= reengageDays) out.push({ lead: l, day: r.day, certain: r.certain, at: r.at, re: true });
  }
  return out;
}

export type DayRow = { day: string; counts: Record<string, number>; total: number; approx: number; re: number };
export type Daily = { days: DayRow[]; totals: Record<string, number>; total: number; approx: number; channels: ChannelKey[] };

export function daily(evs: LeadEvent[], channels: ChannelKey[], from: string, to: string): Daily {
  const keys = dayRange(from, to);
  const map = new Map<string, DayRow>();
  for (const k of keys) map.set(k, { day: k, counts: Object.fromEntries(channels.map((c) => [c, 0])), total: 0, approx: 0, re: 0 });
  const totals: Record<string, number> = Object.fromEntries(channels.map((c) => [c, 0]));
  let total = 0;
  let approx = 0;
  for (const ev of evs) {
    const row = map.get(ev.day);
    if (!row || !(ev.lead.channel in row.counts)) continue;
    row.counts[ev.lead.channel]++;
    row.total++;
    totals[ev.lead.channel]++;
    total++;
    if (!ev.certain) {
      row.approx++;
      approx++;
    }
    if (ev.re) row.re++;
  }
  return { days: keys.map((k) => map.get(k)!), totals, total, approx, channels };
}

export type Kpi = { value: number; prev: number; spark: number[] };
export function kpis(evs: LeadEvent[], channels: ChannelKey[], from: string, to: string) {
  const n = dayRange(from, to).length;
  const cur = daily(evs, channels, from, to);
  const prev = daily(evs, channels, addDays(from, -n), addDays(from, -1));
  const spark = daily(evs, channels, addDays(to, -13), to);
  const byChannel: Record<string, Kpi> = {};
  for (const c of channels) byChannel[c] = { value: cur.totals[c], prev: prev.totals[c], spark: spark.days.map((d) => d.counts[c]) };
  return { days: n, total: { value: cur.total, prev: prev.total, spark: spark.days.map((d) => d.total) } as Kpi, byChannel, approx: cur.approx, cur };
}

export function topUnits(evs: LeadEvent[], from: string, to: string, limit = 6) {
  const m = new Map<string, { label: string; count: number }>();
  for (const ev of evs) {
    if (ev.re || ev.day < from || ev.day > to || !ev.lead.unit) continue;
    const label = ev.lead.unit.replace(/\s+(19|20)\d{2}$/, "");
    const row = m.get(label) ?? { label, count: 0 };
    row.count++;
    m.set(label, row);
  }
  return [...m.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).slice(0, limit);
}

export function hours(evs: LeadEvent[], from: string, to: string, tz: string) {
  const buckets = new Array<number>(24).fill(0);
  let n = 0;
  for (const ev of evs) {
    if (ev.re || ev.day < from || ev.day > to) continue;
    const l = ev.lead;
    if (!(l.precision === "exact" || l.precision === "minute" || l.precision === "hour")) continue;
    if (l.end - l.start > 2 * HOUR) continue;
    buckets[parts(l.at, tz).h]++;
    n++;
  }
  return { buckets, n };
}

/** Kelengkapan data satu hari untuk semua channel aktif. */
export function dayCoverage(snap: Pick<Snapshot, "coverage" | "channels">, day: string, today: string) {
  if (day > today) return { s: "future" as const, miss: [] as ChannelKey[] };
  const st = snap.channels.map((c) => ({ c: c.key, s: (snap.coverage[c.key]?.days[day] ?? "none") as "full" | "partial" | "none" }));
  if (!st.length) return { s: "none" as const, miss: [] as ChannelKey[] };
  if (st.every((x) => x.s === "full")) return { s: "full" as const, miss: [] as ChannelKey[] };
  if (st.every((x) => x.s === "none")) return { s: "none" as const, miss: st.map((x) => x.c) };
  return { s: "partial" as const, miss: st.filter((x) => x.s !== "full").map((x) => x.c) };
}
export function coveredUntilAll(snap: Pick<Snapshot, "coverage" | "channels">) {
  const list = snap.channels.map((c) => snap.coverage[c.key]?.until ?? null);
  if (!list.length || list.some((x) => x == null)) return null;
  return Math.min(...(list as number[]));
}

/** Teks waktu masuk untuk tampilan (jam hanya bila presisinya cukup). */
export function whenText(ev: LeadEvent, tz: string) {
  const l = ev.lead;
  const d = fmtDay(ev.day);
  if (ev.re || l.precision === "exact" || l.precision === "minute") return `${d} · ${fmtTime(ev.at, tz)}`;
  if (l.precision === "hour") return `${d} · ±${fmtTime(ev.at, tz).slice(0, 2)}.00`;
  return d;
}

// ───────────── CSV ─────────────

function csvCell(v: unknown) {
  if (v == null) return "";
  const s = String(v);
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function toCSV(header: string[], rows: unknown[][]) {
  return "﻿" + [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
}
/** note(day) = catatan kelengkapan data hari itu (kolom "Catatan data"; kosong = lengkap). */
export function dailyCSV(d: Daily, label: (c: ChannelKey) => string, note?: (day: string) => string) {
  const header = ["Tanggal", "Hari", ...d.channels.map(label), "Total", "Perkiraan (±1 hari)", ...(note ? ["Catatan data"] : [])];
  const rows: unknown[][] = d.days.map((r) => [r.day, ID_DOW_LONG[weekday(r.day)], ...d.channels.map((c) => r.counts[c]), r.total, r.approx, ...(note ? [note(r.day)] : [])]);
  rows.push(["TOTAL", "", ...d.channels.map((c) => d.totals[c]), d.total, d.approx, ...(note ? [""] : [])]);
  return toCSV(header, rows);
}
export function leadsCSV(evs: LeadEvent[], tz: string, label: (c: ChannelKey) => string) {
  const header = ["Tanggal", "Jam", "Channel", "Nama", "Kontak", "Unit", "Pesan terakhir", "Dari iklan", "Jenis", "Akurasi waktu", "ID", "Terakhir aktif"];
  const rows = evs.map((ev) => {
    const l = ev.lead;
    const exactish = l.precision === "exact" || l.precision === "minute" || ev.re;
    return [
      ev.day,
      exactish ? fmtTime(ev.at, tz) : "",
      label(l.channel),
      l.name,
      l.phone || l.handle || "",
      l.unit || "",
      l.snippet || "",
      l.adReply ? "Ya" : "",
      ev.re ? "Kembali chat" : "Baru",
      l.accuracy.label,
      l.extId || "",
      l.lastActive ? fmtDateTime(l.lastActive, tz) : "",
    ];
  });
  return toCSV(header, rows);
}

// ───────── auto-sync & jangkauan sync

/** Pilihan "Jangkauan mundur saat sync" (extension membatasi 1–90 hari). */
export const LOOKBACK_OPTS = [7, 14, 30, 45, 60, 90] as const;

/**
 * Perkiraan jadwal auto-sync dari waktu auto-sync terakhir: alarm extension berdetak tiap N menit dan
 * dilewati di luar jam aktif, jadi fase detaknya tetap. late = jadwal berikutnya sudah lewat jauh
 * (Chrome di perangkat utama kemungkinan mati / tidur).
 */
export function autoPlan(
  lastAuto: number | null,
  a: { enabled: boolean; minutes: number; startHour: number; endHour: number },
  now: number,
  tz: string,
): { next: number | null; late: boolean; due: number | null } {
  if (!a.enabled || !lastAuto || !(a.minutes > 0)) return { next: null, late: false, due: null };
  const iv = a.minutes * MIN;
  const inHours = (t: number) => {
    const h = parts(t, tz).h;
    return h >= a.startHour && h < a.endHour;
  };
  let due = lastAuto + iv;
  for (let i = 0; i < 3000 && !inHours(due); i++) due += iv;
  const late = now > due + Math.max(10 * MIN, iv / 2);
  let next = due;
  for (let i = 0; i < 6000 && (next < now || !inHours(next)); i++) next += iv;
  return { next, late, due };
}

/**
 * Hari yang datanya belum lengkap dalam periode [from, to] (sampai kemarin): recent = masih dalam jangkauan
 * sync (diisi otomatis), old = lebih lama dari jangkauan (perlu jangkauan mundur dinaikkan), cut = sebelum
 * batas baca inbox (lihat completeness) — sync / ambil data lama tidak bisa melengkapinya.
 */
export function coverageGaps(
  snap: Pick<Snapshot, "coverage" | "channels" | "lastSync">,
  from: string,
  to: string,
  today: string,
  lookbackDays: number,
  comp?: Record<string, Completeness>,
) {
  const recent: { channel: ChannelKey; days: string[] }[] = [];
  const old: { channel: ChannelKey; days: string[] }[] = [];
  const cut: { channel: ChannelKey; days: string[] }[] = [];
  const end = to < today ? to : addDays(today, -1);
  const reach = addDays(today, -(lookbackDays - 1));
  if (!snap.lastSync || from > end) return { recent, old, cut, reach };
  for (const c of snap.channels) {
    const cov = snap.coverage[c.key]?.days ?? {};
    const k = comp?.[c.key];
    const limit = k && k.cut != null ? (k.from ?? addDays(today, 1)) : null;
    const miss = dayRange(from, end).filter((d) => cov[d] !== "full");
    const x = limit ? miss.filter((d) => d < limit) : [];
    const rest = limit ? miss.filter((d) => d >= limit) : miss;
    const o = rest.filter((d) => d < reach);
    const r = rest.filter((d) => d >= reach);
    if (r.length) recent.push({ channel: c.key, days: r });
    if (o.length) old.push({ channel: c.key, days: o });
    if (x.length) cut.push({ channel: c.key, days: x });
  }
  return { recent, old, cut, reach };
}

// ───────── kelengkapan data per channel ("lengkap sejak … s/d …", "sebelum … belum lengkap")

/**
 * Sampai mana inbox tiap channel terbaca: kontak dengan aktivitas terakhir (lastActive) paling lama.
 * Inbox diurutkan dari chat terbaru, jadi kontak yang chat pertama SETELAH titik ini pasti terbaca; sebelum
 * titik ini hanya kontak yang chat lagi sesudahnya. lastActive bergeser maju saat kontak itu chat lagi, jadi
 * titik lama (prev) dipertahankan selama kontaknya masih ada di data — hilang bila data extension diganti.
 */
export function inboxReach(leads: Pick<Lead, "key" | "channel" | "lastActive">[], prev?: Record<string, ReachMark> | null) {
  const out: Record<string, ReachMark> = {};
  const chOf = new Map<string, string>();
  for (const l of leads) {
    chOf.set(l.key, l.channel);
    if (!l.lastActive) continue;
    const o = out[l.channel];
    if (!o || l.lastActive < o.at) out[l.channel] = { at: l.lastActive, key: l.key };
  }
  for (const [c, p] of Object.entries(prev ?? {})) {
    if (!p || typeof p.at !== "number" || chOf.get(p.key) !== c) continue;
    if (!out[c] || p.at < out[c].at) out[c] = { at: p.at, key: p.key };
  }
  return out;
}

export type Completeness = {
  channel: ChannelKey;
  /** Hari pertama yang datanya lengkap (null = belum ada). */
  from: string | null;
  /** Lengkap sampai: sync terakhir channel ini. */
  until: number | null;
  /** Inbox terpotong: waktu chat paling lama yang terbaca. Sebelum `from` hanya kontak yang chat lagi sesudahnya. */
  cut: number | null;
  /** Kontak yang bertanggal sebelum `from` (0 = sebelum `from` tidak ada data sama sekali). */
  before: number;
  /** Hari sejak `from` sampai kemarin yang belum lengkap (celah sync). */
  holes: string[];
};

/** Perkiraan lead yang hilang di celah sebelum batas baca agar celah itu dianggap "terpotong", bukan memang sepi. */
const CUT_MIN_MISSING = 3;

/**
 * Kelengkapan data per channel. Extension menandai hari "lengkap" bila pemindaian sampai ujung daftar chat,
 * padahal daftar inbox bisa terpotong (mis. ManyChat hanya memuat ±500 chat terbaru). Maka klaim extension
 * dibatasi titik baca inbox: bila sebelum titik itu kosong padahal lead biasanya masuk cukup ramai (≥ 3 lead
 * diperkirakan hilang), hari sebelum titik itu dianggap belum lengkap.
 */
export function completeness(snap: Pick<Snapshot, "coverage" | "channels" | "leads" | "reach" | "tz">, today: string): Record<string, Completeness> {
  const reach = snap.reach ?? inboxReach(snap.leads);
  const yest = addDays(today, -1);
  const out: Record<string, Completeness> = {};
  for (const ch of snap.channels) {
    const c = ch.key;
    const cov = snap.coverage[c];
    const days = cov?.days ?? {};
    const mine = snap.leads.filter((l) => l.channel === c);
    let from: string | null = Object.keys(days).filter((d) => days[d] === "full").sort()[0] ?? null;
    let cut: number | null = null;
    const mark = reach[c];
    if (from && mark) {
      const md = dayKey(mark.at, snap.tz);
      if (md >= from && md <= today) {
        const p = parts(mark.at, snap.tz);
        const gap = dayRange(from, md).length - 1 + (p.h + p.mi / 60) / 24;
        const wkEnd = addDays(md, 6) < today ? addDays(md, 6) : today;
        const span = dayRange(md, wkEnd).length;
        const rate = mine.filter((l) => l.day >= md && l.day <= wkEnd).length / span;
        if (rate * gap >= CUT_MIN_MISSING) {
          cut = mark.at;
          from = addDays(md, 1) <= today ? addDays(md, 1) : null;
        }
      }
    }
    const holes = from && from <= yest ? dayRange(from, yest).filter((d) => days[d] !== "full") : [];
    const before = from ? mine.filter((l) => l.day < from!).length : mine.length;
    out[c] = { channel: c, from, until: cov?.until ?? null, cut, before, holes };
  }
  return out;
}

/** Coverage per hari setelah batas baca inbox: hari sebelum `from` di channel yang terpotong = sebagian. */
export function effectiveCoverage(snap: Pick<Snapshot, "coverage">, comp: Record<string, Completeness>): Snapshot["coverage"] {
  const out = { ...snap.coverage };
  for (const [c, k] of Object.entries(comp)) {
    if (k.cut == null || !out[c]) continue;
    const days = { ...out[c].days };
    for (const d of Object.keys(days)) if (!k.from || d < k.from) days[d] = "partial";
    out[c] = { ...out[c], days };
  }
  return out;
}
