"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { priceShort } from "@/lib/format";
import { extSend, extStatus, versionAtLeast } from "../leads/extension";
import { importFromOlx } from "../impor/actions";
import { syncOlxCatalog, type OlxSyncResult } from "./actions";

/** Versi extension yang punya perintah "olxCatalog". */
const EXT_OLX = "1.3.0";

type Added = { title: string; ok: boolean; text: string };
type Done = Extract<OlxSyncResult, { ok: true }> & { added: Added[] };
type ExtItems = { ok: boolean; error?: string; items?: { ad?: { id?: string; status?: string } }[]; total?: number };

/**
 * Tombol "Sync dengan OLX": extension MS Leads Tracker (Chrome ini) membaca semua iklan akun OLX showroom,
 * website menyamakan katalog (harga, deskripsi, data mobil, status, foto sampul), lalu iklan mobil baru
 * ditambahkan satu per satu. Versi otomatisnya (tiap jam) dijalankan extension lewat /api/olx/sync;
 * statusnya ditampilkan lewat children.
 */
export function OlxSync({ sellers, knownIds, children }: { sellers: string[]; knownIds: string[]; children?: React.ReactNode }) {
  const router = useRouter();
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);

  async function run(dryRun: boolean) {
    setError(null);
    setDone(null);
    setStep("Mencari extension MS Leads Tracker…");
    try {
      const st = await extStatus();
      if (!st?.ok) {
        setError("Extension MS Leads Tracker tidak terdeteksi. Buka halaman ini di Chrome yang terpasang extension (perangkat utama).");
        return;
      }
      if (!versionAtLeast(st.version, EXT_OLX)) {
        setError(`Extension masih v${st.version}. Buka chrome://extensions, klik ikon muat ulang (↻) pada MS Leads Tracker, lalu muat ulang halaman ini.`);
        return;
      }
      const items: unknown[] = [];
      for (const seller of sellers) {
        setStep("Membaca semua iklan di akun OLX…");
        const r = await extSend<ExtItems>({ type: "olxCatalog", seller }, 180_000);
        if (!r) {
          setError("Extension tidak menjawab. Pastikan Chrome ini sudah login OLX, lalu coba lagi.");
          return;
        }
        if (!r.ok || !r.items) {
          setError(r.error ?? "Iklan OLX tidak bisa dibaca.");
          return;
        }
        // kirim seperlunya: iklan mobil yang sudah ada di web + iklan aktif (calon mobil baru)
        const known = new Set(knownIds);
        items.push(...r.items.filter((it) => known.has(String(it.ad?.id)) || it.ad?.status === "active"));
      }
      setStep(dryRun ? "Membandingkan dengan katalog website…" : "Menyamakan katalog website…");
      const res = await syncOlxCatalog(items, dryRun);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      const added: Added[] = [];
      for (const [i, ad] of (dryRun ? [] : res.newAds).entries()) {
        setStep(`Menambahkan mobil baru ${i + 1}/${res.newAds.length}: ${ad.title}`);
        const r = await importFromOlx(ad.payload, "ready");
        added.push(r.ok ? { title: ad.title, ok: true, text: `${r.id} · ${r.photos} foto` } : { title: ad.title, ok: false, text: r.error });
      }
      setDone({ ...res, added });
      if (!dryRun) router.refresh();
    } catch (e) {
      setError(`Sync gagal: ${(e as Error).message}`);
    } finally {
      setStep(null);
    }
  }

  return (
    <section className="mt-6 rounded-[18px] border border-hairline bg-cabin p-4 md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 max-w-[62ch]">
          <p className="text-body font-semibold text-platinum">Sync dengan OLX</p>
          <p className="mt-1 text-micro text-steel">
            Menyamakan harga, deskripsi, data mobil, status iklan, dan foto sampul dengan OLX, lalu menambahkan iklan mobil
            baru. Jalan lewat extension MS Leads Tracker di Chrome yang login OLX.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => run(true)}
            disabled={!!step}
            className="text-micro text-steel underline underline-offset-4 hover:text-platinum disabled:opacity-50"
          >
            Cek dulu
          </button>
          <button
            type="button"
            onClick={() => run(false)}
            disabled={!!step}
            className="press inline-flex h-11 items-center gap-2 rounded-full bg-xenon px-5 text-micro font-semibold text-xenon-ink disabled:opacity-70"
          >
            <SyncIcon spin={!!step} />
            {step ? "Sedang berjalan…" : "Sync dengan OLX"}
          </button>
        </div>
      </div>

      {children}

      {step && (
        <p className="mt-4 flex items-center gap-2 text-micro text-platinum" aria-live="polite">
          <span className="size-2 animate-pulse rounded-full bg-xenon" />
          {step}
        </p>
      )}
      {error && <p className="mt-4 rounded-[12px] bg-sold/10 p-3 text-micro text-sold">{error}</p>}
      {done && <Report r={done} />}
    </section>
  );
}

