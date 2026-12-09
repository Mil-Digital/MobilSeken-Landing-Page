// Jembatan ke extension MS Leads Tracker di Chrome yang sama (manifest: externally_connectable).
// Dipakai untuk "Sync Sekarang" dan status sync. Di browser lain / HP, extension tidak terdeteksi
// dan halaman tetap menampilkan data terakhir dari database.

export const EXTENSION_ID = process.env.NEXT_PUBLIC_MSL_EXTENSION_ID || "adlgkmaieepocfccgjolmkebanknnmei";

export type ExtStatus = {
  ok: boolean;
  error?: string;
  version: string;
  running: boolean;
  sync: {
    running: boolean;
    trigger: string;
    startedAt: number;
    finishedAt: number | null;
    sources: Record<string, { status: string; error: string | null; added: number }>;
  } | null;
  lastSync: number | null;
  web: { at: number; ok: boolean; error: string | null; stored: number; applied: number } | null;
  webReady: boolean;
};

type ChromeRuntime = {
  sendMessage: (id: string, msg: unknown, cb: (r: unknown) => void) => void;
  lastError?: { message?: string };
};
function runtime(): ChromeRuntime | null {
  if (typeof window === "undefined") return null;
  const rt = (window as unknown as { chrome?: { runtime?: ChromeRuntime } }).chrome?.runtime;
  return rt && typeof rt.sendMessage === "function" ? rt : null;
}

export function extSend<T = { ok: boolean; error?: string }>(msg: Record<string, unknown>, timeout = 4000): Promise<T | null> {
  const rt = runtime();
  if (!rt) return Promise.resolve(null);
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), timeout);
    try {
      rt.sendMessage(EXTENSION_ID, msg, (r) => {
        clearTimeout(t);
        // lastError harus dibaca supaya Chrome tidak mencatat error "Unchecked runtime.lastError"
        resolve(rt.lastError ? null : ((r as T) ?? null));
      });
    } catch {
      clearTimeout(t);
      resolve(null);
    }
  });
}

export const extStatus = () => extSend<ExtStatus>({ type: "status" }, 2500);
