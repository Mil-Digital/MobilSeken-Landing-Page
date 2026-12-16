import type { OlxAutoRun } from "@/lib/olx/sync-log";

/** Versi extension yang menjalankan sync katalog OLX otomatis. */
export const EXT_OLX_AUTO = "1.4.0";

const when = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });

function summary(r: OlxAutoRun) {
  if (!r.ok) return r.error ?? "Gagal";
  const added = r.added?.filter((a) => a.ok).length ?? 0;
  const failed = (r.added?.filter((a) => !a.ok).length ?? 0) + (r.errors?.length ?? 0);
  const parts = [
    r.updated?.length ? `${r.updated.length} diperbarui` : "",
    added ? `${added} mobil baru` : "",
    r.pending ? `${r.pending} mobil baru menyusul` : "",
    failed ? `${failed} belum berhasil` : "",
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "Tidak ada perubahan";
}

const notable = (r: OlxAutoRun) => !r.ok || !!r.updated?.length || !!r.added?.length || !!r.pending || !!r.errors?.length;

/**
 * Status sync katalog OLX otomatis: extension MS Leads Tracker di Chrome perangkat utama membaca iklan OLX
 * tiap jam (jadwal auto-sync extension) lalu mengirimnya ke /api/olx/sync.
 */
export function AutoSyncStatus({ runs }: { runs: OlxAutoRun[] }) {
  const last = runs[0];
  const lastOk = runs.find((r) => r.ok);
  const hourWib = Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "Asia/Jakarta" }));
  // siang hari tapi sudah >3 jam tidak ada sync berhasil → kemungkinan Chrome utama mati / extension belum dimuat ulang
  const late = !!lastOk && hourWib >= 10 && hourWib < 22 && Date.now() - new Date(lastOk.at).getTime() > 3 * 3600_000;
  const history = runs.filter(notable).slice(0, 12);
  const tone = !last ? "bg-steel" : !last.ok || late ? "bg-sold" : "bg-[var(--accent-text)]";

  return (
    <div className="mt-4 rounded-[14px] bg-panel/70 p-3 text-micro">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-steel">
        <span className={`size-2 shrink-0 rounded-full ${tone} ${last?.ok && !late ? "animate-pulse" : ""}`} />
        <span className="font-medium text-platinum">Otomatis tiap jam</span>
        {last ? (
          <span className="tnum">
            · terakhir {when(last.at)}: <span className={last.ok ? "text-platinum" : "text-sold"}>{summary(last)}</span>
          </span>
        ) : (
          <span>
            · belum pernah jalan. Muat ulang extension MS Leads Tracker (v{EXT_OLX_AUTO}) di Chrome utama yang login OLX.
          </span>
        )}
      </p>
      {late && (
        <p className="mt-1.5 text-sold">
          Sudah lebih dari 3 jam tidak ada sync berhasil (terakhir {when(lastOk.at)}). Pastikan Chrome utama menyala, login OLX, dan
          extension sudah v{EXT_OLX_AUTO}.
        </p>
      )}
      {history.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer text-steel hover:text-platinum">Riwayat perubahan dari sync otomatis</summary>
          <ul className="olx-report mt-2 grid gap-2">
            {history.map((r) => (
              <li key={r.at} className="olx-row rounded-[12px] bg-cabin/70 px-3 py-2.5">
                <p className="tnum text-steel">
                  <span className="text-platinum">{when(r.at)}</span> · <span className={r.ok ? "" : "text-sold"}>{summary(r)}</span>
                </p>
                {!!(r.updated?.length || r.added?.length) && (
                  <ul className="mt-1.5 grid gap-1 text-[11px] text-steel">
                    {r.added?.map((a, i) => (
                      <li key={`a${i}`}>
                        <span className={a.ok ? "text-[var(--accent-text)]" : "text-sold"}>{a.ok ? "Baru" : "Gagal"}</span> ·{" "}
                        {a.title} · {a.text}
                      </li>
                    ))}
                    {r.updated?.map((u) => (
                      <li key={u.id}>
                        <span className="text-platinum">{u.name}</span> {u.id}: {u.changes.join(", ")}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
