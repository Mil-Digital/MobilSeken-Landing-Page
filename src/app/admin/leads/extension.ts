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
  /** v1.2+: alamat website yang tersambung & 6 karakter terakhir kunci sambungan. */
  webOrigin?: string | null;
  keyTail?: string | null;
  autoSync?: { enabled: boolean; minutes: number; startHour: number; endHour: number };
};

/** Pengaturan extension (v1.2+, lewat pesan getSettings / saveSettings). Rahasia tidak pernah dikirim balik. */
export type ExtSettings = {
  timezone: string;
  channels: Record<string, boolean>;
  sources: {
    manychat: { enabled: boolean; url: string; apiKey?: string; apiKeySet?: boolean; allStatuses: boolean };
    meta: { enabled: boolean; url: string; detectAds: boolean };
    olx: { enabled: boolean; url: string; sellingOnly: boolean };
  };
  lookbackDays: number;
  autoSync: { enabled: boolean; minutes: number; startHour: number; endHour: number };
  reengageDays: number;
  excludeNames: string[];
  passive: boolean;
  showPill: boolean;
  sheets: { url: string; secret?: string; secretSet?: boolean; auto: boolean };
  web: { url: string; auto: boolean; paired?: boolean };
};
export type ExtSettingsRes = {
  ok: boolean;
  error?: string;
  settings: ExtSettings;
  leads: number;
  diag?: { manychatApi?: { exact?: number; error?: string | null } | null };
  meta?: { sheets?: { at: number; ok: boolean; error?: string | null } | null; web?: ExtStatus["web"] };
};

/** Versi extension minimal untuk fitur website penuh (sambung otomatis, pengaturan, tes baca). */
export const EXT_MIN = "1.2.0";
export function versionAtLeast(v: string | undefined, min: string) {
  const a = String(v || "0").split(".").map(Number);
  const b = min.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  return true;
}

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