function Report({ r }: { r: Done }) {
  const okAdded = r.added.filter((a) => a.ok).length;
  const nothing = !r.updated.length && !r.newAds.length && !r.warnings.length && !r.errors.length;
  return (
    <div className="olx-report mt-4 grid gap-4 border-t border-hairline pt-4">
      {r.dryRun && (
        <p className="rounded-[12px] bg-panel p-3 text-micro text-platinum">
          Hasil cek saja, belum ada yang disimpan. Tekan <strong>Sync dengan OLX</strong> untuk menerapkan.
        </p>
      )}
      <p className="tnum text-micro text-steel">
        {r.dryRun ? "Cek selesai" : "Selesai"} · {r.read} iklan OLX terbaca · {r.checked} mobil dicek · {r.updated.length}{" "}
        {r.dryRun ? "akan diperbarui" : "diperbarui"}
        {r.dryRun ? r.newAds.length > 0 && ` · ${r.newAds.length} mobil baru` : r.added.length > 0 && ` · ${okAdded} mobil baru ditambahkan`}
      </p>
      {nothing && <p className="text-body text-platinum">Semua mobil di website sudah sama dengan OLX.</p>}

      {r.updated.length > 0 && (
        <Group title={r.dryRun ? "Akan diperbarui" : "Diperbarui"}>
          {r.updated.map((u) => (
            <Row key={u.id} name={u.name} id={u.id}>
              <span className="flex flex-wrap gap-1.5">
                {u.changes.map((c) => (
                  <span key={c} className="rounded-full bg-panel px-2.5 py-1 text-[11px] text-platinum">
                    {c}
                  </span>
                ))}
              </span>
            </Row>
          ))}
        </Group>
      )}

      {r.dryRun && r.newAds.length > 0 && (
        <Group title="Mobil baru yang akan ditambahkan">
          {r.newAds.map((a) => (
            <Row key={a.listingId} name={a.title}>
              <span className="text-[11px] text-steel">{priceShort(a.price)} · iklan aktif di OLX</span>
            </Row>
          ))}
        </Group>
      )}

      {r.added.length > 0 && (
        <Group title="Mobil baru dari OLX">
          {r.added.map((a, i) => (
            <Row key={i} name={a.title}>
              <span className={`text-[11px] ${a.ok ? "text-[var(--accent-text)]" : "text-sold"}`}>
                {a.ok ? `Ditambahkan · ${a.text} · ${priceShort(r.newAds[i]?.price ?? 0)}` : a.text}
              </span>
            </Row>
          ))}
        </Group>
      )}

      {r.warnings.length > 0 && (
        <Group title="Perlu dicek">
          {r.warnings.map((w) => (
            <Row key={w.id} name={w.name} id={w.id}>
              <span className="text-[11px] text-[var(--olx-warn,#c98a00)]">{w.text}</span>
            </Row>
          ))}
        </Group>
      )}

      {r.errors.length > 0 && (
        <Group title="Belum berhasil">
          {r.errors.map((w) => (
            <Row key={w.id} name={w.name} id={w.id}>
              <span className="text-[11px] text-sold">{w.text}</span>
            </Row>
          ))}
        </Group>
      )}

      {r.skipped.length > 0 && (
        <details className="text-micro text-steel">
          <summary className="cursor-pointer">{r.skipped.length} iklan aktif lain tidak dimasukkan (bukan mobil)</summary>
          <ul className="mt-2 grid gap-1 pl-4">
            {r.skipped.map((s, i) => (
              <li key={i}>
                {s.title} — {s.reason}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-2 text-[11px] font-semibold tracking-[0.08em] text-steel uppercase">{title}</p>
      <ul className="grid gap-2">{children}</ul>
    </div>
  );
}

function Row({ name, id, children }: { name: string; id?: string; children: React.ReactNode }) {
  return (
    <li className="olx-row grid gap-1 rounded-[12px] bg-panel/60 px-3 py-2.5 md:grid-cols-[minmax(0,240px)_1fr] md:items-center md:gap-3">
      <span className="min-w-0 truncate text-micro font-medium text-platinum">
        {name}
        {id && <span className="tnum ml-1.5 font-normal text-steel">{id}</span>}
      </span>
      {children}
    </li>
  );
}

function SyncIcon({ spin }: { spin: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden className={spin ? "animate-spin" : ""}>
      <path d="M20 12a8 8 0 0 1-13.7 5.6M4 12a8 8 0 0 1 13.7-5.6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M18 3v4h-4M6 21v-4h4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
