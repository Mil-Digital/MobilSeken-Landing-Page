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
  /** code "other-device" = website menolak kiriman karena Chrome lain adalah perangkat utama (v1.2.2+). */
  web: { at: number; ok: boolean; error: string | null; stored: number; applied: number; code?: string | null; primary?: { name: string; at: number | null } | null } | null;
  webReady: boolean;
  /** v1.2+: alamat website yang tersambung & 6 karakter terakhir kunci sambungan. */
  webOrigin?: string | null;
  keyTail?: string | null;
  autoSync?: { enabled: boolean; minutes: number; startHour: number; endHour: number };
  /** v1.2.2+: identitas Chrome ini (acak). Dibandingkan dengan snapshot.device = perangkat utama. */
  device?: { id: string; name: string } | null;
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

// Extension yang dipasang "Load unpacked" punya ID berbeda di tiap komputer (bergantung lokasi folder).
// v1.2.2+ mengumumkan ID-nya ke halaman ini (content/web-bridge.js); versi lama → ID bawaan di atas.
let foundId: string | null = null;
let listening = false;
async function extensionId(): Promise<string> {
  if (foundId || typeof window === "undefined") return foundId ?? EXTENSION_ID;
  if (!listening) {
    listening = true;
    window.addEventListener("message", (e) => {
      const d = e.data as { __msl?: string; id?: string } | null;
      if (e.source === window && d?.__msl === "ext-id" && typeof d.id === "string" && /^[a-p]{32}$/.test(d.id)) foundId = d.id;
    });
  }
  window.postMessage({ __msl: "ext-hello" }, location.origin);
  for (let i = 0; i < 8 && !foundId; i++) await new Promise((r) => setTimeout(r, 50));
  return foundId ?? EXTENSION_ID;
}

export async function extSend<T = { ok: boolean; error?: string }>(msg: Record<string, unknown>, timeout = 4000): Promise<T | null> {
  const rt = runtime();
  if (!rt) return null;
  const id = await extensionId();
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), timeout);
    try {
      rt.sendMessage(id, msg, (r) => {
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
