"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { renameAllToInventoryCodes } from "../actions";

/**
 * Ganti kode unit semua mobil yang kode Vehicle Inventory-nya sudah diisi (MS-0012 → MSB-073).
 * ready: jumlah mobil yang bisa diganti sekarang; skipped: yang belum bisa beserta alasannya.
 */
export function RenameAll({ ready, skipped }: { ready: number; skipped: { id: string; reason: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ error: boolean; text: string } | null>(null);

  const run = () => {
    const ok = window.confirm(
      `Ganti kode unit ${ready} mobil ke kode Vehicle Inventory (mis. MS-0012 → MSB-073)?\n\n` +
        "• Alamat halaman mobil ikut berganti (/mobil/MSB-073-…). Link lama di iklan, OLX, dan Google otomatis dialihkan.\n" +
        "• Feed katalog Meta & Pixel memakai kode baru.\n" +
        "• Riwayat klik & lead per mobil ikut dipindah ke kode baru.",
    );
    if (!ok) return;
    setMsg(null);
    start(async () => {
      const r = await renameAllToInventoryCodes();
      if (r.error) {
        setMsg({ error: true, text: r.error });
        return;
      }
      const done = r.renamed?.length ?? 0;
      const failed = r.errors?.length ? ` Gagal: ${r.errors.map((e) => `${e.id} (${e.error})`).join("; ")}.` : "";
      setMsg({ error: !!r.errors?.length, text: `${done} kode unit diganti.${failed}` });
      router.refresh();
    });
  };

  return (
    <div className="mt-3 rounded-[14px] border border-hairline bg-cabin p-3 text-micro text-steel">
      {ready > 0 ? (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={pending}
            onClick={run}
            className="press inline-flex h-10 items-center rounded-full bg-xenon px-4 font-semibold text-xenon-ink disabled:opacity-60"
          >
            {pending ? "Mengganti kode…" : `Ganti ${ready} kode unit ke kode Vehicle Inventory`}
          </button>
          <span>Kode website (MS-00xx) diganti ke kode MSB; link lama tetap jalan.</span>
        </div>
      ) : (
        <p>Semua mobil yang kode Vehicle Inventory-nya sudah diisi sudah memakai kode itu sebagai kode unit.</p>
      )}
      {msg && <p className={`mt-2 ${msg.error ? "text-sold" : "text-platinum"}`}>{msg.text}</p>}
      {skipped.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer">{skipped.length} mobil masih memakai kode sementara MS-00xx</summary>
          <ul className="mt-1.5 grid gap-0.5">
            {skipped.map((s) => (
              <li key={s.id}>
                <span className="tnum text-platinum">{s.id}</span>: {s.reason}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
