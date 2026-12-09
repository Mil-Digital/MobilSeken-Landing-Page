"use client";

// Tab Pengaturan: semua pengaturan extension MS Leads Tracker, diubah dari website.
// Dibaca/disimpan ke extension di Chrome ini lewat pesan getSettings / saveSettings (extension ≥ 1.2.0).
// Rahasia (API key ManyChat, kode rahasia Sheets) tidak pernah dikirim balik: kolom kosong = tidak diubah.

import { useCallback, useEffect, useState } from "react";
import { fmt, fmtDateTime } from "@/lib/leads/model";
import {
  EXT_MIN,
  extSend,
  versionAtLeast,
  type ExtSettings,
  type ExtSettingsRes,
  type ExtStatus,
} from "./extension";
import { Icon } from "./icons";

const CHANNELS: { key: string; label: string; note: React.ReactNode }[] = [
  { key: "wa", label: "WhatsApp", note: "Dari ManyChat (filter WhatsApp)" },
  {
    key: "ig",
    label: "Instagram",
    note: "Meta Business Suite · tab Instagram",
  },
  {
    key: "fb",
    label: "Messenger",
    note: "Meta Business Suite · tab Messenger",
  },
  { key: "olx", label: "OLX", note: "Chat pembeli di OLX" },
  {
    key: "mc_ig",
    label: "IG via ManyChat",
    note: (
      <>
        Instagram lewat ManyChat — <b>jangan</b> aktifkan bersama Instagram
        (Meta), nanti dobel
      </>
    ),
  },
  { key: "mc_tt", label: "TikTok", note: "TikTok lewat ManyChat" },
];

const DEMO: ExtSettings = {
  timezone: "Asia/Jakarta",
  channels: {
    wa: true,
    ig: true,
    fb: true,
    olx: true,
    mc_ig: false,
    mc_tt: false,
  },
  sources: {
    manychat: {
      enabled: true,
      url: "https://app.manychat.com/…/chat",
      apiKeySet: true,
      allStatuses: true,
    },
    meta: {
      enabled: true,
      url: "https://business.facebook.com/latest/inbox/all/?asset_id=…",
      detectAds: true,
    },
    olx: {
      enabled: true,
      url: "https://www.olx.co.id/nf/chat",
      sellingOnly: true,
    },
  },
  lookbackDays: 14,
  autoSync: { enabled: true, minutes: 60, startHour: 7, endHour: 22 },
  reengageDays: 0,
  excludeNames: [],
  passive: true,
  showPill: true,
  sheets: { url: "", secretSet: false, auto: true },
  web: {
    url: "https://mobil-seken-landing-page.vercel.app",
    auto: true,
    paired: true,
  },
};

type Res = { ok: boolean; error?: string; [k: string]: unknown };
const p2 = (n: number) => String(n).padStart(2, "0");

