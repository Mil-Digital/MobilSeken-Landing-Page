"use client";

// Dashboard Leads Chat — tampilan & aturan hitung sama dengan dashboard extension MS Leads Tracker.
// Data: snapshot terakhir yang dikirim extension (database) + edit dari website yang belum diterapkan extension.
// "Sync Sekarang" & status sync lewat extension di Chrome yang sama (bila terpasang).

import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  addDays,
  applyEdits,
  autoPlan,
  completeness,
  coverageGaps,
  coveredUntilAll,
  daily,
  dailyCSV,
  dayCoverage,
  dayKey,
  dayRange,
  effectiveCoverage,
  events,
  fmt,
  fmtAgo,
  fmtDateTime,
  fmtDay,
  fmtTime,
  hours,
  HOUR,
  ID_DOW_LONG,
  ID_MONTHS_LONG,
  kpis,
  lateSeen,
  leadsCSV,
  LOOKBACK_OPTS,
  PRESETS,
  presetRange,
  rangeText,
  topUnits,
  weekday,
  whenText,
  type ChannelInfo,
  type ChannelKey,
  type Completeness,
  type Daily,
  type Lead,
  type LeadEdit,
  type LeadEvent,
  type Snapshot,
} from "@/lib/leads/model";
import { editLead } from "./actions";
import { AnalysisView } from "./analysis";
import { DailyChart } from "./chart";
import { DatePicker, type PickerPreset } from "./date-picker";
import { EXT_MIN, extSend, extStatus, versionAtLeast, type ExtSettingsRes, type ExtStatus } from "./extension";
import { GuideView } from "./guide";
import { Icon } from "./icons";
import { SettingsTab } from "./settings-tab";

type Snap = Snapshot & { receivedAt: number };
type Ev = LeadEvent & { excluded?: boolean };
type Tab = "daily" | "analysis" | "board" | "list" | "calendar" | "sync" | "settings" | "guide";
/** pick = chat tertentu dari tab Analisa (mis. semua chat yang menanyakan satu mobil). */
type ListState = { q: string; ch: ChannelKey[]; acc: string; ex: boolean; page: number; day: string | null; pick: { label: string; keys: string[] } | null };

// side = nama di sidebar (desktop); label = nama di tab ringkas (layar kecil)
const TABS: { key: Tab; icon: string; label: string; side: string; group: "data" | "src"; sub?: string }[] = [
  { key: "daily", icon: "overview", label: "Harian", side: "Overview", group: "data" },
  { key: "analysis", icon: "chart", label: "Analisa", side: "Analisa Iklan", group: "data" },
  { key: "board", icon: "board", label: "Papan", side: "Papan", group: "data" },
  { key: "list", icon: "users", label: "Daftar", side: "Daftar Leads", group: "data" },
  { key: "calendar", icon: "calendar", label: "Kalender", side: "Kalender", group: "data" },
  { key: "sync", icon: "sync", label: "Channel & Sync", side: "Channel & Sync", group: "src", sub: "Status extension, kelengkapan data per hari, dan riwayat sync." },
  { key: "settings", icon: "sliders", label: "Pengaturan", side: "Pengaturan", group: "src", sub: "Pengaturan extension MS Leads Tracker di Chrome ini." },
  { key: "guide", icon: "help", label: "Panduan", side: "Panduan", group: "src", sub: "Cara kerja, definisi lead, auto-sync, dan pindah perangkat." },
];
const DATA_TABS = new Set<Tab>(["daily", "analysis", "board", "list", "calendar"]);
const SEG = PRESETS.filter((p) => p.key !== "lastmonth");
const SOURCE_ORDER = ["manychat", "meta", "olx"] as const;
const SOURCE_NOTE: Record<string, string> = {
  manychat: "WhatsApp (dan opsional IG/TikTok)",
  meta: "Messenger & Instagram DM",
  olx: "Chat pembeli di iklan",
};
const ST_LABEL: Record<string, string> = {
  queued: "antre",
  opening: "membuka…",
  scanning: "memindai…",
  done: "selesai",
  partial: "sebagian",
  login: "perlu login",
  error: "gagal",
  cancelled: "dibatalkan",
};
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const PER_PAGE = 50;

const NON_ALNUM = new RegExp("[^\\p{L}\\p{N}@._+\\- ]+", "gu");
function norm(s: string) {
  return s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(NON_ALNUM, " ").replace(/\s+/g, " ").trim();
}
const NON_NAME = new RegExp("[^\\p{L}\\p{N} ]", "gu");
function initials(name: string) {
  const w = String(name || "?").replace(NON_NAME, " ").trim().split(/\s+/);
  return ((w[0] || "?")[0] + (w[1] ? w[1][0] : "")).toUpperCase();
}
const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(" ");
/** "A", "A & B", "A, B & C" */
const joinNames = (a: string[]) => (a.length <= 1 ? a.join("") : `${a.slice(0, -1).join(", ")} & ${a[a.length - 1]}`);
function download(name: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 500);
}
function timeSrcLabel(l: Lead) {
  const s = l.timeSrc || "";
  if (l.manualDay) return "Diubah manual";
  if (s === "created:manychat-api") return "API ManyChat (subscribed)";
  if (s.startsWith("created:net")) return "Data sistem (waktu percakapan dibuat)";
  if (s.startsWith("created:props")) return "Data halaman (waktu percakapan dibuat)";
  if (s === "activity:exact") return "Waktu pesan dari data sistem";
  return "Waktu yang tampil di daftar chat";
}

