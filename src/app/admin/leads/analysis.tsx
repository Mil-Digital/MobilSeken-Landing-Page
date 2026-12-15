"use client";

// Tab "Analisa" di Leads Chat — bahan reporting iklan: chat ASLI (extension) disandingkan dengan data website
// (pengunjung, yang melihat mobil, klik WhatsApp, perkiraan lokasi) untuk periode yang sama.
// Data website diambil per periode dari /admin/leads/web; chat sudah ada di browser.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PROVINCE } from "@/lib/analytics/province";
import { dayRange, fmt, fmtDay, rangeText, type ChannelInfo, type LeadEvent } from "@/lib/leads/model";
import { matchUnit, unitIndex } from "@/lib/leads/units";
import type { WebStats } from "@/lib/leads/web-stats";
import { Icon } from "./icons";

type Loaded = WebStats | { error: string };
type Sort = "chats" | "wa" | "viewers" | "rate";
type Count = { n: number; byCh: Record<string, number>; keys: string[] };
type Row = Count & { key: string; name: string; sub: string; status: string | null; viewers: number; wa: number };

const CATS = ["SUV", "MPV", "Sedan"];
const ROWS = 10;

const pctText = (a: number, b: number) => {
  if (!(b > 0)) return "–";
  const v = (a / b) * 100;
  return `${v.toLocaleString("id-ID", { maximumFractionDigits: v > 0 && v < 10 ? 1 : 0 })}%`;
};
const per100 = (a: number, b: number) => (b > 0 ? ((a / b) * 100).toLocaleString("id-ID", { maximumFractionDigits: 1 }) : "–");
const rupiah = (v: number) => `Rp${Math.round(v).toLocaleString("id-ID")}`;
const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(" ");