export function SettingsTab({
  ext,
  demo,
  tz,
  toast,
  onPair,
  pairing,
  onPushed,
}: {
  ext: ExtStatus | null | undefined;
  demo: boolean;
  tz: string;
  toast: (m: string) => void;
  onPair: () => void;
  pairing: boolean;
  onPushed: () => void;
}) {
  const extOk = !!ext && ext.ok !== false;
  const modern = extOk && versionAtLeast(ext!.version, EXT_MIN);
  const [data, setData] = useState<ExtSettingsRes | null>(null);
  const [draft, setDraft] = useState<ExtSettings | null>(null);
  const [apiKey, setApiKey] = useState<string | null>(null); // null = tidak diubah
  const [secret, setSecret] = useState<string | null>(null);
  const [res, setRes] = useState<
    Record<string, { ok: boolean; text: string } | undefined>
  >({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (demo) {
      const d: ExtSettingsRes = {
        ok: true,
        settings: DEMO,
        leads: 1234,
        meta: {},
      };
      setData(d);
      setDraft(structuredClone(d.settings));
      return;
    }
    if (!modern) return;
    const r = await extSend<ExtSettingsRes>({ type: "getSettings" }, 5000);
    if (r && r.ok) {
      setData(r);
      setDraft(structuredClone(r.settings));
      setApiKey(null);
      setSecret(null);
    } else
      setData({
        ok: false,
        error: r?.error || "Extension tidak merespons",
        settings: DEMO,
        leads: 0,
      });
  }, [demo, modern]);
  useEffect(() => {
    void load();
  }, [load]);

  const say = (k: string, ok: boolean, text: string) =>
    setRes((x) => ({ ...x, [k]: { ok, text } }));
  async function run(
    k: string,
    msg: Record<string, unknown>,
    timeout = 30_000,
  ) {
    if (demo) return say(k, true, "Mode contoh — tidak dijalankan");
    setBusy(k);
    const r = await extSend<Res>(msg, timeout);
    setBusy(null);
    return r;
  }

  if (!demo && !extOk) {
    return (
      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-b">
          <div className="empty">
            <b>Extension tidak terdeteksi di browser ini</b>
            Pengaturan disimpan di extension MS Leads Tracker, jadi hanya bisa
            diubah dari Chrome yang memasangnya.
          </div>
        </div>
      </div>
    );
  }
  if (!demo && !modern) {
    return (
      <div className="banner warn" style={{ marginTop: 16 }}>
        <span className="bi">
          <Icon name="alert" size={16} />
        </span>
        <div className="bt">
          <b>Extension perlu diperbarui.</b> Versi terpasang {ext!.version};
          pengaturan dari website butuh versi {EXT_MIN}. Buka{" "}
          <code>chrome://extensions</code> lalu klik reload pada MS Leads
          Tracker.
        </div>
      </div>
    );
  }
  if (!data || !draft)
    return (
      <div className="muted" style={{ marginTop: 16 }}>
        Memuat pengaturan extension…
      </div>
    );
  if (!data.ok) {
    return (
      <div className="banner warn" style={{ marginTop: 16 }}>
        <span className="bi">
          <Icon name="alert" size={16} />
        </span>
        <div className="bt">
          <b>Pengaturan tidak bisa dibaca:</b> {data.error}
        </div>
        <button className="btn sm" onClick={load}>
          Coba lagi
        </button>
      </div>
    );
  }

  const s = draft;
  const upd = (fn: (d: ExtSettings) => void) =>
    setDraft((d) => {
      const n = structuredClone(d!);
      fn(n);
      return n;
    });
  const tog = (
    checked: boolean,
    onChange: (v: boolean) => void,
    title: string,
    sub?: React.ReactNode,
  ) => (
    <label className="tog">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="sw" />
      <span>
        <b>{title}</b>
        {sub && <small>{sub}</small>}
      </span>
    </label>
  );
  const resEl = (k: string) => {
    const r = res[k];
    return r ? (
      <span className={`res ${r.ok ? "ok" : "bad"}`}>{r.text}</span>
    ) : null;
  };
  const dirty =
    JSON.stringify(s) !== JSON.stringify(data.settings) ||
    apiKey !== null ||
    secret !== null;

  async function save() {
    if (demo) return toast("Mode contoh — pengaturan tidak disimpan");
    const out = structuredClone(s) as ExtSettings;
    delete out.sources.manychat.apiKeySet;
    delete out.sheets.secretSet;
    if (apiKey !== null) out.sources.manychat.apiKey = apiKey.trim();
    else delete out.sources.manychat.apiKey;
    if (secret !== null) out.sheets.secret = secret.trim();
    else delete out.sheets.secret;
    out.excludeNames = out.excludeNames.map((x) => x.trim()).filter(Boolean);
    setBusy("save");
    const r = await extSend<Res>(
      { type: "saveSettings", settings: out },
      10_000,
    );
    setBusy(null);
    if (!r || !r.ok)
      return say("save", false, r?.error || "Extension tidak merespons");
    say("save", true, "Tersimpan di extension");
    toast("Pengaturan tersimpan");
    await load();
  }

  async function backup() {
    if (demo) return toast("Mode contoh — tidak ada data");
    setBusy("backup");
    const r = await extSend<Res & { data?: unknown }>(
      { type: "exportBackup" },
      60_000,
    );
    setBusy(null);
    if (!r || !r.ok) return toast(r?.error || "Extension tidak merespons");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(r.data, null, 1)], { type: "application/json" }),
    );
    a.download = `ms-leads-backup_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 500);
  }

  const wm = data.meta?.web ?? ext?.web ?? null;
  const sm = data.meta?.sheets ?? null;
  const opt = (v: number | string, lab: string) => (
    <option key={String(v)} value={v}>
      {lab}
    </option>
  );

  return (
    <div style={{ marginTop: 8 }}>
      <div className="set">
        <div>
          <h3>Sambungan website</h3>
          <p className="d">
            Extension di Chrome ini mengirim semua lead ke halaman ini setelah
            setiap sync. Tersambung otomatis saat halaman ini dibuka — tidak
            perlu password.
          </p>
        </div>
        <div className="fields">
          <div className="ext-note">
            <span className={`dot ${s.web.paired ? "ok" : "warn"}`} />
            {s.web.paired ? (
              <>
                Tersambung ke <b>{s.web.url.replace(/^https?:\/\//, "")}</b>
              </>
            ) : (
              "Belum tersambung"
            )}
            {wm && (
              <span className={`res ${wm.ok ? "ok" : "bad"}`}>
                ·{" "}
                {wm.ok
                  ? `terakhir terkirim ${fmtDateTime(wm.at, tz)} (${fmt(wm.stored)} kontak)`
                  : `gagal ${fmtDateTime(wm.at, tz)}: ${wm.error || ""}`}
              </span>
            )}
          </div>
          {tog(
            s.web.auto,
            (v) => upd((d) => (d.web.auto = v)),
            "Kirim otomatis setelah sync",
          )}
          <div className="row2">
            <button
              className="btn sm"
              onClick={onPair}
              disabled={demo || pairing}
            >
              <Icon name="plug" size={14} />
              {pairing ? "Menyambungkan…" : "Sambungkan ulang"}
            </button>
            <button
              className="btn sm"
              disabled={busy === "push"}
              onClick={async () => {
                const r = await run("push", { type: "pushWeb" }, 60_000);
                if (!r)
                  return demo
                    ? undefined
                    : say("push", false, "Extension tidak merespons");
                if (!r.ok) return say("push", false, r.error || "Gagal");
                say(
                  "push",
                  true,
                  `Terkirim · ${fmt(Number(r.stored) || 0)} kontak`,
                );
                onPushed();
              }}
            >
              <Icon name="upload" size={14} />
              {busy === "push" ? "Mengirim…" : "Kirim sekarang"}
            </button>
            {resEl("push")}
          </div>
        </div>
      </div>

      <div className="set">
        <div>
          <h3>Channel yang dicatat</h3>
          <p className="d">
            Pilih leads dari mana saja yang dihitung. Channel yang dimatikan
            tidak dipindai dan tidak dihitung.
          </p>
        </div>
        <div className="fields">
          <div className="chgrid">
            {CHANNELS.map((c) => (
              <div className="chopt" key={c.key}>
                {tog(
                  !!s.channels[c.key],
                  (v) => upd((d) => (d.channels[c.key] = v)),
                  c.label,
                  c.note,
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="set">
        <div>
          <h3>ManyChat</h3>
          <p className="d">
            Sumber WhatsApp. Sync memilih folder <b>All chats</b>, urutan{" "}
            <b>Newest</b>, filter channel, dan status Open + Closed.
          </p>
        </div>
        <div className="fields">
          {tog(
            s.sources.manychat.enabled,
            (v) => upd((d) => (d.sources.manychat.enabled = v)),
            "Aktif",
          )}
          <div className="field">
            <label>Link inbox ManyChat</label>
            <input
              className="inp"
              value={s.sources.manychat.url}
              onChange={(e) =>
                upd((d) => (d.sources.manychat.url = e.target.value))
              }
            />
            <small>Contoh: https://app.manychat.com/fb4875405/chat</small>
          </div>
          {tog(
            s.sources.manychat.allStatuses,
            (v) => upd((d) => (d.sources.manychat.allStatuses = v)),
            "Pindai chat Open dan Closed",
            "Disarankan. Chat yang sudah di-close tetap terhitung sebagai lead.",
          )}
          <div className="field">
            <label>API key ManyChat (opsional, untuk tanggal tepat)</label>
            <div className="row2">
              <input
                className="inp"
                type="password"
                autoComplete="off"
                value={apiKey ?? ""}
                placeholder={
                  s.sources.manychat.apiKeySet
                    ? "•••••••• (tersimpan — isi untuk mengganti)"
                    : "Settings → API → Generate token"
                }
                onChange={(e) => setApiKey(e.target.value)}
                style={{ flex: 1, minWidth: 240 }}
              />
              <button
                className="btn sm"
                disabled={busy === "mc"}
                onClick={async () => {
                  const r = await run("mc", {
                    type: "testManychat",
                    ...(apiKey !== null ? { apiKey } : {}),
                  });
                  if (r)
                    say(
                      "mc",
                      !!r.ok,
                      r.ok
                        ? `Tersambung${r.name ? ` · ${String(r.name)}` : ""}`
                        : r.error || "Gagal",
                    );
                  else if (!demo) say("mc", false, "Extension tidak merespons");
                }}
              >
                Tes
              </button>
              {resEl("mc")}
            </div>
            <small>
              Dengan API key, tanggal lead WhatsApp diambil dari field{" "}
              <b>subscribed</b> (kapan kontak pertama kali chat) dan nomor WA
              ikut tercatat. Hanya membaca, tidak mengirim pesan.
              {data.diag?.manychatApi &&
                ` Terakhir: ${fmt(data.diag.manychatApi.exact ?? 0)} kontak diperbarui${data.diag.manychatApi.error ? ` · ${data.diag.manychatApi.error}` : ""}.`}
              {apiKey === "" &&
                s.sources.manychat.apiKeySet &&
                " Kolom kosong + Simpan = API key dihapus."}
            </small>
          </div>
        </div>
      </div>

      <div className="set">
        <div>
          <h3>Meta Business Suite</h3>
          <p className="d">
            Sumber Messenger & Instagram DM. Sync membuka tab <b>Messenger</b>{" "}
            lalu <b>Instagram</b> di inbox.
          </p>
        </div>
        <div className="fields">
          {tog(
            s.sources.meta.enabled,
            (v) => upd((d) => (d.sources.meta.enabled = v)),
            "Aktif",
          )}
          <div className="field">
            <label>Link inbox Meta Business Suite</label>
            <input
              className="inp"
              value={s.sources.meta.url}
              onChange={(e) =>
                upd((d) => (d.sources.meta.url = e.target.value))
              }
            />
            <small>
              Salin dari address bar saat membuka Inbox (berisi asset_id halaman
              Anda).
            </small>
          </div>
          {tog(
            s.sources.meta.detectAds,
            (v) => upd((d) => (d.sources.meta.detectAds = v)),
            "Tandai lead dari iklan",
            'Memakai filter "Ad replies" untuk menandai lead yang masuk lewat iklan.',
          )}
        </div>
      </div>

      <div className="set">
        <div>
          <h3>OLX</h3>
          <p className="d">
            Chat pembeli di iklan Anda. Judul iklan dicatat sebagai unit yang
            ditanyakan.
          </p>
        </div>
        <div className="fields">
          {tog(
            s.sources.olx.enabled,
            (v) => upd((d) => (d.sources.olx.enabled = v)),
            "Aktif",
          )}
          <div className="field">
            <label>Link chat OLX</label>
            <input
              className="inp"
              value={s.sources.olx.url}
              onChange={(e) => upd((d) => (d.sources.olx.url = e.target.value))}
            />
            <small>
              Gunakan https://www.olx.co.id/nf/chat. Alamat lama /chat sekarang
              404 dan otomatis diganti.
            </small>
          </div>
          {tog(
            s.sources.olx.sellingOnly,
            (v) => upd((d) => (d.sources.olx.sellingOnly = v)),
            "Hanya chat di iklan milik Anda",
            "Chat saat Anda bertanya ke penjual lain tidak dihitung. Satu pembeli = satu lead, walaupun menanyakan beberapa iklan.",
          )}
        </div>
      </div>

      <div className="set">
        <div>
          <h3>Sync otomatis</h3>
          <p className="d">
            Berjalan di tab latar belakang selama Chrome terbuka. Data yang
            terlewat (Chrome tertutup) otomatis dilengkapi saat sync berikutnya.
          </p>
        </div>
        <div className="fields">
          {tog(
            s.autoSync.enabled,
            (v) => upd((d) => (d.autoSync.enabled = v)),
            "Aktifkan auto-sync",
          )}
          <div className="row2" style={{ flexWrap: "wrap" }}>
            <div className="field">
              <label>Interval</label>
              <select
                className="inp"
                value={s.autoSync.minutes}
                onChange={(e) =>
                  upd((d) => (d.autoSync.minutes = +e.target.value))
                }
              >
                {[30, 60, 120, 180, 360].map((v) =>
                  opt(v, `Tiap ${v < 60 ? `${v} menit` : `${v / 60} jam`}`),
                )}
              </select>
            </div>
            <div className="field">
              <label>Mulai jam</label>
              <select
                className="inp"
                value={s.autoSync.startHour}
                onChange={(e) =>
                  upd((d) => (d.autoSync.startHour = +e.target.value))
                }
              >
                {Array.from({ length: 24 }, (_, v) => opt(v, `${p2(v)}.00`))}
              </select>
            </div>
            <div className="field">
              <label>Sampai jam</label>
              <select
                className="inp"
                value={s.autoSync.endHour}
                onChange={(e) =>
                  upd((d) => (d.autoSync.endHour = +e.target.value))
                }
              >
                {Array.from({ length: 24 }, (_, v) =>
                  opt(v + 1, `${p2(v + 1)}.00`),
                )}
              </select>
            </div>
          </div>
          <div className="field">
            <label>Jangkauan mundur saat sync</label>
            <select
              className="inp"
              value={s.lookbackDays}
              onChange={(e) => upd((d) => (d.lookbackDays = +e.target.value))}
              style={{ maxWidth: 260 }}
            >
              {[7, 14, 30, 45, 60].map((v) => opt(v, `${v} hari`))}
            </select>
            <small>
              Sync pertama & celah data diambil mundur sejauh ini. Semakin jauh,
              sync pertama semakin lama.
            </small>
          </div>
        </div>
      </div>

      <div className="set">
        <div>
          <h3>Definisi lead</h3>
          <p className="d">
            Satu kontak dihitung satu kali, pada tanggal kontak itu pertama kali
            chat.
          </p>
        </div>
        <div className="fields">
          <div className="field">
            <label>Kontak lama yang chat lagi</label>
            <select
              className="inp"
              value={s.reengageDays}
              onChange={(e) => upd((d) => (d.reengageDays = +e.target.value))}
              style={{ maxWidth: 320 }}
            >
              {opt(0, "Tidak dihitung lagi")}
              {[14, 30, 60, 90].map((v) =>
                opt(v, `Dihitung lagi bila diam ≥ ${v} hari`),
              )}
            </select>
          </div>
          <div className="field">
            <label>Bukan lead (nama / kata kunci, satu per baris)</label>
            <textarea
              className="inp"
              value={s.excludeNames.join("\n")}
              placeholder="mis. nama tim sales, vendor, admin"
              onChange={(e) =>
                upd((d) => (d.excludeNames = e.target.value.split("\n")))
              }
            />
            <small>
              Kontak yang namanya mengandung kata ini tidak dihitung. Bisa juga
              dikeluarkan satu per satu dari detail lead.
            </small>
          </div>
          <div className="field">
            <label>Zona waktu laporan</label>
            <select
              className="inp"
              value={s.timezone}
              onChange={(e) => upd((d) => (d.timezone = e.target.value))}
              style={{ maxWidth: 320 }}
            >
              {opt("Asia/Jakarta", "WIB (Asia/Jakarta)")}
              {opt("Asia/Makassar", "WITA (Asia/Makassar)")}
              {opt("Asia/Jayapura", "WIT (Asia/Jayapura)")}
            </select>
          </div>
          {tog(
            s.passive,
            (v) => upd((d) => (d.passive = v)),
            "Catat otomatis saat inbox dibuka",
            "Percakapan yang Anda lihat saat bekerja di inbox ikut tercatat (tanpa mengubah filter).",
          )}
          {tog(
            s.showPill,
            (v) => upd((d) => (d.showPill = v)),
            "Tampilkan indikator kecil di halaman inbox",
          )}
        </div>
      </div>

      <div className="set">
        <div>
          <h3>Google Sheets (opsional)</h3>
          <p className="d">
            Kirim rekap harian & daftar lead ke Google Sheet tim setelah setiap
            sync.
          </p>
        </div>
        <div className="fields">
          <div className="field">
            <label>URL Web App (/exec)</label>
            <input
              className="inp"
              value={s.sheets.url}
              placeholder="https://script.google.com/macros/s/…/exec"
              onChange={(e) => upd((d) => (d.sheets.url = e.target.value))}
            />
          </div>
          <div className="field">
            <label>Kode rahasia (opsional)</label>
            <input
              className="inp"
              type="password"
              autoComplete="off"
              value={secret ?? ""}
              placeholder={
                s.sheets.secretSet
                  ? "•••••••• (tersimpan — isi untuk mengganti)"
                  : "sama dengan SECRET di Apps Script"
              }
              onChange={(e) => setSecret(e.target.value)}
            />
          </div>
          {tog(
            s.sheets.auto,
            (v) => upd((d) => (d.sheets.auto = v)),
            "Kirim otomatis setelah sync",
          )}
          <div className="row2">
            <button
              className="btn sm"
              disabled={busy === "sheets" || !s.sheets.url}
              onClick={async () => {
                const r = await run("sheets", { type: "pushSheets" }, 60_000);
                if (r)
                  say("sheets", !!r.ok, r.ok ? "Terkirim" : r.error || "Gagal");
                else if (!demo)
                  say("sheets", false, "Extension tidak merespons");
              }}
            >
              Kirim sekarang
            </button>
            {resEl("sheets") ??
              (sm && (
                <span className={`res ${sm.ok ? "ok" : "bad"}`}>
                  {sm.ok
                    ? `Terakhir terkirim ${fmtDateTime(sm.at, tz)}`
                    : `Gagal: ${sm.error || ""}`}
                </span>
              ))}
          </div>
          {dirty && (
            <small className="muted">
              Simpan pengaturan dulu sebelum mengirim ke Sheets dengan URL baru.
            </small>
          )}
        </div>
      </div>

      <div className="set">
        <div>
          <h3>Data</h3>
          <p className="d">
            Data asli tersimpan di extension (Chrome ini) dan disalin ke
            website. {fmt(data.leads)} kontak tersimpan.
          </p>
        </div>
        <div className="fields">
          <div className="row2">
            <button
              className="btn sm"
              onClick={backup}
              disabled={busy === "backup"}
            >
              <Icon name="download" size={14} />
              {busy === "backup" ? "Menyiapkan…" : "Backup (JSON)"}
            </button>
            <button
              className="btn ghost sm"
              onClick={() =>
                void extSend({ type: "openDashboard", hash: "#/settings" })
              }
              disabled={demo}
            >
              <Icon name="ext" size={14} />
              Mode lanjutan (pulihkan / hapus data)
            </button>
          </div>
          <small>
            Pulihkan dari backup dan hapus semua data sengaja hanya ada di
            extension supaya tidak terpencet dari HP.
          </small>
        </div>
      </div>

      {(dirty || res.save) && (
        <div className="savebar">
          {resEl("save")}
          <span style={{ marginRight: "auto" }} />
          <button
            className="btn"
            disabled={!dirty}
            onClick={() => {
              setDraft(structuredClone(data.settings));
              setApiKey(null);
              setSecret(null);
            }}
          >
            Batal
          </button>
          <button
            className="btn dark"
            onClick={save}
            disabled={!dirty || busy === "save"}
          >
            {busy === "save" ? "Menyimpan…" : "Simpan pengaturan"}
          </button>
        </div>
      )}

      <details className="card" style={{ marginTop: 18 }}>
        <summary
          className="card-h"
          style={{ listStyle: "none", cursor: "pointer" }}
        >
          <div>
            <h3>Panduan</h3>
            <p>Cara kerja, definisi lead, akurasi tanggal, dan tips</p>
          </div>
          <Icon name="help" size={18} />
        </summary>
        <div className="card-b guide">
          <h2>Cara kerja</h2>
          <p>
            Extension MS Leads Tracker di Chrome membaca daftar percakapan di
            inbox yang sudah login: <b>ManyChat</b> (WhatsApp),{" "}
            <b>Meta Business Suite</b> (tab Messenger & Instagram), dan{" "}
            <b>OLX</b> (chat pembeli). Tidak ada pesan yang dikirim. Setelah
            setiap sync, datanya dikirim ke halaman ini.
          </p>
          <ul>
            <li>
              <b>Sync Sekarang</b> membuka jendela inbox di Chrome, memilih
              filter channel yang benar, lalu menggulir daftar dari chat terbaru
              sampai batas tanggal yang perlu dilengkapi.
            </li>
            <li>
              <b>Auto-sync</b> berjalan berkala selama Chrome dengan extension
              menyala.
            </li>
            <li>
              <b>Catat otomatis</b>: setiap kali Anda membuka inbox untuk
              membalas chat, percakapan yang terlihat ikut tercatat.
            </li>
          </ul>
          <h2>Definisi lead</h2>
          <p>
            Satu kontak = satu lead per channel, dihitung pada{" "}
            <b>tanggal kontak itu pertama kali chat</b>, bukan tanggal Anda
            mengecek. Jadi angka per hari tetap benar walau dashboard jarang
            dibuka.
          </p>
          <h2>Akurasi tanggal</h2>
          <ul>
            <li>
              <b>Tepat</b>: waktu dibuat dari data sistem (API ManyChat
              &quot;subscribed&quot;, data thread OLX) atau jam yang tampil di
              inbox.
            </li>
            <li>
              <b>Tanggal pasti</b>: inbox hanya menampilkan tanggal/hari; jam
              tidak diketahui tetapi harinya pasti.
            </li>
            <li>
              <b>Perkiraan (±1 hari)</b>: inbox menampilkan waktu relatif kasar
              (mis. &quot;1d&quot;) yang melewati tengah malam. Sync lebih
              sering membuat ini hampir tidak terjadi.
            </li>
          </ul>
          <h2>Kelengkapan data</h2>
          <p>
            Setiap sync mencatat rentang waktu yang sudah dipindai lengkap. Hari
            yang belum lengkap ditandai <b>Sebagian</b> / <b>Belum di-sync</b>{" "}
            di rekap harian, dan sync berikutnya otomatis mengisinya. Angka
            tidak pernah diisi tebakan.
          </p>
          <h2>Pindah ke komputer lain</h2>
          <p>
            Data leads dikirim dari <b>satu Chrome saja (perangkat utama)</b>,
            karena setiap kiriman mengganti seluruh data di halaman ini. Untuk
            sekadar melihat data, buka halaman ini dari perangkat mana pun —
            tidak perlu extension.
          </p>
          <ol>
            <li>
              Salin folder extension ke komputer baru, lalu di Chrome buka{" "}
              <code>chrome://extensions</code> → nyalakan <b>Developer mode</b>{" "}
              → <b>Load unpacked</b> → pilih folder itu.
            </li>
            <li>
              Di Chrome tersebut, login <b>ManyChat</b>, <b>Meta Business
              Suite</b>, dan <b>OLX</b>.
            </li>
            <li>
              Buka halaman ini (login admin). Extension tersambung otomatis,
              lalu klik <b>Jadikan perangkat utama</b> di banner atas — data dari
              website disalin ke Chrome baru.
            </li>
            <li>
              Isi ulang <b>API key ManyChat</b> di Pengaturan (rahasia tidak ikut
              disalin).
            </li>
            <li>
              Di komputer lama, hapus atau matikan extension. Bila lupa, aman:
              kirimannya ditolak dan sync otomatisnya berhenti sendiri.
            </li>
          </ol>
          <h2>Tips</h2>
          <ul>
            <li>
              Isi <b>API key ManyChat</b> agar tanggal lead WhatsApp tepat
              sampai menit dan nomor WA tercatat.
            </li>
            <li>
              Jangan aktifkan &quot;IG via ManyChat&quot; bersamaan dengan
              Instagram (Meta) karena percakapannya sama.
            </li>
            <li>
              Masukkan nama tim internal/vendor di <b>Bukan lead</b> agar tidak
              terhitung.
            </li>
            <li>
              Jika sebuah sumber gagal dibaca, buka{" "}
              <b>Channel & Sync → Tes baca</b>.
            </li>
          </ul>
        </div>
      </details>
    </div>
  );
}