export function LeadsApp({
  snapshot,
  edits,
  now: serverNow,
  demo,
  error,
  initial,
  pairToken,
}: {
  snapshot: Snap | null;
  edits: LeadEdit[];
  now: number;
  demo: boolean;
  error: string | null;
  initial: Record<string, string>;
  /** Kunci sambungan extension (dari server, halaman ini sudah terlindungi login admin). */
  pairToken: string | null;
}) {
  const router = useRouter();
  const tz = snapshot?.tz ?? "Asia/Jakarta";
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const today = dayKey(now, tz);

  // ───────── state tampilan (ikut URL)
  const [period, setPeriodState] = useState(() => {
    const t0 = dayKey(serverNow, tz);
    if (initial.from && initial.to && DAY_RE.test(initial.from) && DAY_RE.test(initial.to)) {
      const [a, b] = initial.from <= initial.to ? [initial.from, initial.to] : [initial.to, initial.from];
      return { preset: "custom", from: a, to: b > t0 ? t0 : b };
    }
    const p = initial.p && presetRange(initial.p, t0) ? initial.p : "7d";
    const r = presetRange(p, t0)!;
    return { preset: p, from: r[0], to: r[1] };
  });
  const [from, to] = period.preset !== "custom" ? presetRange(period.preset, today)! : [period.from, period.to];
  const [tab, setTab] = useState<Tab>(() => (TABS.some((t) => t.key === initial.tab) ? (initial.tab as Tab) : "daily"));
  const [list, setList] = useState<ListState>(() => ({
    q: initial.q ?? "",
    ch: (initial.ch ?? "").split(",").filter(Boolean) as ChannelKey[],
    acc: ["exact", "approx", "ad"].includes(initial.acc ?? "") ? initial.acc! : "all",
    ex: initial.ex === "1",
    page: 0,
    day: initial.day && DAY_RE.test(initial.day) ? initial.day : null,
    pick: null,
  }));
  const [calMonth, setCalMonth] = useState<string | null>(initial.m && /^\d{4}-\d{2}$/.test(initial.m) ? initial.m : null);
  const [drawer, setDrawer] = useState<string | null>(null);
  const [picker, setPicker] = useState<null | "period" | "lead">(null);
  const [menu, setMenu] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const dpBtn = useRef<HTMLButtonElement>(null);
  const leadDpBtn = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (!searchRef.current || !searchRef.current.offsetParent) return; // sidebar tersembunyi (layar kecil)
      e.preventDefault();
      searchRef.current.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const toast = useCallback((m: string) => {
    setToastMsg(m);
    setTimeout(() => setToastMsg((x) => (x === m ? null : x)), 2800);
  }, []);

  useEffect(() => {
    const q = new URLSearchParams();
    if (demo) q.set("demo", "1");
    if (period.preset === "custom") {
      q.set("from", from);
      q.set("to", to);
    } else if (period.preset !== "7d") q.set("p", period.preset);
    if (tab !== "daily") q.set("tab", tab);
    if (tab === "list") {
      if (list.q) q.set("q", list.q);
      if (list.ch.length) q.set("ch", list.ch.join(","));
      if (list.acc !== "all") q.set("acc", list.acc);
      if (list.ex) q.set("ex", "1");
      if (list.day) q.set("day", list.day);
    }
    if (tab === "calendar" && calMonth) q.set("m", calMonth);
    const s = q.toString();
    const url = location.pathname + (s ? `?${s}` : "");
    if (url !== location.pathname + location.search) history.replaceState(history.state, "", url);
  }, [demo, period.preset, from, to, tab, list, calMonth]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (picker) return; // pemilih tanggal menutup dirinya sendiri
      setMenu(false);
      setDrawer(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [picker]);
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(false);
    const t = setTimeout(() => document.addEventListener("click", close, { once: true }), 0);
    return () => {
      clearTimeout(t);
      document.removeEventListener("click", close);
    };
  }, [menu]);

  // ───────── data
  const [localEdits, setLocalEdits] = useState<LeadEdit[]>([]);
  const mergedEdits = useMemo(() => {
    const m = new Map(edits.map((e) => [e.key, e]));
    for (const e of localEdits) {
      const s = m.get(e.key);
      if (s && s.at >= e.at) continue; // server sudah punya edit ini (atau yang lebih baru)
      if (!s && snapshot && !demo && snapshot.receivedAt >= e.at) continue; // sudah diterapkan extension
      m.set(e.key, s ? { ...s, excluded: e.excluded ?? s.excluded, day: e.day ?? s.day, at: e.at } : e);
    }
    return [...m.values()];
  }, [edits, localEdits, snapshot, demo]);

  const channels: ChannelInfo[] = useMemo(() => snapshot?.channels ?? [], [snapshot]);
  const chMap = useMemo(() => Object.fromEntries(channels.map((c) => [c.key, c])) as Record<string, ChannelInfo>, [channels]);
  const chKeys = useMemo(() => channels.map((c) => c.key), [channels]);
  const label = useCallback((c: ChannelKey) => chMap[c]?.label ?? c, [chMap]);
  const leads = useMemo(
    () => (snapshot ? applyEdits(snapshot.leads, mergedEdits, tz).filter((l) => chMap[l.channel]) : []),
    [snapshot, mergedEdits, tz, chMap],
  );
  const leadByKey = useMemo(() => new Map(leads.map((l) => [l.key, l])), [leads]);
  const reengageDays = snapshot?.reengageDays ?? 0;
  const evs = useMemo(() => events(leads, reengageDays), [leads, reengageDays]);
  const k = useMemo(() => kpis(evs, chKeys, from, to), [evs, chKeys, from, to]);
  const cuAll = snapshot ? coveredUntilAll(snapshot) : null;
  // kelengkapan per channel: klaim "lengkap" extension dibatasi sampai mana inbox benar-benar terbaca
  const comp = useMemo<Record<string, Completeness>>(() => (snapshot ? completeness(snapshot, today) : {}), [snapshot, today]);
  const covSnap = useMemo(() => (snapshot ? { ...snapshot, coverage: effectiveCoverage(snapshot, comp) } : null), [snapshot, comp]);
  const [noteOpen, setNoteOpen] = useState<boolean | null>(null);

  // ───────── extension di browser ini
  const [ext, setExt] = useState<ExtStatus | null | undefined>(undefined);
  const lastWebAt = useRef<number | null>(null);
  const kickRef = useRef<() => void>(() => {});
  useEffect(() => {
    if (demo) {
      setExt(null);
      return;
    }
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      clearTimeout(timer);
      const s = await extStatus();
      if (!alive) return;
      setExt(s);
      const at = s?.ok && s.web?.ok ? s.web.at : null;
      if (at) {
        const prev = lastWebAt.current;
        // data baru dikirim extension → muat ulang data dari server
        if (prev == null ? at > (snapshot?.receivedAt ?? 0) + 60_000 : at > prev) router.refresh();
        lastWebAt.current = at;
      }
      timer = setTimeout(tick, s?.running ? 2000 : 30_000);
    };
    kickRef.current = () => void tick();
    tick();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo]);
  const extOk = !!ext && ext.ok !== false;
  const syncing = extOk && ext!.running;
  const extModern = extOk && versionAtLeast(ext!.version, EXT_MIN);

  // ───────── perangkat utama: hanya satu Chrome yang boleh mengirim data (kiriman mengganti seluruh data)
  const primaryDev = snapshot?.device ?? null;
  const thisDev = extOk ? (ext!.device ?? null) : null;
  const notPrimary = !demo && extOk && (thisDev && primaryDev ? thisDev.id !== primaryDev.id : ext!.web?.code === "other-device");
  const oldExtBlocked = !demo && extOk && !!primaryDev && !thisDev;
  async function adoptHere() {
    if (!snapshot || !extOk || !thisDev) return;
    const ok = window.confirm(
      `Jadikan Chrome ini (${thisDev.name}) perangkat utama?\n\n` +
        `• Semua data leads dari website disalin ke Chrome ini (tidak ada yang hilang).\n` +
        `• Setelah itu hanya Chrome ini yang mengirim data; ${primaryDev ? `"${primaryDev.name}"` : "perangkat lama"} berhenti mengirim dan sync otomatisnya dijeda.\n` +
        `• Pastikan Chrome ini sudah login ManyChat, Meta Business Suite & OLX.`,
    );
    if (!ok) return;
    setBusy("adopt");
    const snap = {
      tz: snapshot.tz,
      reengageDays: snapshot.reengageDays,
      excludeNames: snapshot.excludeNames,
      detectAds: snapshot.detectAds,
      autoSync: snapshot.autoSync,
      channels: snapshot.channels.map((c) => ({ key: c.key })),
      sources: snapshot.sources,
      coverage: snapshot.coverage,
      leads: snapshot.leads,
    };
    const r = await extSend<{ ok: boolean; error?: string; stored?: number; adopted?: { added: number; merged: number; days: number } }>({ type: "adopt", snapshot: snap }, 120_000);
    setBusy(null);
    if (!r) toast("Extension tidak merespons");
    else if (!r.ok) toast(`Gagal pindah perangkat: ${r.error || "tidak diketahui"}`);
    else {
      toast(`Chrome ini sekarang perangkat utama · ${fmt(r.stored ?? 0)} kontak tersimpan`);
      router.refresh();
    }
    kickRef.current();
  }

  // ───────── sambung otomatis: halaman ini memberi extension kunci sambungan (tanpa password)
  const pairTried = useRef(false);
  async function pair(auto: boolean) {
    if (demo) return toast("Mode contoh — tidak tersambung ke extension");
    if (!pairToken) return toast("ADMIN_PASSWORD belum diisi di server, sambungan tidak bisa dibuat");
    if (!extModern) return toast(`Perbarui extension ke versi ${EXT_MIN} dulu (reload di chrome://extensions)`);
    setBusy("pair");
    const r = await extSend<{ ok: boolean; error?: string; stored?: number; notPrimary?: boolean }>({ type: "pair", token: pairToken }, 90_000);
    setBusy(null);
    if (!r) toast("Extension tidak merespons");
    else if (!r.ok) toast(`Sambungan gagal: ${r.error || "tidak diketahui"}`);
    else if (r.notPrimary) toast("Extension tersambung. Chrome ini belum perangkat utama — lihat tombol di atas");
    else {
      toast(auto ? `Extension tersambung otomatis · ${fmt(r.stored ?? 0)} kontak terkirim` : `Tersambung ulang · ${fmt(r.stored ?? 0)} kontak terkirim`);
      router.refresh();
    }
    kickRef.current();
  }
  useEffect(() => {
    if (demo || !pairToken || !extModern || pairTried.current) return;
    if (location.protocol !== "https:") return; // di laptop (localhost) sambung manual dari Pengaturan
    const e = ext!;
    if (e.webReady && e.webOrigin === location.origin && e.keyTail === pairToken.slice(-6)) return;
    pairTried.current = true;
    void pair(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ext, demo, pairToken, extModern]);

  const [diag, setDiag] = useState<Record<string, unknown>>({});
  async function testRead(src: string) {
    if (!extModern) return toast(`Tes baca butuh extension versi ${EXT_MIN}`);
    setBusy(`diag:${src}`);
    const r = await extSend<Record<string, unknown>>({ type: "diagnoseSource", source: src }, 120_000);
    setBusy(null);
    setDiag((d) => ({ ...d, [src]: r ?? { ok: false, error: "Extension tidak merespons" } }));
  }

  async function startSync(sources?: string[], okMsg?: string) {
    if (demo) return toast("Mode contoh — sync tidak tersedia");
    if (!extOk) return toast(ext && ext.error ? ext.error : "Extension tidak terdeteksi. Buka halaman ini di Chrome yang terpasang MS Leads Tracker.");
    if (syncing) return;
    setBusy("sync");
    const r = await extSend<{ ok: boolean; error?: string }>({ type: "syncNow", sources }, 5000);
    setBusy(null);
    if (!r) toast("Extension tidak merespons");
    else if (r.ok === false) toast(r.error || "Sync gagal dimulai");
    else toast(okMsg ?? "Sync dimulai — jendela inbox akan terbuka di Chrome");
    kickRef.current();
  }
  /** Ambil data lama: naikkan "Jangkauan mundur" extension sampai tanggal itu, lalu sync penuh. */
  async function backfill(fromDay: string) {
    if (demo) return toast("Mode contoh — sync tidak tersedia");
    if (!extModern) return toast(extOk ? `Perbarui extension ke versi ${EXT_MIN} dulu` : "Buka halaman ini di Chrome perangkat utama (yang terpasang extension)");
    if (notPrimary) return toast("Chrome ini bukan perangkat utama — ambil data dari Chrome perangkat utama");
    const need = dayRange(fromDay, today).length;
    if (need > 90) return toast("Maksimal 90 hari ke belakang");
    setBusy("backfill");
    const r = await extSend<ExtSettingsRes>({ type: "getSettings" }, 6000);
    if (!r?.ok) {
      setBusy(null);
      return toast("Pengaturan extension tidak terbaca");
    }
    const st = r.settings;
    if (st.lookbackDays < need) {
      st.lookbackDays = LOOKBACK_OPTS.find((v) => v >= need) ?? 90;
      const w = await extSend<{ ok: boolean; error?: string }>({ type: "saveSettings", settings: st }, 10_000);
      if (!w?.ok) {
        setBusy(null);
        return toast(`Gagal mengubah jangkauan: ${w?.error ?? "extension tidak merespons"}`);
      }
    }
    setBusy(null);
    await startSync(undefined, `Mengambil data sejak ${fmtDay(fromDay)} (jangkauan ${st.lookbackDays} hari) — bisa 10–20 menit, jangan tutup jendela inbox`);
  }
  async function cancelSync() {
    await extSend({ type: "cancelSync" });
    toast("Sync dibatalkan");
    kickRef.current();
  }
  async function pushNow() {
    if (!extOk) return toast("Extension tidak terdeteksi di browser ini");
    setBusy("push");
    const r = await extSend<{ ok: boolean; error?: string; stored?: number; applied?: number }>({ type: "pushWeb" }, 60_000);
    setBusy(null);
    if (!r) toast("Extension tidak merespons");
    else if (r.ok === false) toast(r.error || "Gagal mengirim data");
    else {
      toast(`Data terkirim: ${fmt(r.stored ?? 0)} lead`);
      router.refresh();
    }
    kickRef.current();
  }
  function openExtSettings() {
    setTab("settings");
  }

  // ───────── koreksi lead
  async function doEdit(l: Lead, patch: { excluded?: boolean; day?: string }, msg: string) {
    const local: LeadEdit = { key: l.key, excluded: patch.excluded ?? null, day: patch.day ?? null, at: Date.now() };
    setLocalEdits((x) => [...x.filter((e) => e.key !== l.key), local]);
    if (demo) return toast(`${msg} (mode contoh, tidak disimpan)`);
    setBusy("edit");
    const r = await editLead(l.key, patch);
    setBusy(null);
    if (!r.ok) {
      setLocalEdits((x) => x.filter((e) => e !== local));
      return toast(r.error || "Gagal menyimpan");
    }
    setLocalEdits((x) => x.map((e) => (e === local ? { ...e, at: r.at ?? e.at } : e)));
    toast(extOk ? `${msg} — diteruskan ke extension` : `${msg} — diterapkan extension saat sync berikutnya`);
    if (extOk) await extSend({ type: "pushWeb" }, 60_000);
    router.refresh();
  }

  // ───────── navigasi
  function applyPeriod(key: string, a: string, b: string) {
    const r = presetRange(key, today);
    setPeriodState(r ? { preset: key, from: r[0], to: r[1] } : { preset: "custom", from: a <= b ? a : b, to: a <= b ? b : a });
    setCalMonth(null);
    setList((s) => ({ ...s, day: null, page: 0 }));
  }
  function openList(f: { day?: string | null; ch?: string; q?: string }) {
    setList((s) => ({
      ...s,
      page: 0,
      day: f.day ?? null,
      ch: f.ch ? (f.ch === "all" ? [] : [f.ch as ChannelKey]) : s.ch,
      q: f.q ?? s.q,
      pick: null,
    }));
    setTab("list");
  }
  function openKeys(label: string, keys: string[]) {
    setList((s) => ({ ...s, page: 0, day: null, ch: [], q: "", acc: "all", ex: false, pick: { label, keys } }));
    setTab("list");
  }
  const pickerPresets: PickerPreset[] = useMemo(
    () => PRESETS.map((p) => ({ key: p.key, label: p.label, from: presetRange(p.key, today)![0], to: presetRange(p.key, today)![1] })),
    [today],
  );
  const pickerCounts = useCallback(
    (a: string, b: string) => Object.fromEntries(daily(evs, chKeys, a, b).days.map((r) => [r.day, r.total])),
    [evs, chKeys],
  );
  const pickerTotal = useCallback((a: string, b: string) => daily(evs, chKeys, a, b).total, [evs, chKeys]);

  // ───────── komponen kecil
  const chDot = (c: ChannelKey) => <i style={{ background: chMap[c]?.color }} />;
  const chChip = (c: ChannelKey) => (
    <span className="chip" style={{ background: chMap[c]?.soft, color: "var(--ink)" }}>
      <span className="sw" style={{ background: chMap[c]?.color }} />
      {label(c)}
    </span>
  );
  const avatar = (l: Lead) => (
    <span className="ava" style={{ background: chMap[l.channel]?.soft ?? "#eee", color: "var(--ink)" }}>
      {initials(l.name)}
    </span>
  );
  const accChip = (l: Lead) => {
    const a = l.accuracy;
    const cls = a.level === "exact" ? "ok" : a.level === "approx" ? "warn" : a.level === "manual" ? "info" : "";
    return (
      <span className={cx("chip", cls)} title={`Sumber waktu: ${l.timeSrc || "-"}`}>
        {a.label}
      </span>
    );
  };
  const covOf = (day: string) => {
    if (!covSnap) return { s: "none" as const, miss: [] as ChannelKey[] };
    return dayCoverage(covSnap, day, today);
  };
  const covChip = (day: string) => {
    const c = covOf(day);
    if (c.s === "full" && day === today && cuAll)
      return (
        <span className="chip ok" title="Semua chat hari ini sudah tercatat sampai sync terakhir">
          <Icon name="check" size={12} />
          s/d {fmtTime(cuAll, tz)}
        </span>
      );
    if (c.s === "full")
      return (
        <span className="chip ok">
          <Icon name="check" size={12} />
          Lengkap
        </span>
      );
    if (c.s === "future") return null;
    const names = c.miss.map(label).join(", ");
    if (c.s === "none")
      return (
        <span className="chip" title={`Belum dipindai: ${names}`}>
          Belum di-sync
        </span>
      );
    return (
      <span className="chip warn" title={`Belum lengkap: ${names}`}>
        <Icon name="alert" size={12} />
        Sebagian
      </span>
    );
  };
  const coverageNote = (day: string) => {
    const c = covOf(day);
    return c.s === "full" ? "Data lengkap" : c.s === "partial" ? "Data belum lengkap" : c.s === "future" ? "" : "Belum di-sync";
  };

  // ───────── kosong / error
  if (!snapshot) {
    return (
      <div className="lt-panel">
        <Hello title="Leads Chat" sub="Chat asli yang masuk per channel per hari — dicatat extension MS Leads Tracker dari inbox." />
        {error && (
          <div className="banner warn">
            <span className="bi">
              <Icon name="alert" size={16} />
            </span>
            <div className="bt">
              <b>Database belum bisa dibaca:</b> {error}
            </div>
          </div>
        )}
        <div className="welcome-web card" style={{ marginTop: 18 }}>
          <div className="card-h">
            <div>
              <h3>Belum ada data dari extension</h3>
              <p>Hubungkan extension MS Leads Tracker sekali saja; setelah itu data terkirim otomatis setiap sync.</p>
            </div>
            <Icon name="plug" size={18} />
          </div>
          <div className="card-b">
            <ol className="steps">
              <li>
                Pastikan extension MS Leads Tracker versi <b>{EXT_MIN}</b> terpasang di Chrome ini (<code>chrome://extensions</code> → reload).
              </li>
              <li>
                Buka halaman ini di Chrome tersebut — extension <b>tersambung otomatis</b> dan langsung mengirim data. Tidak perlu password.
              </li>
              <li>Setelah itu data terkirim sendiri setiap sync; halaman ini bisa dibuka dari HP / laptop mana saja.</li>
            </ol>
            <div className="row2" style={{ marginTop: 14 }}>
              <button className="btn dark sm" onClick={() => pair(false)} disabled={!extModern || busy === "pair"}>
                <Icon name="plug" size={14} />
                {busy === "pair" ? "Menyambungkan…" : "Sambungkan extension"}
              </button>
              <span className="muted">
                {ext === undefined
                  ? "Mencari extension…"
                  : extModern
                    ? `Extension v${ext!.version} terdeteksi`
                    : extOk
                      ? `Extension v${ext!.version} terdeteksi — perlu reload ke versi ${EXT_MIN}`
                      : "Extension tidak terdeteksi di browser ini"}
              </span>
            </div>
          </div>
        </div>
        {toastMsg && <div className="toast">{toastMsg}</div>}
      </div>
    );
  }

  // ───────── banner
  const issues = (() => {
    const out: string[] = [];
    const last = snapshot.syncLog[0];
    for (const src of SOURCE_ORDER) {
      const cfg = snapshot.sources[src];
      if (!cfg?.enabled || !channels.some((c) => c.source === src)) continue;
      const st = last?.sources?.[src];
      if (st?.status === "login") out.push(`Perlu login ${cfg.label}`);
      else if (st?.status === "error") out.push(`${cfg.label}: ${st.error || "gagal"}`);
    }
    return out;
  })();
  // celah data: dalam jangkauan sync (diisi otomatis) vs lebih lama dari jangkauan (perlu diambil)
  const lookback = snapshot.lookbackDays ?? 14;
  const cg = coverageGaps({ ...covSnap!, channels }, from, to, today, lookback, comp);
  const gaps = cg.recent.map((g) => `${label(g.channel)} (${g.days.length === 1 ? fmtDay(g.days[0]) : `${g.days.length} hari`})`);
  const oldFrom = cg.old.length ? cg.old.map((g) => g.days[0]).sort()[0] : null;
  const oldTo = cg.old.length ? cg.old.map((g) => g.days[g.days.length - 1]).sort().slice(-1)[0] : null;
  const oldNeed = oldFrom ? dayRange(oldFrom, today).length : 0;
  const stale = now - snapshot.receivedAt > 3 * HOUR;

  function banner() {
    if (notPrimary)
      return (
        <div className="banner warn">
          <span className="bi">
            <Icon name="plug" size={16} />
          </span>
          <div className="bt">
            <b>Chrome ini bukan perangkat utama.</b> Data leads dikirim dari{" "}
            <b>{primaryDev?.name ?? ext?.web?.primary?.name ?? "perangkat lain"}</b>
            {primaryDev ? ` (terakhir ${fmtAgo(snapshot!.receivedAt, now)})` : ""}, jadi Chrome ini tidak mengirim data agar tidak saling menimpa. Pindah ke Chrome ini
            bila perangkat lama tidak dipakai lagi.
          </div>
          <button className="btn sm dark" onClick={adoptHere} disabled={busy === "adopt" || !thisDev}>
            {busy === "adopt" ? "Memindahkan…" : "Jadikan perangkat utama"}
          </button>
        </div>
      );
    if (oldExtBlocked)
      return (
        <div className="banner warn">
          <span className="bi">
            <Icon name="alert" size={16} />
          </span>
          <div className="bt">
            <b>Extension di Chrome ini versi lama (v{ext!.version}).</b> Data leads dikirim dari <b>{primaryDev!.name}</b>; kiriman dari Chrome ini ditolak. Reload extension di{" "}
            <code>chrome://extensions</code> ke versi terbaru, atau hapus dari Chrome ini bila tidak dipakai.
          </div>
        </div>
      );
    if (syncing && ext?.sync) {
      return (
        <div className="banner">
          <span className="bi">
            <Icon name="sync" size={16} className="spin" />
          </span>
          <div className="bt">
            <b>Sync berjalan.</b> Jendela inbox dibuka otomatis di Chrome, jangan ditutup.{" "}
            {Object.entries(ext.sync.sources || {}).map(([src, st]) => {
              const tone = st.status === "done" ? "ok" : st.status === "scanning" || st.status === "opening" ? "busy" : st.status === "login" || st.status === "error" ? "bad" : st.status === "partial" ? "warn" : "";
              return (
                <span className="p" key={src}>
                  <span className={cx("dot", tone)} />
                  {snapshot!.sources[src]?.label ?? src} <span className="muted">{ST_LABEL[st.status] ?? st.status}</span>{" "}
                </span>
              );
            })}
          </div>
          <button className="btn sm" onClick={cancelSync}>
            Batalkan
          </button>
        </div>
      );
    }
    if (issues.length)
      return (
        <div className="banner warn">
          <span className="bi">
            <Icon name="alert" size={16} />
          </span>
          <div className="bt">
            <b>Perlu tindakan:</b> {issues.join(" · ")}
          </div>
          <button className="btn sm" onClick={() => setTab("sync")}>
            Lihat
          </button>
        </div>
      );
    if (oldFrom && oldTo)
      return (
        <div className="banner warn">
          <span className="bi">
            <Icon name="calendar" size={16} />
          </span>
          <div className="bt">
            <b>Data {oldFrom === oldTo ? fmtDay(oldFrom) : `${fmtDay(oldFrom)} – ${fmtDay(oldTo)}`} belum diambil</b> untuk{" "}
            {cg.old.map((g) => label(g.channel)).join(", ")}. Sync hanya membaca mundur {lookback} hari
            {oldNeed > 90 ? "; data lebih dari 90 hari ke belakang tidak bisa diambil lagi." : ", jadi hari yang lebih lama tidak pernah dibaca."}
          </div>
          {oldNeed <= 90 && (
            <button className="btn sm dark" onClick={() => backfill(oldFrom)} disabled={busy === "backfill" || syncing} title="Naikkan jangkauan mundur lalu sync penuh">
              {busy === "backfill" ? "Menyiapkan…" : `Ambil data sejak ${fmtDay(oldFrom)}`}
            </button>
          )}
        </div>
      );
    if (gaps.length)
      return (
        <div className="banner warn">
          <span className="bi">
            <Icon name="alert" size={16} />
          </span>
          <div className="bt">
            <b>Data belum lengkap:</b> {gaps.join(", ")}. Sync akan mengisi celah ini otomatis.
          </div>
          {extOk && (
            <button className="btn sm dark" onClick={() => startSync()}>
              Lengkapi sekarang
            </button>
          )}
        </div>
      );
    const a = snapshot!.autoSync;
    const ls = snapshot!.lastSync;
    return (
      <div className={cx("banner", stale && "warn")}>
        <span className="bi">
          <Icon name={stale ? "alert" : "sparkle"} size={16} />
        </span>
        <div className="bt">
          <b>{a.enabled ? "Auto-sync aktif." : "Auto-sync mati."}</b> {ls ? `Terakhir sync ${fmtDateTime(ls, tz)} (${fmtAgo(ls, now)}). ` : "Belum pernah sync. "}
          Data diterima website {fmtAgo(snapshot!.receivedAt, now)}
          {stale ? " — pastikan Chrome dengan extension menyala." : "."}
        </div>
        <button className="btn sm" onClick={() => setTab("sync")}>
          Lihat status
        </button>
      </div>
    );
  }

  // ───────── catatan kelengkapan data: lengkap sejak … s/d …, sebelum itu kenapa belum lengkap
  const pEnd = to < today ? to : addDays(today, -1);
  const pDays = from <= pEnd ? dayRange(from, pEnd) : [];
  const notes = channels.map((c) => {
    const k = comp[c.key] ?? { channel: c.key, from: null, until: null, cut: null, before: 0, holes: [] };
    const days = covSnap!.coverage[c.key]?.days ?? {};
    const bad = pDays.filter((d) => days[d] !== "full");
    const pe = evs.filter((e) => !e.re && e.lead.channel === c.key && e.day >= from && e.day <= to);
    const late = pe.filter((e) => !e.lead.manualDay && lateSeen(e.lead)).length;
    return { c, k, bad, n: pe.length, late };
  });
  const badCh = notes.filter((x) => x.bad.length);
  /** Channel yang sebagian besar lead periode ini bertanggal chat terakhir (perkiraan), bukan chat pertama. */
  const lateCh = notes.filter((x) => x.late > 0 && x.late >= x.n / 2);
  const lateNames = joinNames(lateCh.map((x) => x.c.label));
  const lateText = lateCh.length ? `Tanggal ${lateNames} di periode ini sebagian besar perkiraan: memakai chat terakhir, bukan chat pertama.` : "";
  /** Hari yang tidak lengkap karena sebelum batas lengkap (bukan celah sync). */
  const isEarly = (k: Completeness, d: string) => !k.from || d < k.from;
  function rangeLine(k: Completeness) {
    if (!k.from) return "belum ada hari yang lengkap";
    return `${fmtDay(k.from, "medium")} – ${k.until ? fmtDateTime(k.until, tz) : "sekarang"}`;
  }
  function beforeLine(c: ChannelInfo, k: Completeness) {
    const f = k.from ? `Sebelum ${fmtDay(k.from, "medium")}` : "Semua hari";
    if (k.cut != null) {
      const at = fmtDateTime(k.cut, tz);
      const why =
        c.source === "manychat"
          ? `inbox ManyChat hanya terbaca sampai chat ${at}`
          : c.source === "olx"
            ? `chat paling lama yang masih ada di inbox OLX ${at}`
            : `chat paling lama yang terbaca ${at}`;
      return k.before > 0
        ? `${f}: belum lengkap — ${why}. Yang tercatat sebelum tanggal itu (${fmt(k.before)} lead) hanya kontak yang masih chat sesudahnya.`
        : `${f}: tidak ada data — ${why}; chat sebelum itu tidak bisa diambil.`;
    }
    if (!k.from) return "Belum di-sync.";
    const far = k.from <= addDays(today, -89);
    return `${f}: belum diambil${far ? " (lebih dari 90 hari lalu, di luar jangkauan sync)" : ""}.`;
  }
  function holeLine(k: Completeness) {
    const h = k.holes;
    if (!h.length) return null;
    const what = h.length === 1 ? fmtDay(h[0], "medium") : `${h.length} hari (${fmtDay(h[0])} – ${fmtDay(h[h.length - 1])})`;
    return `Celah: ${what} belum lengkap — sync berikutnya mengisinya bila masih dalam jangkauan ${lookback} hari.`;
  }
  /** Catatan ringkas untuk laporan (Salin ringkasan / CSV): hanya channel yang belum lengkap di periode ini. */
  const badParts = badCh.map(({ c, k, bad }) =>
    bad.some((d) => isEarly(k, d))
      ? `${c.label} baru lengkap mulai ${k.from ? fmtDay(k.from, "medium") : "-"}${k.cut != null ? ` (sebelum itu ${k.before > 0 ? "hanya kontak yang masih chat sesudahnya" : "tidak ada data di inbox"})` : " (sebelum itu belum diambil)"}`
      : `${c.label}: ${bad.length} hari belum lengkap (celah sync)`,
  );
  const noteLines = [
    badParts.length ? `Catatan data: ${badParts.join("; ")} — angka chat di hari itu lebih kecil dari aslinya.` : "Catatan data: semua channel lengkap untuk periode ini.",
    ...(lateCh.length ? [`Catatan tanggal: lead ${lateNames} di periode ini sebagian besar memakai tanggal chat terakhir (perkiraan), bukan chat pertama.`] : []),
  ];
  const dayNote = (day: string) => {
    if (day > today) return "";
    const miss = notes.filter((x) => (covSnap!.coverage[x.c.key]?.days[day] ?? "none") !== "full").map((x) => x.c.label);
    if (day === today) return miss.length ? `Belum lengkap: ${miss.join(", ")}` : cuAll ? `Lengkap s/d sync ${fmtTime(cuAll, tz)}` : "";
    return miss.length ? `Belum lengkap: ${miss.join(", ")}` : "Lengkap";
  };
  function noteRows(period: boolean) {
    return (
      <ul className="dn-rows">
        {notes.map(({ c, k, bad, n, late }) => {
          const hole = holeLine(k);
          return (
            <li key={c.key} className={cx(period && bad.length > 0 && "bad")}>
              <div className="dn-ch">
                <span>
                  <i className="dot" style={{ background: c.color }} />
                  {c.label}
                </span>
                {period && (
                  <span className={cx("chip", bad.length ? "warn" : late > 0 && late >= n / 2 ? "info" : "ok")}>
                    <Icon name={bad.length ? "alert" : "check"} size={12} />
                    {bad.length
                      ? bad.length === pDays.length
                        ? "Belum lengkap"
                        : `${bad.length} dari ${pDays.length} hari belum lengkap`
                      : late > 0 && late >= n / 2
                        ? "Lengkap · tanggal perkiraan"
                        : "Lengkap"}
                  </span>
                )}
              </div>
              <div className="dn-t">
                <p>
                  <b>Lengkap:</b> {rangeLine(k)}
                </p>
                <p className={cx(k.cut != null && "w")}>{beforeLine(c, k)}</p>
                {hole && <p className="w">{hole}</p>}
                {period && late > 0 && (
                  <p className="i">
                    {fmt(late)} dari {fmt(n)} lead di periode ini memakai tanggal <b>chat terakhir</b>, bukan chat pertama, karena baru terbaca belakangan (ambil data lama). Chat pertamanya
                    bisa lebih awal.
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    );
  }
  function dataNote() {
    if (!channels.length) return null;
    const open = noteOpen ?? badCh.length > 0;
    return (
      <section className={cx("dn", badCh.length > 0 && "warn")} aria-label="Kelengkapan data">
        <div className="dn-h">
          <span className="dn-ic">
            <Icon name={badCh.length ? "alert" : "check"} size={14} />
          </span>
          <p>
            {badCh.length ? (
              <>
                <b>Belum lengkap:</b>{" "}
                {badCh
                  .map(({ c, k, bad }) =>
                    !k.from ? `${c.label} (belum ada hari lengkap)` : bad.some((d) => isEarly(k, d)) ? `${c.label} sebelum ${fmtDay(k.from)}` : `${c.label} ${bad.length} hari (celah sync)`,
                  )
                  .join(" · ")}
                . Angka channel itu di hari tersebut lebih kecil dari aslinya.
              </>
            ) : (
              <>
                <b>Data periode ini lengkap</b> untuk semua channel{cuAll ? `, s/d sync ${fmtDateTime(cuAll, tz)}` : ""}.
              </>
            )}
          </p>
          <button type="button" className="btn ghost sm" onClick={() => setNoteOpen(!open)} aria-expanded={open}>
            {open ? "Tutup" : "Rincian"}
            <Icon name="chevD" size={13} className={open ? "flip" : undefined} />
          </button>
        </div>
        {lateText && (
          <p className="dn-late">
            <Icon name="info" size={13} />
            {lateText}
          </p>
        )}
        {open ? (
          noteRows(true)
        ) : (
          <p className="dn-sum">
            Lengkap mulai:{" "}
            {notes.map((x, i) => (
              <span key={x.c.key}>
                {i > 0 && " · "}
                {x.c.label} <b>{x.k.from ? fmtDay(x.k.from) : "–"}</b>
              </span>
            ))}
          </p>
        )}
      </section>
    );
  }

  // ───────── KPI
  function spark(values: number[], color: string) {
    const w = 84;
    const h = 28;
    const n = values.length;
    const max = Math.max(1, ...values);
    const pts = values.map((v, i) => [(i / Math.max(1, n - 1)) * (w - 6) + 3, h - 4 - (v / max) * (h - 8)]);
    const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");
    const last = pts[pts.length - 1];
    return (
      <svg className="spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        <path d={d} fill="none" stroke="#cfccc4" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={last[0]} cy={last[1]} r={3.5} fill={color} stroke="#fff" strokeWidth={2} />
      </svg>
    );
  }
  function kpiCard(o: { icon: string; label: string; value: number; prev: number; spark: number[]; color: string; ch: string; warn?: string | null }) {
    let delta: React.ReactNode;
    if (o.prev === 0 && o.value === 0) delta = <span>Belum ada lead</span>;
    else if (o.prev === 0)
      delta = (
        <>
          <span className="up">+{fmt(o.value)}</span> vs {k.days} hari sebelumnya
        </>
      );
    else {
      const pct = Math.round(((o.value - o.prev) / o.prev) * 100);
      delta = (
        <>
          <span className={pct >= 0 ? "up" : "down"}>
            {pct >= 0 ? "▲ " : "▼ "}
            {Math.abs(pct)}%
          </span>{" "}
          vs {k.days} hari sebelumnya ({fmt(o.prev)})
        </>
      );
    }
    return (
      <div className="kpi" key={o.ch}>
        <div className="kpi-h">
          <span className="kpi-ic" style={{ background: o.ch === "all" ? "var(--ink)" : o.color }}>
            <Icon name={o.icon} size={18} />
          </span>
          <button className="kpi-more" onClick={() => openList({ ch: o.ch })}>
            Lihat detail <Icon name="chevR" size={13} />
          </button>
        </div>
        <div className="kpi-v">
          <b>{fmt(o.value)}</b>
          {spark(o.spark, o.color)}
        </div>
        <div className="kpi-l">
          <span>{o.label}</span>
          {o.warn && (
            <span className="kpi-warn" title={o.warn}>
              <Icon name="alert" size={11} />
              belum lengkap
            </span>
          )}
        </div>
        <div className="kpi-d">{delta}</div>
      </div>
    );
  }

  // ───────── tab: harian
  function viewDaily(d: Daily) {
    const maxTot = Math.max(1, ...d.days.map((r) => r.total));
    const units = topUnits(evs, from, to, 6);
    const hrs = hours(evs, from, to, tz);
    const hmx = Math.max(1, ...hrs.buckets);
    const peak = hrs.n ? hrs.buckets.indexOf(Math.max(...hrs.buckets)) : -1;
    const metaCh = channels.filter((c) => c.source === "meta").map((c) => c.key);
    const metaEvs = evs.filter((e) => !e.re && e.day >= from && e.day <= to && metaCh.includes(e.lead.channel));
    const ad = metaEvs.filter((e) => e.lead.adReply).length;
    const org = metaEvs.length - ad;
    const pct = metaEvs.length ? Math.round((ad / metaEvs.length) * 100) : 0;
    const p2 = (n: number) => String(n).padStart(2, "0");
    return (
      <div className="stackv">
        <div className="card">
          <div className="card-h">
            <div>
              <h3>Leads per hari</h3>
              <p>Ditumpuk per channel · arahkan kursor ke batang untuk rincian, klik untuk daftar</p>
            </div>
            <div className="legend">
              {d.channels.map((c) => (
                <span key={c}>
                  {chDot(c)}
                  {label(c)} <b className="num">{fmt(d.totals[c])}</b>
                </span>
              ))}
            </div>
          </div>
          <div className="card-b">
            <DailyChart d={d} channels={chMap} coverageNote={coverageNote} onPick={(day) => openList({ day, ch: "all" })} />
          </div>
        </div>
        <div className="card">
          <div className="card-h">
            <div>
              <h3>Rekap harian</h3>
              <p>Klik angka untuk melihat daftar lead-nya</p>
            </div>
            <button className="btn sm" onClick={() => download(`leads-harian_${from}_${to}.csv`, dailyCSV(d, label))}>
              <Icon name="download" size={14} />
              CSV
            </button>
          </div>
          <div className="card-b" style={{ paddingTop: 8 }}>
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Tanggal</th>
                    {d.channels.map((c) => (
                      <th className="r" key={c}>
                        <span className="th-ch">
                          {chDot(c)}
                          {label(c)}
                        </span>
                      </th>
                    ))}
                    <th className="r">Total</th>
                    <th>Kelengkapan data</th>
                  </tr>
                </thead>
                <tbody>
                  {d.days
                    .slice()
                    .reverse()
                    .map((r) => (
                      <tr key={r.day} className={r.day === today ? "today" : ""}>
                        <td className="day-c">
                          <b>{fmtDay(r.day, "medium")}</b>
                          <small>
                            {ID_DOW_LONG[weekday(r.day)]}
                            {r.day === today ? " · hari ini" : ""}
                          </small>
                        </td>
                        {d.channels.map((c) => (
                          <td className="r" key={c}>
                            {r.counts[c] ? (
                              <span className="cell" role="button" tabIndex={0} onClick={() => openList({ day: r.day, ch: c })} onKeyDown={(e) => e.key === "Enter" && openList({ day: r.day, ch: c })}>
                                {fmt(r.counts[c])}
                              </span>
                            ) : (
                              <span className="zero">0</span>
                            )}
                          </td>
                        ))}
                        <td className="r">
                          <span className="tot-bar" style={{ width: Math.round((r.total / maxTot) * 44) }} />
                          <b className="cell" role="button" tabIndex={0} onClick={() => openList({ day: r.day, ch: "all" })} onKeyDown={(e) => e.key === "Enter" && openList({ day: r.day, ch: "all" })}>
                            {fmt(r.total)}
                          </b>
                          {r.approx > 0 && (
                            <span className="approx" title={`${r.approx} lead tanggalnya perkiraan`}>
                              ≈{r.approx}
                            </span>
                          )}
                        </td>
                        <td>{covChip(r.day)}</td>
                      </tr>
                    ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td>Total {d.days.length} hari</td>
                    {d.channels.map((c) => (
                      <td className="r" key={c}>
                        {fmt(d.totals[c])}
                      </td>
                    ))}
                    <td className="r">{fmt(d.total)}</td>
                    <td className="muted" style={{ fontWeight: 600 }}>
                      Rata-rata {(d.total / Math.max(1, d.days.length)).toFixed(1).replace(".", ",")}/hari
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
        <div className="grid2">
          <div className="card">
            <div className="card-h">
              <div>
                <h3>Unit paling ditanyakan</h3>
                <p>Dari judul iklan OLX & isi pesan terakhir</p>
              </div>
              <Icon name="car" size={18} />
            </div>
            <div className="card-b">
              {!units.length ? (
                <div className="muted">Belum ada unit yang terdeteksi di periode ini.</div>
              ) : (
                units.map((u) => (
                  <div className="hbar" key={u.label}>
                    <span className="lab">{u.label}</span>
                    <span className="track">
                      <i style={{ width: `${Math.round((u.count / units[0].count) * 100)}%` }} />
                    </span>
                    <span className="v">{fmt(u.count)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
          <div className="card">
            <div className="card-h">
              <div>
                <h3>Jam ramai</h3>
                <p>{hrs.n ? `Paling ramai ${p2(peak)}.00–${p2((peak + 1) % 24)}.00 · dari ${fmt(hrs.n)} lead berjam pasti` : "Butuh lead dengan jam pasti"}</p>
              </div>
              <Icon name="clock" size={18} />
            </div>
            <div className="card-b">
              <div className="hours">
                {hrs.buckets.map((v, i) => (
                  <i key={i} className={v ? "" : "zero"} style={{ height: `${v ? Math.max(6, Math.round((v / hmx) * 100)) : 4}%` }} title={`${p2(i)}.00 — ${v} lead`} />
                ))}
              </div>
              <div className="hours-x">
                {hrs.buckets.map((_, i) => (
                  <span key={i}>{i % 3 === 0 ? p2(i) : ""}</span>
                ))}
              </div>
            </div>
          </div>
          {metaCh.length > 0 && snapshot!.detectAds && (
            <div className="card">
              <div className="card-h">
                <div>
                  <h3>Leads Meta dari iklan</h3>
                  <p>Messenger & Instagram yang masuk lewat iklan (filter &quot;Ad replies&quot;)</p>
                </div>
                <Icon name="ad" size={18} />
              </div>
              <div className="card-b">
                <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                  <b style={{ fontSize: 24, letterSpacing: "-.02em" }}>{pct}%</b>
                  <span className="muted">
                    {fmt(ad)} dari {fmt(metaEvs.length)} lead
                  </span>
                </div>
                <div className="meter" role="img" aria-label={`Iklan ${ad}, organik ${org}`}>
                  {ad > 0 && <i style={{ flex: ad, background: "var(--ink)" }} />}
                  {org > 0 && <i style={{ flex: org, background: "#cfccc4" }} />}
                  {!metaEvs.length && <i style={{ flex: 1, background: "var(--fill-2)" }} />}
                </div>
                <div className="legend">
                  <span>
                    <i style={{ background: "var(--ink)" }} />
                    Dari iklan <b>{fmt(ad)}</b>
                  </span>
                  <span>
                    <i style={{ background: "#cfccc4" }} />
                    Organik <b>{fmt(org)}</b>
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ───────── tab: papan
  function leadCard(ev: Ev) {
    const l = ev.lead;
    const id = l.extId ? `#${l.extId.length > 12 ? `${l.extId.slice(0, 5)}…${l.extId.slice(-4)}` : l.extId}` : "tanpa ID";
    return (
      <div className="lc" key={`${l.key}${ev.re ? `@${ev.at}` : ""}`} tabIndex={0} role="button" onClick={() => setDrawer(l.key)} onKeyDown={(e) => e.key === "Enter" && setDrawer(l.key)}>
        <div className="lc-top">
          <span className="id">
            <Icon name="link" size={12} />
            {id}
          </span>
          {ev.re ? <span className="chip info">Kembali chat</span> : <span className="chip ok">Baru</span>}
          {l.adReply && (
            <span className="chip info">
              <Icon name="ad" size={12} />
              Iklan
            </span>
          )}
          {l.accuracy.level === "approx" && <span className="chip warn">Perkiraan</span>}
        </div>
        <h5>{l.name}</h5>
        <p>
          {l.unit && l.source === "olx" ? (
            <>
              <b>{l.unit}</b>
              {l.snippet ? ` — ${l.snippet}` : ""}
            </>
          ) : (
            l.snippet || l.unit || "—"
          )}
        </p>
        <div className="lc-date">
          <Icon name="calendar" size={13} />
          Masuk: <b>{whenText(ev, tz)}</b>
        </div>
        <div className="lc-f">
          <span className="who">
            {avatar(l)}
            <span>{l.phone || l.handle || (l.unit && l.source !== "olx" ? l.unit : "") || ""}</span>
          </span>
          <span className="ago">{l.lastActive ? `aktif ${fmtAgo(l.lastActive, now)}` : ""}</span>
        </div>
      </div>
    );
  }
  function viewBoard() {
    const rows = evs.filter((e) => e.day >= from && e.day <= to).sort((a, b) => b.at - a.at);
    return (
      <div className="board" style={{ "--cols": channels.length } as React.CSSProperties}>
        {channels.map((ch) => {
          const lst = rows.filter((e) => e.lead.channel === ch.key);
          return (
            <div key={ch.key}>
              <div className="col-h">
                <span className="col-pill" style={{ background: ch.soft }}>
                  <span style={{ color: ch.color, display: "grid" }}>
                    <Icon name={ch.key} size={15} />
                  </span>
                  {ch.label}
                  <span className="n">{fmt(lst.length)}</span>
                </span>
                <button className="ibtn" style={{ width: 30, height: 30, border: 0, background: "transparent" }} onClick={() => openList({ ch: ch.key })} title="Lihat semua di Daftar">
                  <Icon name="dots" size={16} />
                </button>
              </div>
              <div className="col-body">
                {!lst.length && <div className="empty-col">Belum ada lead {ch.label} di periode ini</div>}
                {lst.slice(0, 8).map(leadCard)}
                {lst.length > 8 && (
                  <button className="col-more" onClick={() => openList({ ch: ch.key })}>
                    Lihat semua {fmt(lst.length)} lead
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  // ───────── tab: daftar
  function listEvents(): Ev[] {
    let base: Ev[];
    if (list.ex) {
      base = evs.filter((e) => e.re);
      for (const l of leads) base.push({ lead: l, day: l.day, certain: l.certain, at: l.at, re: false, excluded: !l.counted });
    } else base = evs;
    const q = norm(list.q);
    return base
      .filter((e) => (list.day ? e.day === list.day : e.day >= from && e.day <= to))
      .filter((e) => !list.pick || list.pick.keys.includes(e.lead.key))
      .filter((e) => !list.ch.length || list.ch.includes(e.lead.channel))
      .filter((e) => list.acc === "all" || (list.acc === "approx" ? e.lead.accuracy.level === "approx" : list.acc === "ad" ? e.lead.adReply : e.lead.accuracy.level === "exact"))
      .filter((e) => !q || norm([e.lead.name, e.lead.phone, e.lead.handle, e.lead.unit, e.lead.snippet, e.lead.extId].join(" ")).includes(q))
      .sort((a, b) => b.at - a.at);
  }
  function viewList() {
    const listEvs = listEvents();
    const pages = Math.max(1, Math.ceil(listEvs.length / PER_PAGE));
    const pg = Math.min(list.page, pages - 1);
    const page = listEvs.slice(pg * PER_PAGE, pg * PER_PAGE + PER_PAGE);
    const toggleCh = (c: ChannelKey | "all") =>
      setList((s) => ({ ...s, page: 0, ch: c === "all" ? [] : s.ch.includes(c) ? s.ch.filter((x) => x !== c) : [...s.ch, c] }));
    return (
      <div style={{ marginTop: 4 }}>
        <div className="filters">
          <input
            className="inp"
            type="search"
            placeholder="Cari nama, nomor, unit, pesan…"
            value={list.q}
            onChange={(e) => setList((s) => ({ ...s, q: e.target.value, page: 0 }))}
            style={{ width: 260 }}
            aria-label="Cari lead"
          />
          <button className={cx("fchip", !list.ch.length && "on")} onClick={() => toggleCh("all")}>
            Semua channel
          </button>
          {channels.map((c) => (
            <button key={c.key} className={cx("fchip", list.ch.includes(c.key) && "on")} onClick={() => toggleCh(c.key)}>
              {chDot(c.key)}
              {c.label}
            </button>
          ))}
          <select className="inp" value={list.acc} onChange={(e) => setList((s) => ({ ...s, acc: e.target.value, page: 0 }))} aria-label="Filter akurasi">
            <option value="all">Semua akurasi</option>
            <option value="exact">Waktu tepat</option>
            <option value="approx">Tanggal perkiraan</option>
            <option value="ad">Dari iklan</option>
          </select>
          <label className="tog" style={{ alignItems: "center" }}>
            <input type="checkbox" checked={list.ex} onChange={(e) => setList((s) => ({ ...s, ex: e.target.checked, page: 0 }))} />
            <span className="sw" />
            <span className="muted" style={{ fontWeight: 600 }}>
              Tampilkan yang dikeluarkan
            </span>
          </label>
          {list.day && (
            <span className="chip line">
              <Icon name="calendar" size={12} />
              {fmtDay(list.day, "long")}{" "}
              <button className="btn ghost sm" style={{ height: 20, padding: "0 4px" }} onClick={() => setList((s) => ({ ...s, day: null, page: 0 }))} aria-label="Hapus filter tanggal">
                <Icon name="x" size={12} />
              </button>
            </span>
          )}
          {list.pick && (
            <span className="chip line">
              <Icon name="car" size={12} />
              {list.pick.label}{" "}
              <button className="btn ghost sm" style={{ height: 20, padding: "0 4px" }} onClick={() => setList((s) => ({ ...s, pick: null, page: 0 }))} aria-label="Hapus filter mobil">
                <Icon name="x" size={12} />
              </button>
            </span>
          )}
          <span className="muted" style={{ marginLeft: "auto" }}>
            {fmt(listEvs.length)} lead
          </span>
        </div>
        <div className="card">
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Masuk</th>
                  <th>Channel</th>
                  <th>Nama</th>
                  <th>Unit / pesan terakhir</th>
                  <th>Label</th>
                  <th>Akurasi</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {!page.length && (
                  <tr>
                    <td colSpan={7}>
                      <div className="empty">
                        <b>Tidak ada lead</b>Coba ubah periode atau filter.
                      </div>
                    </td>
                  </tr>
                )}
                {page.map((ev) => {
                  const l = ev.lead;
                  return (
                    <tr key={`${l.key}${ev.re ? `@${ev.at}` : ""}`} className={cx("clickable", ev.excluded && "excluded")} onClick={() => setDrawer(l.key)}>
                      <td className="num" style={{ whiteSpace: "nowrap" }}>
                        {whenText(ev, tz)}
                      </td>
                      <td>{chChip(l.channel)}</td>
                      <td>
                        <div className="lname">
                          {avatar(l)}
                          <div>
                            <b>{l.name}</b>
                            <small>{l.phone || l.handle || (l.extId ? `ID ${l.extId}` : "")}</small>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className="lmsg">
                          {l.unit && (
                            <>
                              <b>{l.unit}</b> ·{" "}
                            </>
                          )}
                          {l.snippet || ""}
                        </div>
                      </td>
                      <td>
                        <div className="chips">
                          {ev.re && <span className="chip info">Kembali chat</span>}
                          {l.adReply && <span className="chip info">Iklan</span>}
                          {ev.excluded &&
                            (l.excluded === "dup" ? (
                              <span className="chip warn" title="Orang yang sama sudah tercatat sebagai lead lain — tidak dihitung">
                                Dobel
                              </span>
                            ) : (
                              <span className="chip bad">Dikeluarkan</span>
                            ))}
                          {l.pendingEdit && (
                            <span className="chip" title="Koreksi dari website menunggu diterapkan extension">
                              Menunggu sync
                            </span>
                          )}
                        </div>
                      </td>
                      <td>{accChip(l)}</td>
                      <td>
                        {l.link && (
                          <a className="ibtn" style={{ width: 30, height: 30 }} href={l.link} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} title="Buka chat">
                            <Icon name="ext" size={14} />
                          </a>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        {pages > 1 && (
          <div className="pager">
            <span>
              Halaman {pg + 1} dari {pages}
            </span>
            <span className="row2">
              <button className="btn sm" disabled={!pg} onClick={() => setList((s) => ({ ...s, page: pg - 1 }))}>
                <Icon name="chevL" size={14} />
                Sebelumnya
              </button>
              <button className="btn sm" disabled={pg >= pages - 1} onClick={() => setList((s) => ({ ...s, page: pg + 1 }))}>
                Berikutnya
                <Icon name="chevR" size={14} />
              </button>
            </span>
          </div>
        )}
      </div>
    );
  }

  // ───────── tab: kalender
  function viewCalendar() {
    const mk = calMonth ?? to.slice(0, 7);
    const [y, m] = mk.split("-").map(Number);
    const first = `${mk}-01`;
    const nextFirst = `${m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`}-01`;
    const last = addDays(nextFirst, -1);
    const d = daily(evs, chKeys, first, last);
    const byDay = Object.fromEntries(d.days.map((r) => [r.day, r]));
    const lead = (weekday(first) + 6) % 7;
    const shift = (n: number) => {
      let yy = y;
      let mm = m + n;
      if (mm < 1) {
        mm = 12;
        yy--;
      } else if (mm > 12) {
        mm = 1;
        yy++;
      }
      setCalMonth(`${yy}-${String(mm).padStart(2, "0")}`);
    };
    return (
      <>
        <div className="cal-h">
          <div className="row2">
            <button className="ibtn" onClick={() => shift(-1)} title="Bulan sebelumnya" aria-label="Bulan sebelumnya">
              <Icon name="chevL" size={16} />
            </button>
            <h3>
              {ID_MONTHS_LONG[m - 1]} {y}
            </h3>
            <button className="ibtn" onClick={() => shift(1)} title="Bulan berikutnya" aria-label="Bulan berikutnya" disabled={mk >= today.slice(0, 7)}>
              <Icon name="chevR" size={16} />
            </button>
          </div>
          <div className="legend">
            {d.channels.map((c) => (
              <span key={c}>
                {chDot(c)}
                {label(c)} <b className="num">{fmt(d.totals[c])}</b>
              </span>
            ))}
            <span>
              Total <b className="num">{fmt(d.total)}</b>
            </span>
          </div>
        </div>
        <div className="cal">
          {["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"].map((x) => (
            <div className="dow" key={x}>
              {x}
            </div>
          ))}
          {Array.from({ length: lead }, (_, i) => (
            <div className="d out" key={`o${i}`} />
          ))}
          {dayRange(first, last).map((day) => {
            const r = byDay[day];
            const future = day > today;
            const cov = future ? null : covOf(day);
            const title = r ? d.channels.map((c) => `${label(c)}: ${r.counts[c]}`).join(", ") : "";
            return (
              <div
                key={day}
                className={cx("d", future && "future", day === today && "today")}
                title={title}
                role={future ? undefined : "button"}
                tabIndex={future ? undefined : 0}
                onClick={future ? undefined : () => openList({ day, ch: "all" })}
                onKeyDown={future ? undefined : (e) => e.key === "Enter" && openList({ day, ch: "all" })}
              >
                <div className="dn">
                  {+day.slice(8)}
                  {cov && <span className={cx("dot", cov.s === "full" ? "ok" : cov.s === "partial" ? "warn" : "")} title={{ full: "Data lengkap", partial: "Data belum lengkap", none: "Belum di-sync", future: "" }[cov.s]} />}
                </div>
                {!future && (
                  <>
                    <div className="tv num">
                      {fmt(r ? r.total : 0)}
                      <small>lead</small>
                    </div>
                    {r && r.total ? (
                      <div className="segbar">
                        {d.channels
                          .filter((c) => r.counts[c])
                          .map((c) => (
                            <i key={c} style={{ flex: r.counts[c], background: chMap[c]?.color }} />
                          ))}
                      </div>
                    ) : (
                      <div className="segbar empty" />
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      </>
    );
  }

  // ───────── tab: channel & sync
  function viewSync() {
    const snap = snapshot!;
    const days = dayRange(addDays(today, -13), today);
    const DOW = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
    const extLine = demo
      ? "Mode contoh — extension tidak dipakai."
      : ext === undefined
        ? "Mencari extension di browser ini…"
        : !ext
          ? "Extension tidak terdeteksi di browser ini. Data tetap tampil dari kiriman terakhir; untuk Sync Sekarang buka halaman ini di Chrome yang terpasang MS Leads Tracker."
          : ext.ok === false
            ? `Extension menolak: ${ext.error}`
            : `MS Leads Tracker v${ext.version} terhubung${ext.webReady ? "" : " — password admin belum diisi di Pengaturan extension"}.`;
    return (
      <>
        <div className="card" style={{ marginTop: 16 }}>
          <div className="card-h">
            <div>
              <h3>Extension MS Leads Tracker</h3>
              <p>Extension di Chrome yang membaca inbox lalu mengirim data ke website ini</p>
            </div>
            <Icon name="plug" size={18} />
          </div>
          <div className="card-b" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div className="ext-note">
              <span className={cx("dot", extOk ? (ext!.webReady ? "ok" : "warn") : "")} />
              {extLine}
            </div>
            <dl className="kv">
              <dt>Data diterima</dt>
              <dd>
                {fmtDateTime(snap.receivedAt, tz)} ({fmtAgo(snap.receivedAt, now)}) · versi extension {snap.app}
              </dd>
              <dt>Perangkat utama</dt>
              <dd>
                {primaryDev ? primaryDev.name : "belum tercatat (extension sebelum v1.2.2)"}
                {thisDev ? (primaryDev && thisDev.id === primaryDev.id ? " · Chrome ini" : ` · Chrome ini: ${thisDev.name}`) : ""}
              </dd>
              <dt>Sync terakhir</dt>
              <dd>{snap.lastSync ? `${fmtDateTime(snap.lastSync, tz)} (${fmtAgo(snap.lastSync, now)})` : "—"}</dd>
              <dt>Auto-sync</dt>
              <dd>
                {snap.autoSync.enabled
                  ? `Tiap ${snap.autoSync.minutes} menit, ${String(snap.autoSync.startHour).padStart(2, "0")}.00–${String(snap.autoSync.endHour).padStart(2, "0")}.00 (selama Chrome menyala)`
                  : "Mati — aktifkan di Pengaturan extension"}
              </dd>
              {extOk && ext!.web && (
                <>
                  <dt>Kiriman terakhir</dt>
                  <dd>
                    {ext!.web.ok ? `Berhasil ${fmtAgo(ext!.web.at, now)} · ${fmt(ext!.web.stored)} lead` : `Gagal ${fmtAgo(ext!.web.at, now)}: ${ext!.web.error}`}
                  </dd>
                </>
              )}
              {mergedEdits.length > 0 && (
                <>
                  <dt>Koreksi tertunda</dt>
                  <dd>{fmt(mergedEdits.length)} koreksi dari website menunggu diterapkan extension</dd>
                </>
              )}
            </dl>
            <div className="row2">
              {syncing ? (
                <button className="btn sm" onClick={cancelSync}>
                  Batalkan sync
                </button>
              ) : (
                <button className="btn dark sm" onClick={() => startSync()} disabled={!extOk || busy === "sync"}>
                  <Icon name="sync" size={14} />
                  Sync semua
                </button>
              )}
              <button className="btn sm" onClick={pushNow} disabled={!extOk || busy === "push"}>
                <Icon name="upload" size={14} />
                {busy === "push" ? "Mengirim…" : "Kirim data sekarang"}
              </button>
              <button className="btn ghost sm" onClick={openExtSettings}>
                <Icon name="sliders" size={14} />
                Pengaturan
              </button>
            </div>
          </div>
        </div>
        <div className="sources" style={{ marginTop: 14 }}>
          {SOURCE_ORDER.map((src) => {
            const cfg = snap.sources[src];
            if (!cfg) return null;
            const chs = channels.filter((c) => c.source === src);
            const last = snap.syncLog.find((l) => l.sources?.[src]);
            const st = last?.sources[src];
            let status = <span className="chip">Belum pernah sync</span>;
            if (!cfg.enabled || !chs.length) status = <span className="chip">Nonaktif</span>;
            else if (st) {
              if (st.status === "done")
                status = (
                  <span className="chip ok">
                    <Icon name="check" size={12} />
                    Berhasil
                  </span>
                );
              else if (st.status === "partial")
                status = (
                  <span className="chip warn">
                    <Icon name="alert" size={12} />
                    Sebagian
                  </span>
                );
              else if (st.status === "login") status = <span className="chip bad">Perlu login</span>;
              else if (st.status === "error") status = <span className="chip bad">Gagal</span>;
              else if (st.status === "cancelled") status = <span className="chip">Dibatalkan</span>;
            }
            return (
              <div className="src" key={src}>
                <div className="src-h">
                  <span className="src-ic">
                    <Icon name={src} size={20} />
                  </span>
                  <div>
                    <b>{cfg.label}</b>
                    <small>{SOURCE_NOTE[src]}</small>
                  </div>
                  <span style={{ marginLeft: "auto" }}>{status}</span>
                </div>
                <div className="chips">{chs.length ? chs.map((c) => <span key={c.key}>{chChip(c.key)}</span>) : <span className="muted">Tidak ada channel aktif</span>}</div>
                <dl className="kv">
                  <dt>Sync terakhir</dt>
                  <dd>{last ? `${fmtDateTime(last.finishedAt || last.startedAt, tz)} · ${last.trigger === "auto" ? "otomatis" : last.trigger === "web" ? "dari website" : "manual"}` : "—"}</dd>
                  <dt>Hasil</dt>
                  <dd>{st ? (st.error ? st.error : `${fmt(st.added)} lead baru`) : "—"}</dd>
                  <dt>Data lengkap s/d</dt>
                  <dd>
                    {chs.length
                      ? chs
                          .map((c) => {
                            const u = snap.coverage[c.key]?.until;
                            return `${c.short} ${u ? fmtDateTime(u, tz) : "—"}`;
                          })
                          .join(" · ")
                      : "—"}
                  </dd>
                  <dt>Link inbox</dt>
                  <dd title={cfg.url}>{cfg.url.replace(/^https:\/\//, "")}</dd>
                </dl>
                {st && st.notes && st.notes.length > 0 && (
                  <div className="muted" style={{ fontSize: 11.5 }}>
                    {st.notes.slice(0, 3).map((n, i) => (
                      <div key={i}>{n}</div>
                    ))}
                  </div>
                )}
                <div className="src-f">
                  <button className="btn dark sm" onClick={() => startSync([src])} disabled={!extOk || syncing || !cfg.enabled || !chs.length}>
                    <Icon name="sync" size={14} />
                    Buka & catat
                  </button>
                  <a className="btn sm" href={cfg.url} target="_blank" rel="noopener noreferrer">
                    <Icon name="ext" size={14} />
                    Buka inbox
                  </a>
                  <button className="btn ghost sm" onClick={() => testRead(src)} disabled={!extModern || syncing || busy === `diag:${src}`}>
                    <Icon name="eye" size={14} />
                    {busy === `diag:${src}` ? "Membaca…" : "Tes baca"}
                  </button>
                </div>
                {diag[src] != null && (
                  <details className="dx" open>
                    <summary>Hasil tes baca halaman</summary>
                    <pre className="diag">{JSON.stringify(diag[src], null, 2)}</pre>
                  </details>
                )}
              </div>
            );
          })}
        </div>
        <div className="card" style={{ marginTop: 14 }}>
          <div className="card-h">
            <div>
              <h3>Kelengkapan per channel</h3>
              <p>Sejak kapan data tiap channel lengkap, dan kenapa hari sebelumnya belum</p>
            </div>
          </div>
          <div className="card-b">
            <div className="dn plain">{noteRows(false)}</div>
          </div>
        </div>
        <div className="card" style={{ marginTop: 14 }}>
          <div className="card-h">
            <div>
              <h3>Kelengkapan data 14 hari</h3>
              <p>Hijau = semua chat di hari itu sudah dipindai · kuning = sebagian · abu = belum</p>
            </div>
          </div>
          <div className="card-b">
            <div className="tbl-wrap">
              <div className="cov" style={{ gridTemplateColumns: `150px repeat(${days.length},minmax(26px,1fr))` }}>
                <span />
                {days.map((d) => (
                  <span className="hd" key={d}>
                    {DOW[weekday(d)]}
                    <br />
                    {+d.slice(8)}
                  </span>
                ))}
                {channels.map(covRow)}
              </div>
            </div>
          </div>
        </div>
        <div className="card" style={{ marginTop: 14 }}>
          <div className="card-h">
            <div>
              <h3>Riwayat sync</h3>
              <p>{snap.syncLog.length} terakhir</p>
            </div>
          </div>
          <div className="card-b" style={{ paddingTop: 6 }}>
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Waktu</th>
                    <th>Jenis</th>
                    <th>Durasi</th>
                    {SOURCE_ORDER.map((s) => (
                      <th key={s}>{snap.sources[s]?.label ?? s}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {!snap.syncLog.length && (
                    <tr>
                      <td colSpan={6}>
                        <div className="empty">
                          <b>Belum ada riwayat</b>Klik Sync semua untuk mulai.
                        </div>
                      </td>
                    </tr>
                  )}
                  {snap.syncLog.map((l) => (
                    <tr key={l.startedAt}>
                      <td className="num">{fmtDateTime(l.startedAt, tz)}</td>
                      <td>{l.trigger === "auto" ? <span className="chip">Otomatis</span> : <span className="chip line">{l.trigger === "web" ? "Website" : "Manual"}</span>}</td>
                      <td className="num">{l.finishedAt ? `${Math.round((l.finishedAt - l.startedAt) / 1000)} dtk` : "—"}</td>
                      {SOURCE_ORDER.map((s) => {
                        const st = l.sources?.[s];
                        if (!st)
                          return (
                            <td className="muted" key={s}>
                              —
                            </td>
                          );
                        const tone = ({ done: "ok", partial: "warn", login: "bad", error: "bad" } as Record<string, string>)[st.status] || "";
                        const lab = ({ done: "Berhasil", partial: "Sebagian", login: "Perlu login", error: "Gagal", cancelled: "Batal", queued: "Antre" } as Record<string, string>)[st.status] || st.status;
                        return (
                          <td key={s}>
                            <span className={cx("chip", tone)} title={st.error || (st.notes || []).join(" · ")}>
                              {lab}
                            </span>{" "}
                            <span className="muted">+{st.added}</span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </>
    );
    function covRow(c: ChannelInfo) {
      return (
        <Fragment key={c.key}>
          <span className="lab">
            <i className="dot" style={{ background: c.color }} />
            {c.label}
          </span>
          {days.map((d) => {
            const s = covSnap!.coverage[c.key]?.days[d] ?? "none";
            const u = covSnap!.coverage[c.key]?.until;
            const lbl = s === "full" && d === today && u ? `lengkap s/d ${fmtTime(u, tz)}` : { full: "lengkap", partial: "sebagian", none: "belum" }[s];
            return (
              <span key={d} className={cx("c", s)} title={`${c.label} · ${fmtDay(d, "long")} · ${lbl}`}>
                {s === "full" ? "✓" : s === "partial" ? "◐" : ""}
              </span>
            );
          })}
        </Fragment>
      );
    }
  }

  // ───────── drawer detail lead
  /** Pengaman dobel extension: tunjukkan lead yang dipertahankan (bisa diklik). */
  function dupText(l: Lead) {
    const o = l.dupOf ? leadByKey.get(l.dupOf) : undefined;
    return (
      <>
        Dobel dengan{" "}
        {o ? (
          <button type="button" className="linkbtn" onClick={() => setDrawer(o.key)}>
            {o.name || "—"} · {label(o.channel)} · {fmtDay(o.day)}
          </button>
        ) : (
          "lead lain"
        )}{" "}
        — orang yang sama sudah tercatat, jadi tidak dihitung dua kali. Bila ternyata orang berbeda, klik <b>Hitung lagi</b>.
      </>
    );
  }
  function drawerView() {
    const l = drawer ? leadByKey.get(drawer) : null;
    if (!l) return null;
    const excluded = !l.counted;
    const ev: LeadEvent = { lead: l, day: l.day, certain: l.certain, at: l.at, re: false };
    return (
      <>
        <div className="scrim" onClick={() => setDrawer(null)} />
        <aside className="drawer" role="dialog" aria-label="Detail lead">
          <div className="drawer-h">
            <div className="lname">
              {avatar(l)}
              <div>
                <b style={{ fontSize: 15 }}>{l.name}</b>
                <small>
                  {label(l.channel)}
                  {l.extId ? ` · ID ${l.extId}` : ""}
                </small>
              </div>
            </div>
            <button className="ibtn" onClick={() => setDrawer(null)} aria-label="Tutup">
              <Icon name="x" size={16} />
            </button>
          </div>
          <div className="drawer-b">
            <div className="chips">
              {chChip(l.channel)}
              {accChip(l)}
              {l.adReply && <span className="chip info">Dari iklan</span>}
              {excluded ? <span className="chip bad">Tidak dihitung</span> : <span className="chip ok">Dihitung</span>}
              {l.pendingEdit && <span className="chip">Menunggu sync extension</span>}
            </div>
            <dl className="kv">
              <dt>Masuk</dt>
              <dd>
                {whenText(ev, tz)} <span className="muted">({ID_DOW_LONG[weekday(l.day)]})</span>
              </dd>
              <dt>Sumber waktu</dt>
              <dd>{timeSrcLabel(l)}</dd>
              <dt>Kontak</dt>
              <dd>{l.phone || l.handle || "—"}</dd>
              <dt>Unit</dt>
              <dd>{l.unit || "—"}</dd>
              <dt>Terakhir aktif</dt>
              <dd>{l.lastActive ? fmtDateTime(l.lastActive, tz) : "—"}</dd>
              <dt>Pertama tercatat</dt>
              <dd>{l.firstSeen ? fmtDateTime(l.firstSeen, tz) : "—"}</dd>
              {l.reeng.length > 0 && (
                <>
                  <dt>Chat lagi</dt>
                  <dd>{l.reeng.map((r) => `${fmtDay(r.day)} (diam ${r.gapDays} hr)`).join(", ")}</dd>
                </>
              )}
              {l.excluded === "dup" ? (
                <>
                  <dt>Tidak dihitung</dt>
                  <dd>{dupText(l)}</dd>
                </>
              ) : (
                l.excluded && (
                  <>
                    <dt>Dikeluarkan</dt>
                    <dd>{l.excluded === "rule" ? 'Nama cocok daftar "Bukan lead" di extension' : l.excluded === "web" ? "Dari website" : "Manual"}</dd>
                  </>
                )
              )}
            </dl>
            {l.snippet && (
              <div>
                <div className="muted" style={{ marginBottom: 6, fontWeight: 650 }}>
                  Pesan terakhir
                </div>
                <div className="quote">{l.snippet}</div>
              </div>
            )}
            {l.link && (
              <a className="btn" href={l.link} target="_blank" rel="noopener noreferrer">
                <Icon name="ext" size={15} />
                Buka percakapan
              </a>
            )}
            <div className="card">
              <div className="card-b" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <b>Koreksi</b>
                <div className="field">
                  <label>Tanggal masuk</label>
                  <div className="row2">
                    <button ref={leadDpBtn} type="button" className="dp-btn" onClick={() => setPicker(picker === "lead" ? null : "lead")} aria-haspopup="dialog" aria-expanded={picker === "lead"} disabled={busy === "edit"}>
                      <Icon name="calendar" size={15} />
                      <span>{fmtDay(l.day, "long")}</span>
                      <Icon name="chevD" size={14} />
                    </button>
                    {l.manualDay && (
                      <button className="btn ghost sm" disabled={busy === "edit"} onClick={() => doEdit(l, { day: "" }, "Tanggal dikembalikan ke otomatis")}>
                        <Icon name="undo" size={14} />
                        Otomatis
                      </button>
                    )}
                  </div>
                  <small>Ubah hanya jika Anda yakin. Tanggal manual tidak ditimpa sync.</small>
                </div>
                <div className="row2">
                  {excluded && l.excluded ? (
                    <button className="btn sm" disabled={busy === "edit"} onClick={() => doEdit(l, { excluded: false }, "Lead dihitung lagi")}>
                      <Icon name="undo" size={14} />
                      Hitung lagi
                    </button>
                  ) : !excluded ? (
                    <button className="btn sm danger" disabled={busy === "edit"} onClick={() => doEdit(l, { excluded: true }, "Ditandai bukan lead")}>
                      <Icon name="x" size={14} />
                      Bukan lead
                    </button>
                  ) : null}
                  <span className="muted">Koreksi juga tersimpan di extension saat kirim data berikutnya.</span>
                </div>
              </div>
            </div>
          </div>
        </aside>
        {picker === "lead" && (
          <DatePicker
            anchor={leadDpBtn}
            from={l.day}
            to={l.day}
            max={today}
            single
            title="Ubah tanggal masuk"
            counts={pickerCounts}
            onApply={(_k, a) => {
              setPicker(null);
              if (a !== l.day) void doEdit(l, { day: a }, `Tanggal diubah ke ${fmtDay(a)}`);
            }}
            onClose={() => setPicker(null)}
          />
        )}
      </>
    );
  }

  // ───────── sidebar (seperti dashboard extension): navigasi + status auto-sync
  function autoSyncCard() {
    const snap = snapshot!;
    const live = extOk && !notPrimary;
    const a = (live && ext!.autoSync) || snap.autoSync;
    const ls = Math.max(snap.lastSync ?? 0, live ? (ext!.lastSync ?? 0) : 0) || null;
    const lastAuto = snap.syncLog.find((x) => x.trigger === "auto")?.startedAt ?? null;
    const plan = autoPlan(lastAuto, a, now, tz);
    const p2 = (n: number) => String(n).padStart(2, "0");
    const dev = primaryDev?.name;
    let tone = "ok";
    let title = "Auto-sync aktif";
    if (syncing) {
      tone = "busy";
      title = "Sync berjalan…";
    } else if (!a.enabled) {
      tone = "";
      title = "Auto-sync mati";
    } else if (plan.late) {
      tone = "warn";
      title = "Auto-sync tertunda";
    }
    // hari ini cukup jamnya supaya muat di sidebar
    const when = (ms: number) => (dayKey(ms, tz) === today ? fmtTime(ms, tz) : fmtDateTime(ms, tz));
    const nextTxt = plan.next ? (dayKey(plan.next, tz) === today ? `±${fmtTime(plan.next, tz)}` : `besok ±${fmtTime(plan.next, tz)}`) : null;
    return (
      <div className="autosync" aria-live="polite">
        <div className="as-h">
          <span className={cx("dot", tone)} />
          <b>{title}</b>
        </div>
        <ul className="as-l">
          <li>{a.enabled ? `Tiap ${a.minutes} menit · ${p2(a.startHour)}.00–${p2(a.endHour)}.00` : "Hanya lewat Sync Sekarang"}</li>
          <li>
            <span>Terakhir</span> {ls ? `${when(ls)} · ${fmtAgo(ls, now)}` : "belum pernah"}
          </li>
          {a.enabled && nextTxt && !syncing && (
            <li>
              <span>Berikutnya</span> {nextTxt}
            </li>
          )}
          <li>
            <span>Lengkap s/d</span> {cuAll ? when(cuAll) : "-"}
          </li>
          <li>
            <span>Jangkauan</span> {lookback} hari ke belakang
          </li>
        </ul>
        <p className="as-note">
          {plan.late && plan.due
            ? `Jadwal ${fmtTime(plan.due, tz)} belum jalan — pastikan Chrome ${dev ? `di ${dev} ` : ""}menyala & laptop tidak tidur.`
            : `Berjalan sendiri di Chrome ${dev ? `${dev} (perangkat utama)` : "yang terpasang extension"} selama menyala.`}
        </p>
      </div>
    );
  }
  function deviceCard() {
    const v =
      ext === undefined
        ? "Mencari extension…"
        : !extOk
          ? "Extension tidak ada di browser ini — data tetap tampil."
          : notPrimary
            ? `Extension v${ext!.version} · bukan perangkat utama`
            : `Extension v${ext!.version} · ${thisDev && primaryDev && thisDev.id === primaryDev.id ? "perangkat utama" : "terhubung"}`;
    return (
      <button type="button" className="side-dev" onClick={() => setTab("sync")} title="Lihat status extension">
        <span className="av">
          <Icon name="plug" size={15} />
        </span>
        <span>
          <b>{thisDev ? `Chrome ini · ${thisDev.name}` : "Browser ini"}</b>
          <small>{v}</small>
        </span>
      </button>
    );
  }
  function sidebar() {
    const item = (t: (typeof TABS)[number]) => {
      const badge = t.key === "sync" ? (issues.length ? String(issues.length) : notPrimary || oldExtBlocked ? "!" : null) : null;
      return (
        <button key={t.key} type="button" className={cx("nav-i", tab === t.key && "on")} aria-current={tab === t.key ? "page" : undefined} onClick={() => setTab(t.key)}>
          <Icon name={t.icon} size={17} />
          {t.side}
          {badge && <span className="cnt">{badge}</span>}
        </button>
      );
    };
    return (
      <aside className="lt-side" aria-label="Navigasi Leads Chat">
        <label className="side-search">
          <Icon name="search" size={15} />
          <input
            ref={searchRef}
            type="search"
            placeholder="Cari nama / unit…"
            autoComplete="off"
            aria-label="Cari lead"
            value={list.q}
            onChange={(e) => {
              const q = e.target.value;
              setList((x) => ({ ...x, q, page: 0 }));
              if (tab !== "list") setTab("list");
            }}
          />
          <kbd>/</kbd>
        </label>
        <nav>
          <div className="nav-h">Laporan</div>
          {TABS.filter((t) => t.group === "data").map(item)}
          <div className="nav-h">Sumber data</div>
          {TABS.filter((t) => t.group === "src").map(item)}
        </nav>
        <div className="side-foot">
          {autoSyncCard()}
          {!demo && deviceCard()}
        </div>
      </aside>
    );
  }

  const segOn = SEG.some((p) => p.key === period.preset);
  const dataView = DATA_TABS.has(tab);
  const cur = TABS.find((t) => t.key === tab)!;
  return (
    <div className="lt-shell">
      {sidebar()}
      <div className="lt-panel">
          <div className="hello">
            {dataView ? (
              <div>
                <h1>Leads Chat</h1>
                <p>
                  Chat asli yang masuk per channel per hari — dicatat extension MS Leads Tracker dari inbox (bukan klik tombol). <span className="muted">{rangeText(from, to)}</span>
                </p>
              </div>
            ) : (
              <div>
                <div className="crumb">
                  Leads Chat <Icon name="chevR" size={12} /> <span>{cur.side}</span>
                </div>
                <h1>{cur.side}</h1>
                <p>{cur.sub}</p>
              </div>
            )}
            <div className="period">
              {dataView && (
                <>
                  <div className="seg" role="group" aria-label="Periode">
                    {SEG.map((p) => (
                      <button key={p.key} className={period.preset === p.key ? "on" : ""} onClick={() => applyPeriod(p.key, from, to)}>
                        {p.seg}
                      </button>
                    ))}
                  </div>
                  <button
                    ref={dpBtn}
                    type="button"
                    className={cx("dp-btn", !segOn && "on")}
                    onClick={() => setPicker(picker === "period" ? null : "period")}
                    aria-haspopup="dialog"
                    aria-expanded={picker === "period"}
                    title="Pilih tanggal atau rentang"
                  >
                    <Icon name="calendar" size={15} />
                    <span>{rangeText(from, to)}</span>
                    <Icon name="chevD" size={14} />
                  </button>
                </>
              )}
              <button className="btn dark" onClick={() => startSync()} disabled={syncing || busy === "sync"} title={extOk ? "Sync semua inbox lewat extension" : "Butuh extension MS Leads Tracker di Chrome ini"}>
                <Icon name="sync" size={15} className={syncing ? "spin" : undefined} />
                {syncing ? "Sync…" : "Sync Sekarang"}
              </button>
            </div>
          </div>
          {demo && (
            <div className="banner">
              <span className="bi">
                <Icon name="eye" size={16} />
              </span>
              <div className="bt">
                <b>Mode contoh.</b> Data fiktif untuk melihat tampilan; koreksi tidak disimpan.
              </div>
            </div>
          )}
          {extOk && !extModern && (
            <div className="banner warn">
              <span className="bi">
                <Icon name="alert" size={16} />
              </span>
              <div className="bt">
                <b>Perbarui extension.</b> Versi terpasang {ext!.version}; untuk sambung otomatis, Pengaturan, dan Tes baca dari website butuh versi {EXT_MIN}. Buka <code>chrome://extensions</code> lalu klik reload pada MS Leads Tracker.
              </div>
            </div>
          )}
          {banner()}
          <div className="mtabs seg" role="tablist" aria-label="Tampilan">
            {TABS.map((t) => (
              <button key={t.key} role="tab" aria-selected={tab === t.key} className={tab === t.key ? "on" : ""} onClick={() => setTab(t.key)}>
                <Icon name={t.icon} size={15} />
                {t.label}
              </button>
            ))}
          </div>
          {dataView && (
            <>
              {dataNote()}
              <div className="kpis">
                {kpiCard({
                  icon: "users",
                  label: "Total leads",
                  value: k.total.value,
                  prev: k.total.prev,
                  spark: k.total.spark,
                  color: "#141414",
                  ch: "all",
                  warn: badCh.length ? `Belum lengkap di periode ini: ${badCh.map((x) => x.c.label).join(", ")}` : null,
                })}
                {channels.map((c) => {
                  const nb = notes.find((x) => x.c.key === c.key)?.bad.length ?? 0;
                  return kpiCard({
                    icon: c.key,
                    label: c.label,
                    value: k.byChannel[c.key].value,
                    prev: k.byChannel[c.key].prev,
                    spark: k.byChannel[c.key].spark,
                    color: c.color,
                    ch: c.key,
                    warn: nb ? `${nb} dari ${pDays.length} hari di periode ini belum lengkap — lihat Kelengkapan data` : null,
                  });
                })}
              </div>
              <div className="bar">
                <h2 className="bar-t">
                  <Icon name={cur.icon} size={17} />
                  {cur.side}
                </h2>
                <div className="bar-r">
                  {k.approx > 0 && (
                    <span className="chip warn" title="Lead yang tanggal masuknya hanya bisa diperkirakan (waktu tampil di inbox melewati tengah malam).">
                      <Icon name="alert" size={12} />
                      {fmt(k.approx)} tanggal perkiraan
                    </span>
                  )}
                  <button className="ibtn" onClick={() => setTab("list")} title="Cari lead" aria-label="Cari lead">
                    <Icon name="search" size={16} />
                  </button>
                  <div className="split" style={{ position: "relative" }}>
                    <button className="btn dark" onClick={() => download(`leads-harian_${from}_${to}.csv`, dailyCSV(k.cur, label, dayNote))}>
                      <Icon name="download" size={15} />
                      Ekspor
                    </button>
                    <button className="btn dark" aria-label="Pilihan ekspor" aria-expanded={menu} onClick={() => setMenu((x) => !x)}>
                      <Icon name="chevD" size={14} />
                    </button>
                    {menu && (
                      <div className="tip" style={{ position: "absolute", right: 0, left: "auto", top: "calc(100% + 6px)", transform: "none", pointerEvents: "auto", padding: 6, minWidth: 220, zIndex: 60 }}>
                        <button className="btn ghost sm" style={{ width: "100%", justifyContent: "flex-start", height: 32 }} onClick={() => download(`leads-harian_${from}_${to}.csv`, dailyCSV(k.cur, label, dayNote))}>
                          <Icon name="chart" size={14} />
                          Rekap harian (CSV)
                        </button>
                        <button
                          className="btn ghost sm"
                          style={{ width: "100%", justifyContent: "flex-start", height: 32 }}
                          onClick={() =>
                            download(
                              `daftar-leads_${from}_${to}.csv`,
                              leadsCSV(
                                evs.filter((e) => e.day >= from && e.day <= to).sort((a, b) => b.at - a.at),
                                tz,
                                label,
                              ),
                            )
                          }
                        >
                          <Icon name="list" size={14} />
                          Daftar lead (CSV)
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
          {tab === "daily" && viewDaily(k.cur)}
          {tab === "analysis" && <AnalysisView evs={evs} from={from} to={to} channels={channels} dataNotes={noteLines} onOpenKeys={openKeys} toast={toast} />}
          {tab === "board" && viewBoard()}
          {tab === "list" && viewList()}
          {tab === "calendar" && viewCalendar()}
          {tab === "sync" && viewSync()}
          {tab === "settings" && (
            <SettingsTab ext={ext} demo={demo} tz={tz} toast={toast} onPair={() => pair(false)} pairing={busy === "pair"} onPushed={() => router.refresh()} />
          )}
          {tab === "guide" && <GuideView />}
          {drawerView()}
          {picker === "period" && (
            <DatePicker
              anchor={dpBtn}
              from={from}
              to={to}
              max={today}
              presets={pickerPresets}
              counts={pickerCounts}
              total={pickerTotal}
              onApply={(key, a, b) => {
                setPicker(null);
                applyPeriod(key, a, b);
              }}
              onClose={() => setPicker(null)}
            />
          )}
          {toastMsg && <div className="toast">{toastMsg}</div>}
      </div>
    </div>
  );
}

function Hello({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="hello">
      <div>
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
    </div>
  );
}