function csvCell(v: unknown) {
  const s = v == null ? "" : String(v);
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function download(name: string, rows: unknown[][]) {
  const text = "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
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
function add(m: Map<string, Count>, key: string, ch: string, leadKey: string) {
  const c = m.get(key) ?? { n: 0, byCh: {}, keys: [] };
  c.n++;
  c.byCh[ch] = (c.byCh[ch] ?? 0) + 1;
  c.keys.push(leadKey);
  m.set(key, c);
}

export function AnalysisView({
  evs,
  from,
  to,
  channels,
  dataNotes,
  onOpenKeys,
  toast,
}: {
  evs: LeadEvent[];
  from: string;
  to: string;
  channels: ChannelInfo[];
  /** Baris "Catatan data" untuk ringkasan (kelengkapan per channel di periode ini). */
  dataNotes: string[];
  onOpenKeys: (label: string, keys: string[]) => void;
  toast: (m: string) => void;
}) {
  // ───────── data website per periode (disimpan per periode selama halaman terbuka)
  const key = `${from}_${to}`;
  const [store, setStore] = useState<Record<string, Loaded>>({});
  const asked = useRef(new Set<string>());
  const load = useCallback((k: string, a: string, b: string) => {
    asked.current.add(k);
    fetch(`/admin/leads/web?from=${a}&to=${b}`, { cache: "no-store" })
      .then(async (r) => {
        const j = (await r.json().catch(() => null)) as (WebStats & { error?: string }) | null;
        if (!r.ok || !j || j.error) throw new Error(j?.error || `HTTP ${r.status}`);
        return j as WebStats;
      })
      .then((d) => setStore((s) => ({ ...s, [k]: d })))
      .catch((e: unknown) => {
        asked.current.delete(k);
        setStore((s) => ({ ...s, [k]: { error: e instanceof Error ? e.message : String(e) } }));
      });
  }, []);
  useEffect(() => {
    if (!asked.current.has(key)) load(key, from, to);
  }, [key, from, to, load]);
  const cur = store[key];
  const web = cur && !("error" in cur) ? cur : null;
  const webErr = cur && "error" in cur ? cur.error : null;
  const retry = () => {
    setStore((s) => {
      const n = { ...s };
      delete n[key];
      return n;
    });
    load(key, from, to);
  };

  // ───────── biaya iklan (opsional, diisi manual dari Ads Manager; disimpan di browser ini per periode)
  const [spend, setSpend] = useState<Record<string, number>>({});
  useEffect(() => {
    try {
      setSpend(JSON.parse(localStorage.getItem("lt_spend") || "{}"));
    } catch {}
  }, []);
  const cost = spend[key] ?? 0;
  const setCost = (v: number) =>
    setSpend((s) => {
      const n = { ...s };
      if (v > 0) n[key] = v;
      else delete n[key];
      try {
        localStorage.setItem("lt_spend", JSON.stringify(n));
      } catch {}
      return n;
    });

  // ───────── chat di periode ini (lead baru saja, sama dengan "Unit paling ditanyakan")
  const chMap = useMemo(() => Object.fromEntries(channels.map((c) => [c.key, c])) as Record<string, ChannelInfo>, [channels]);
  const chats = useMemo(() => evs.filter((e) => !e.re && e.day >= from && e.day <= to), [evs, from, to]);
  const byCh = useMemo(() => {
    const m: Record<string, number> = {};
    for (const e of chats) m[e.lead.channel] = (m[e.lead.channel] ?? 0) + 1;
    return m;
  }, [chats]);
  const hasWa = !!chMap.wa;
  const waChats = byCh.wa ?? 0;

  const match = useMemo(() => {
    if (!web) return null;
    const idx = unitIndex(web.cars);
    const fam = new Map<string, Count>();
    const other = new Map<string, Count & { label: string }>();
    let withUnit = 0;
    for (const e of chats) {
      const u = e.lead.unit;
      if (!u) continue;
      withUnit++;
      const m = matchUnit(u, idx);
      if ("family" in m) add(fam, m.family, e.lead.channel, e.lead.key);
      else {
        const prev = other.get(m.other);
        add(other as Map<string, Count>, m.other, e.lead.channel, e.lead.key);
        const row = other.get(m.other)!;
        row.label = prev && prev.label.length <= m.label.length ? prev.label : m.label;
      }
    }
    return { fam, other: [...other.values()].sort((a, b) => b.n - a.n || a.label.localeCompare(b.label)), withUnit };
  }, [web, chats]);

  // ───────── tabel per mobil (model)
  const [sort, setSort] = useState<Sort>("chats");
  const [all, setAll] = useState(false);
  const rows: Row[] = useMemo(() => {
    if (!web || !match) return [];
    const wf = new Map(web.families.map((f) => [f.key, f]));
    const list = web.catalog.map((f) => {
      const w = wf.get(f.key);
      const c = match.fam.get(f.key);
      const years = [...new Set(f.units.map((u) => u.year))].join(", ");
      const st = f.units.map((u) => u.status);
      const status = st.every((s) => s === "sold") ? "Terjual" : st.every((s) => s !== "ready") ? "Booking" : null;
      return {
        key: f.key,
        name: f.name,
        sub: `${f.category ?? "Tanpa kategori"} · ${f.units.length > 1 ? `${f.units.length} unit, ` : ""}${years}`,
        status,
        viewers: w?.viewers ?? 0,
        wa: w?.wa ?? 0,
        n: c?.n ?? 0,
        byCh: c?.byCh ?? {},
        keys: c?.keys ?? [],
      };
    });
    const val = (r: Row) => (sort === "rate" ? (r.viewers ? r.wa / r.viewers : -1) : sort === "chats" ? r.n : r[sort]);
    return list.sort((a, b) => val(b) - val(a) || b.n - a.n || b.wa - a.wa || a.name.localeCompare(b.name));
  }, [web, match, sort]);
  const maxChat = Math.max(1, ...rows.map((r) => r.n));

  // ───────── per kategori (ad set)
  const cats = useMemo(() => {
    if (!web || !match) return [];
    const famCat = new Map(web.catalog.map((f) => [f.key, f.category ?? "-"]));
    const chat = new Map<string, Count>();
    for (const [k, c] of match.fam) {
      const cat = famCat.get(k) ?? "-";
      const t = chat.get(cat) ?? { n: 0, byCh: {}, keys: [] };
      t.n += c.n;
      t.keys.push(...c.keys);
      chat.set(cat, t);
    }
    const wc = new Map(web.categories.map((c) => [c.name, c]));
    const names = [...CATS, ...(wc.has("-") || chat.has("-") ? ["-"] : [])];
    return names.map((name) => ({ name, viewers: wc.get(name)?.viewers ?? 0, wa: wc.get(name)?.wa ?? 0, n: chat.get(name)?.n ?? 0, keys: chat.get(name)?.keys ?? [] }));
  }, [web, match]);
  const catChats = cats.reduce((s, c) => s + c.n, 0);

  // ───────── per hari: orang klik WA (website) vs chat WA masuk
  const daily = useMemo(() => {
    const waBy = new Map((web?.daily ?? []).map((d) => [d.day, d.wa]));
    const chatBy = new Map<string, number>();
    for (const e of chats) if (!hasWa || e.lead.channel === "wa") chatBy.set(e.day, (chatBy.get(e.day) ?? 0) + 1);
    return dayRange(from, to).map((d) => ({ day: d, a: waBy.get(d) ?? 0, b: chatBy.get(d) ?? 0 }));
  }, [web, chats, from, to, hasWa]);

  // ───────── lokasi orang yang klik WA
  const geo = useMemo(() => {
    if (!web) return null;
    const top = web.regions.filter((r) => r.wa > 0).slice(0, 6);
    const rest = Math.max(0, web.geoWa - top.reduce((s, r) => s + r.wa, 0));
    const name = (c: string) => (c === "XX" ? "Luar negeri" : (PROVINCE[c] ?? c));
    return {
      rows: [...top.map((r) => ({ name: name(r.code), wa: r.wa, rest: false })), ...(rest > 0 ? [{ name: "Provinsi lain", wa: rest, rest: true }] : [])],
      total: web.geoWa,
      cities: web.cities.filter((c) => c.wa > 0).slice(0, 8),
    };
  }, [web]);

  const t = web?.totals;
  const chatLabel = hasWa ? "Chat WhatsApp" : "Chat";
  const chatN = hasWa ? waChats : chats.length;
  // rasio klik → chat hanya untuk hari yang tercatat di website (chat sebelum itu tidak punya klik pembanding)
  const before = !!web?.since && from < web.since;
  const ratioChats = before ? chats.filter((e) => e.day >= web!.since! && (!hasWa || e.lead.channel === "wa")).length : chatN;
  const since = before ? ` (sejak ${fmtDay(web!.since!)})` : "";

  // ───────── ekspor
  function summary() {
    const L: string[] = [];
    L.push(`Laporan leads MS Garage · ${rangeText(from, to)}`);
    L.push(`Chat masuk: ${fmt(chats.length)} (${channels.map((c) => `${c.label} ${fmt(byCh[c.key] ?? 0)}`).join(" · ")})`);
    if (t) {
      L.push(`Website: ${fmt(t.visitors)} pengunjung (${fmt(t.meta)} dari iklan Meta), ${fmt(t.viewers)} melihat mobil, ${fmt(t.wa)} klik WhatsApp${before ? ` (data website baru tercatat sejak ${fmtDay(web!.since!)})` : ""}`);
      if (hasWa) L.push(`Klik WhatsApp → chat WhatsApp: ${per100(ratioChats, t.wa)} chat per 100 klik${since}`);
    }
    if (cost > 0) {
      const parts = [`Biaya iklan ${rupiah(cost)}`];
      if (t?.wa) parts.push(`per klik WA ${rupiah(cost / t.wa)}`);
      if (hasWa && waChats) parts.push(`per chat WA ${rupiah(cost / waChats)}`);
      if (chats.length) parts.push(`per chat (semua) ${rupiah(cost / chats.length)}`);
      L.push(parts.join(" · "));
    }
    const top = rows.filter((r) => r.n > 0).sort((a, b) => b.n - a.n).slice(0, 5);
    if (top.length) L.push(`Mobil paling banyak ditanyakan: ${top.map((r) => `${r.name} (${r.n})`).join(", ")}`);
    if (cats.some((c) => c.n || c.wa)) L.push(`Per kategori (chat / klik WA): ${cats.filter((c) => c.name !== "-").map((c) => `${c.name} ${c.n}/${c.wa}`).join(", ")}`);
    if (geo && geo.total) L.push(`Asal yang klik WhatsApp (perkiraan IP): ${geo.rows.slice(0, 4).map((r) => `${r.name} ${pctText(r.wa, geo.total)}`).join(", ")}`);
    if (match?.other.length) L.push(`Ditanyakan di luar stok: ${match.other.slice(0, 6).map((o) => `${o.label} (${o.n})`).join(", ")}`);
    L.push(...dataNotes);
    return L.join("\n");
  }
  async function copySummary() {
    try {
      await navigator.clipboard.writeText(summary());
      toast("Ringkasan disalin — tinggal tempel di WhatsApp / laporan");
    } catch {
      toast("Gagal menyalin; izinkan akses clipboard di browser");
    }
  }
  function exportCsv() {
    const head = ["Mobil", "Kategori & unit", "Status", "Dilihat (orang)", "Klik WA (orang)", "% klik", "Chat masuk", ...channels.map((c) => c.label)];
    const body = rows.map((r) => [r.name, r.sub, r.status ?? "Ready", r.viewers, r.wa, pctText(r.wa, r.viewers), r.n, ...channels.map((c) => r.byCh[c.key] ?? 0)]);
    const other = (match?.other ?? []).map((o) => [o.label, "Tidak ada di katalog", "", "", "", "", o.n, ...channels.map((c) => o.byCh[c.key] ?? 0)]);
    download(`analisa-mobil_${from}_${to}.csv`, [head, ...body, ...other]);
  }

  const shown = all ? rows : rows.slice(0, ROWS);
  const sortBtn = (k: Sort, label: string) => (
    <button type="button" className={cx("an-sort", sort === k && "on")} onClick={() => setSort(k)} aria-label={`Urutkan menurut ${label}`}>
      {label}
      {sort === k && <Icon name="chevD" size={12} />}
    </button>
  );

  return (
    <div className="stackv an">
      <div className="an-tools">
        <p>
          Chat <b>asli</b> dari inbox (extension) disandingkan dengan data website untuk <b>{rangeText(from, to)}</b>. Website menghitung <b>orang</b>, klik ganda / tidak sengaja tidak dihitung.
        </p>
        <div className="row2">
          {!cur && <span className="chip">Memuat data website…</span>}
          <button className="btn sm" onClick={copySummary} disabled={!web}>
            <Icon name="copy" size={14} />
            Salin ringkasan
          </button>
          <button className="btn sm" onClick={exportCsv} disabled={!web}>
            <Icon name="download" size={14} />
            CSV per mobil
          </button>
        </div>
      </div>
      {webErr && (
        <div className="banner warn">
          <span className="bi">
            <Icon name="alert" size={16} />
          </span>
          <div className="bt">
            <b>Data website belum bisa dibaca:</b> {webErr}{" "}
            <button className="linkbtn" onClick={retry}>
              Coba lagi
            </button>
          </div>
        </div>
      )}
      {before && (
        <div className="banner">
          <span className="bi">
            <Icon name="alert" size={16} />
          </span>
          <div className="bt">Website mulai mencatat pengunjung {fmtDay(web!.since!, "medium")}; sebelum itu angka website kosong, sedangkan chat tetap terhitung.</div>
        </div>
      )}

      {/* ───────── funnel */}
      <div className="card">
        <div className="card-h">
          <div>
            <h3>Dari iklan sampai chat masuk</h3>
            <p>Orang unik di website (landing page) → chat yang benar-benar masuk ke inbox</p>
          </div>
          <Icon name="ad" size={18} />
        </div>
        <div className="card-b">
          <div className="funnel">
            <Step label="Pengunjung website" value={t?.visitors} base={t?.visitors} sub={t ? `${fmt(t.meta)} dari iklan Meta` : ""} />
            <Step label="Melihat mobil" value={t?.viewers} base={t?.visitors} sub={t ? `${pctText(t.viewers, t.visitors)} dari pengunjung` : ""} />
            <Step label="Klik WhatsApp" value={t?.wa} base={t?.visitors} sub={t ? `${pctText(t.wa, t.viewers)} dari yang melihat mobil` : ""} />
            <Step
              label={`${chatLabel} masuk`}
              value={chatN}
              base={t?.visitors}
              color={chMap.wa?.color}
              sub={t ? `${per100(ratioChats, t.wa)} per 100 klik WhatsApp${since}` : ""}
            />
          </div>
          {t && t.wa > 0 && hasWa && (
            <div className="an-callout">
              <Icon name="sparkle" size={15} />
              <div>
                Dari <b>100 orang</b> yang menekan WhatsApp di website, sekitar <b>{per100(ratioChats, t.wa)}</b> benar-benar mengirim chat{since}. &quot;Website Contacts&quot; di Ads Manager
                menghitung <b>klik</b>, jadi angkanya jauh di atas chat yang masuk — pakai angka chat untuk menilai iklan.
                {t.junk > 0 && <> {fmt(t.junk)} klik ganda / tidak sengaja sudah dibuang.</>}
              </div>
            </div>
          )}
          <div className="an-spend">
            <label htmlFor="an-cost">Biaya iklan periode ini</label>
            <span className="an-rp">
              Rp
              <input
                id="an-cost"
                className="inp"
                inputMode="numeric"
                placeholder="dari Ads Manager"
                value={cost ? cost.toLocaleString("id-ID") : ""}
                onChange={(e) => setCost(Number(e.target.value.replace(/\D/g, "").slice(0, 13)) || 0)}
              />
            </span>
            {cost > 0 ? (
              <span className="an-costs">
                {t && t.wa > 0 && (
                  <span>
                    per klik WA <b>{rupiah(cost / t.wa)}</b>
                  </span>
                )}
                {hasWa && waChats > 0 && (
                  <span>
                    per chat WA <b>{rupiah(cost / waChats)}</b>
                  </span>
                )}
                {chats.length > 0 && (
                  <span>
                    per chat (semua channel) <b>{rupiah(cost / chats.length)}</b>
                  </span>
                )}
              </span>
            ) : (
              <span className="muted">Isi untuk menghitung biaya per chat asli (tersimpan di browser ini).</span>
            )}
          </div>
        </div>
      </div>

      {/* ───────── per hari + sumber chat */}
      <div className="an-grid">
        <div className="card">
          <div className="card-h">
            <div>
              <h3>Klik WhatsApp vs chat masuk per hari</h3>
              <p>Klik naik tapi chat tidak ikut naik = banyak klik yang tidak jadi chat</p>
            </div>
            <div className="legend">
              <span>
                <i style={{ background: "var(--ink-2)" }} />
                Klik WhatsApp (orang)
              </span>
              <span>
                <i style={{ background: chMap.wa?.color ?? "var(--ink)" }} />
                {chatLabel} masuk
              </span>
            </div>
          </div>
          <div className="card-b">
            {web ? (
              <PairChart data={daily} aLabel="Klik WhatsApp" bLabel={`${chatLabel} masuk`} bColor={chMap.wa?.color ?? "#141414"} />
            ) : (
              <div className="an-ph" />
            )}
          </div>
        </div>
        <div className="card">
          <div className="card-h">
            <div>
              <h3>Sumber chat</h3>
              <p>Dari mana orang mengirim pesan</p>
            </div>
            <Icon name="users" size={18} />
          </div>
          <div className="card-b">
            <Donut parts={channels.map((c) => ({ key: c.key, label: c.label, color: c.color, value: byCh[c.key] ?? 0 }))} total={chats.length} />
            {match && chats.length > 0 && (
              <p className="an-note">
                Mobil yang ditanyakan terbaca di <b>{pctText(match.withUnit, chats.length)}</b> chat ({fmt(match.withUnit)} dari {fmt(chats.length)}); sisanya tidak menyebut unit.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* ───────── per mobil */}
      <div className="card">
        <div className="card-h">
          <div>
            <h3>Mobil paling diminati</h3>
            <p>Per model: berapa orang melihat di katalog, menekan WhatsApp, dan berapa chat yang masuk menanyakannya</p>
          </div>
          <Icon name="car" size={18} />
        </div>
        <div className="card-b" style={{ paddingTop: 8 }}>
          {!web ? (
            <div className="an-ph tall" />
          ) : (
            <>
              <div className="tbl-wrap">
                <table className="tbl an-tbl">
                  <thead>
                    <tr>
                      <th>Mobil</th>
                      <th className="r" aria-sort={sort === "viewers" ? "descending" : undefined}>
                        {sortBtn("viewers", "Dilihat")}
                      </th>
                      <th className="r" aria-sort={sort === "wa" ? "descending" : undefined}>
                        {sortBtn("wa", "Klik WA")}
                      </th>
                      <th className="r an-opt" aria-sort={sort === "rate" ? "descending" : undefined}>
                        {sortBtn("rate", "% klik")}
                      </th>
                      <th aria-sort={sort === "chats" ? "descending" : undefined}>{sortBtn("chats", "Chat masuk")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((r) => (
                      <tr key={r.key}>
                        <td className="an-name">
                          <b>
                            {r.name}
                            {r.status && <span className={cx("chip", r.status === "Terjual" ? "bad" : "warn")}>{r.status}</span>}
                          </b>
                          <small>{r.sub}</small>
                        </td>
                        <td className="r">{r.viewers ? fmt(r.viewers) : <span className="zero">0</span>}</td>
                        <td className="r">{r.wa ? fmt(r.wa) : <span className="zero">0</span>}</td>
                        <td className="r an-opt">{r.viewers ? pctText(r.wa, r.viewers) : <span className="zero">–</span>}</td>
                        <td>
                          <div className="an-chat">
                            {r.n ? (
                              <button className="cell" onClick={() => onOpenKeys(r.name, r.keys)} title="Lihat chat-nya">
                                <b>{fmt(r.n)}</b>
                              </button>
                            ) : (
                              <span className="zero">0</span>
                            )}
                            <Mini byCh={r.byCh} channels={channels} n={r.n} max={maxChat} />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {rows.length > ROWS && (
                <button className="btn ghost sm an-more" onClick={() => setAll((x) => !x)}>
                  {all ? "Tampilkan 10 teratas" : `Tampilkan semua (${rows.length} model)`}
                  <Icon name="chevD" size={13} />
                </button>
              )}
              <p className="an-note">
                <b>Dilihat</b> &amp; <b>Klik WA</b> = orang di website. <b>% klik</b> = yang menekan WhatsApp dari yang melihat. <b>Chat masuk</b> = chat asli yang menyebut mobil ini
                (dari isi pesan / judul iklan OLX), warnanya per channel; klik angkanya untuk melihat chat-nya.
              </p>
            </>
          )}
        </div>
      </div>

      {/* ───────── kategori + lokasi */}
      <div className="grid2">
        <div className="card">
          <div className="card-h">
            <div>
              <h3>Per kategori</h3>
              <p>Bandingkan dengan ad set SUV / MPV / Sedan</p>
            </div>
            <Icon name="board" size={18} />
          </div>
          <div className="card-b" style={{ paddingTop: 8 }}>
            {!web ? (
              <div className="an-ph" />
            ) : (
              <>
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Kategori</th>
                      <th className="r">Dilihat</th>
                      <th className="r">Klik WA</th>
                      <th className="r">Chat</th>
                      <th className="r">Porsi chat</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cats.map((c) => (
                      <tr key={c.name}>
                        <td>
                          <b>{c.name === "-" ? "Tanpa kategori" : c.name}</b>
                        </td>
                        <td className="r">{fmt(c.viewers)}</td>
                        <td className="r">{fmt(c.wa)}</td>
                        <td className="r">
                          {c.n ? (
                            <button className="cell" onClick={() => onOpenKeys(c.name === "-" ? "Tanpa kategori" : c.name, c.keys)}>
                              {fmt(c.n)}
                            </button>
                          ) : (
                            <span className="zero">0</span>
                          )}
                        </td>
                        <td className="r">
                          <span className="tot-bar" style={{ width: Math.round((c.n / Math.max(1, catChats)) * 44) }} />
                          {pctText(c.n, catChats)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="an-note">Kategori mengikuti pengaturan di Katalog; chat dihitung dari mobil yang tercocokkan di tabel atas.</p>
              </>
            )}
          </div>
        </div>
        <div className="card">
          <div className="card-h">
            <div>
              <h3>Asal orang yang klik WhatsApp</h3>
              <p>Perkiraan lokasi dari website{geo ? ` · ${fmt(geo.total)} orang` : ""}</p>
            </div>
            <Icon name="eye" size={18} />
          </div>
          <div className="card-b">
            {!geo ? (
              <div className="an-ph" />
            ) : !geo.total ? (
              <div className="muted">Belum ada klik WhatsApp dengan lokasi di periode ini.</div>
            ) : (
              <>
                {geo.rows.map((r) => (
                  <div className={cx("hbar an-hbar", r.rest && "rest")} key={r.name}>
                    <span className="lab">{r.name}</span>
                    <span className="track">
                      <i style={{ width: `${Math.max(2, Math.round((r.wa / Math.max(1, geo.total)) * 100))}%` }} />
                    </span>
                    <span className="v">
                      {fmt(r.wa)} <small>{pctText(r.wa, geo.total)}</small>
                    </span>
                  </div>
                ))}
                {geo.cities.length > 0 && (
                  <div className="an-chips">
                    <span className="muted">Kota teratas:</span>
                    {geo.cities.map((c) => (
                      <span className="chip line" key={`${c.name}-${c.region}`}>
                        {c.name} <b>{fmt(c.wa)}</b>
                      </span>
                    ))}
                  </div>
                )}
                <p className="an-note">
                  WhatsApp &amp; Instagram tidak memberi lokasi pengirim chat, jadi ini lokasi orang yang menekan WhatsApp di website, ditebak dari alamat IP (operator seluler sering
                  terbaca di kota lain). Untuk lokasi pasti per iklan: Ads Manager → Breakdown → Region.
                  {web?.geoSince && from < web.geoSince ? ` Lokasi tercatat sejak ${fmtDay(web.geoSince, "medium")}.` : ""}
                </p>
              </>
            )}
          </div>
        </div>
      </div>

      {/* ───────── permintaan di luar stok */}
      {match && match.other.length > 0 && (
        <div className="card">
          <div className="card-h">
            <div>
              <h3>Ditanyakan, tapi tidak ada di katalog</h3>
              <p>Unit yang disebut di chat namun tidak ada di stok saat ini (sudah terjual / dicari pembeli) — bahan pertimbangan cari unit</p>
            </div>
            <Icon name="search" size={18} />
          </div>
          <div className="card-b">
            <div className="an-chips">
              {match.other.map((o) => (
                <button className="chip line an-ask" key={o.label} onClick={() => onOpenKeys(o.label, o.keys)} title="Lihat chat-nya">
                  {o.label} <b>{fmt(o.n)}</b>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Step({ label, value, base, sub, color }: { label: string; value: number | undefined; base: number | undefined; sub: string; color?: string }) {
  const w = value != null && base ? Math.max(1.5, (value / base) * 100) : 0;
  return (
    <div className="fn-step">
      <span className="fn-l">{label}</span>
      <b className="fn-v">{value == null ? "…" : fmt(value)}</b>
      <span className="fn-bar">
        <i style={{ width: `${w}%`, background: color }} />
      </span>
      <span className="fn-s">{sub || " "}</span>
    </div>
  );
}

/** Batang kecil bertumpuk per channel; panjang sebanding dengan jumlah chat. */
function Mini({ byCh, channels, n, max }: { byCh: Record<string, number>; channels: ChannelInfo[]; n: number; max: number }) {
  if (!n) return null;
  const parts = channels.filter((c) => byCh[c.key]);
  return (
    <span className="an-mini" style={{ width: `${Math.max(6, (n / max) * 100)}%` }} title={parts.map((c) => `${c.label} ${byCh[c.key]}`).join(" · ")}>
      {parts.map((c) => (
        <i key={c.key} style={{ flex: byCh[c.key], background: c.color }} />
      ))}
    </span>
  );
}

function Donut({ parts, total }: { parts: { key: string; label: string; color: string; value: number }[]; total: number }) {
  const S = 132;
  const R = 50;
  const SW = 18;
  const C = 2 * Math.PI * R;
  const live = parts.filter((p) => p.value > 0);
  const gap = live.length > 1 ? 2 : 0;
  let acc = 0;
  return (
    <div className="an-donut">
      <svg width={S} height={S} viewBox={`0 0 ${S} ${S}`} role="img" aria-label={`Sumber chat: ${parts.map((p) => `${p.label} ${p.value}`).join(", ")}`}>
        <circle cx={S / 2} cy={S / 2} r={R} fill="none" stroke="var(--fill-2)" strokeWidth={SW} />
        {total > 0 &&
          live.map((p) => {
            const len = (p.value / total) * C;
            const el = (
              <circle
                key={p.key}
                cx={S / 2}
                cy={S / 2}
                r={R}
                fill="none"
                stroke={p.color}
                strokeWidth={SW}
                strokeDasharray={`${Math.max(0.5, len - gap)} ${C}`}
                strokeDashoffset={-acc}
                transform={`rotate(-90 ${S / 2} ${S / 2})`}
              >
                <title>{`${p.label}: ${p.value} chat (${Math.round((p.value / total) * 100)}%)`}</title>
              </circle>
            );
            acc += len;
            return el;
          })}
        <text x={S / 2} y={S / 2 + 2} textAnchor="middle" className="an-dv">
          {fmt(total)}
        </text>
        <text x={S / 2} y={S / 2 + 19} textAnchor="middle" className="an-dl">
          chat
        </text>
      </svg>
      <div className="an-leg">
        {parts.map((p) => (
          <div key={p.key}>
            <i style={{ background: p.color }} />
            <span>{p.label}</span>
            <b>{fmt(p.value)}</b>
            <small>{pctText(p.value, total)}</small>
          </div>
        ))}
      </div>
    </div>
  );
}

function niceStep(raw: number) {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1e-9))));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}

/** Dua garis pada satu sumbu (keduanya jumlah orang/chat per hari), dengan garis bantu & keterangan saat disentuh. */
function PairChart({ data, aLabel, bLabel, bColor }: { data: { day: string; a: number; b: number }[]; aLabel: string; bLabel: string; bColor: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(0);
  const [hot, setHot] = useState<number | null>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const width = Math.max(280, W || 640);
  const H = 214;
  const padL = 34;
  const padR = 34;
  const padT = 14;
  const padB = 26;
  const n = data.length;
  const plotW = width - padL - padR;
  const plotH = H - padT - padB;
  const x = (i: number) => (n === 1 ? padL + plotW / 2 : padL + (i / (n - 1)) * plotW);
  const maxV = Math.max(1, ...data.map((d) => Math.max(d.a, d.b)));
  const step = Math.max(1, niceStep(maxV / 4));
  const yMax = Math.ceil(maxV / step) * step;
  const y = (v: number) => padT + plotH - (v / yMax) * plotH;
  const ticks: number[] = [];
  for (let v = 0; v <= yMax + 1e-9; v += step) ticks.push(v);
  const path = (k: "a" | "b") => data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(d[k]).toFixed(1)}`).join(" ");
  const labelEvery = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(plotW / 52))));
  const band = n === 1 ? plotW : plotW / (n - 1);
  const h = hot != null ? data[hot] : null;
  const last = data[n - 1];
  const A = "#5d5c57";
  return (
    <div className="chart" ref={host} onMouseLeave={() => setHot(null)}>
      {W > 0 && (
        <svg width={width} height={H} role="img" aria-label={`${aLabel} dan ${bLabel} per hari`}>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={padL} x2={width - padR} y1={y(v)} y2={y(v)} stroke={v === 0 ? "#dedcd5" : "#efede8"} strokeWidth={1} />
              <text x={padL - 8} y={y(v) + 4} textAnchor="end">
                {fmt(v)}
              </text>
            </g>
          ))}
          {data.map((d, i) =>
            i % labelEvery === 0 || i === n - 1 ? (
              <text key={d.day} x={x(i)} y={H - 8} textAnchor={n === 1 ? "middle" : i === 0 ? "start" : i === n - 1 ? "end" : "middle"}>
                {i === 0 || +d.day.slice(8) === 1 || n <= 10 ? fmtDay(d.day) : String(+d.day.slice(8))}
              </text>
            ) : null,
          )}
          {h && hot != null && <line x1={x(hot)} x2={x(hot)} y1={padT} y2={padT + plotH} stroke="#d6d4cd" strokeWidth={1} />}
          {n > 1 && (
            <>
              <path d={path("a")} fill="none" stroke={A} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              <path d={path("b")} fill="none" stroke={bColor} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            </>
          )}
          {(n === 1 ? [0] : hot != null ? [hot] : [n - 1]).map((i) => (
            <g key={i}>
              <circle cx={x(i)} cy={y(data[i].a)} r={4} fill={A} stroke="#fff" strokeWidth={2} />
              <circle cx={x(i)} cy={y(data[i].b)} r={4} fill={bColor} stroke="#fff" strokeWidth={2} />
            </g>
          ))}
          {hot == null && last && (
            <>
              <text className="cap" x={x(n - 1) + 8} y={y(last.a) + 4} textAnchor="start">
                {fmt(last.a)}
              </text>
              {Math.abs(y(last.a) - y(last.b)) > 12 && (
                <text className="cap" x={x(n - 1) + 8} y={y(last.b) + 4} textAnchor="start">
                  {fmt(last.b)}
                </text>
              )}
            </>
          )}
          {data.map((d, i) => (
            <rect
              key={d.day}
              className="hit"
              style={{ fill: "transparent" }}
              x={Math.max(padL - band / 2, x(i) - band / 2)}
              y={padT}
              width={band}
              height={plotH}
              tabIndex={0}
              aria-label={`${fmtDay(d.day, "long")}: ${aLabel} ${d.a}, ${bLabel} ${d.b}`}
              onMouseEnter={() => setHot(i)}
              onFocus={() => setHot(i)}
              onBlur={() => setHot(null)}
            />
          ))}
        </svg>
      )}
      {h && hot != null && (
        <div
          className="tip"
          style={
            x(hot) > width / 2
              ? { left: x(hot) - 14, top: padT + plotH / 2, transform: "translate(-100%, -50%)" }
              : { left: x(hot) + 14, top: padT + plotH / 2, transform: "translate(0, -50%)" }
          }
        >
          <h4>{fmtDay(h.day, "long")}</h4>
          <div className="r">
            <span>
              <i style={{ background: A }} />
              {aLabel}
            </span>
            <b>{fmt(h.a)}</b>
          </div>
          <div className="r">
            <span>
              <i style={{ background: bColor }} />
              {bLabel}
            </span>
            <b>{fmt(h.b)}</b>
          </div>
          <div className="note">{h.a ? `${per100(h.b, h.a)} chat per 100 klik` : "Tidak ada klik WhatsApp"}</div>
        </div>
      )}
    </div>
  );
}
