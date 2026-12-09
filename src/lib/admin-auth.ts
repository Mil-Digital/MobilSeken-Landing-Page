// Pengaman sementara halaman admin: kata sandi lewat HTTP Basic Auth (env ADMIN_PASSWORD).
// Dipakai proxy (semua /admin) dan diperiksa ulang di setiap Server Action admin.
// - Produksi tanpa ADMIN_PASSWORD → admin tertutup sepenuhnya.
// - Pengembangan lokal tanpa ADMIN_PASSWORD → terbuka (laptop sendiri).
// Fase 4 menggantinya dengan login Google + daftar email (Auth.js), sesuai brief.

import { createHash, createHmac, timingSafeEqual } from "node:crypto";

const digest = (s: string) => createHash("sha256").update(s).digest();

export type AdminGate = "open" | "ok" | "denied" | "unconfigured";

export function checkAdmin(authorization: string | null | undefined): AdminGate {
  const pass = process.env.ADMIN_PASSWORD;
  if (!pass) return process.env.NODE_ENV === "production" ? "unconfigured" : "open";
  const m = /^Basic\s+(.+)$/i.exec(authorization ?? "");
  if (!m) return "denied";
  let given = "";
  try {
    given = Buffer.from(m[1], "base64").toString("utf8").split(":").slice(1).join(":");
  } catch {
    return "denied";
  }
  return timingSafeEqual(digest(given), digest(pass)) ? "ok" : "denied";
}

/**
 * Kunci sambungan extension MS Leads Tracker, diturunkan dari ADMIN_PASSWORD (password-nya sendiri tidak dikirim).
 * Diberikan ke extension secara otomatis oleh halaman /admin/leads (yang sudah terlindungi login admin),
 * jadi tidak ada password yang perlu diketik di extension. Ganti ADMIN_PASSWORD = kunci lama tidak berlaku.
 */
export function ingestToken(): string | null {
  const pass = process.env.ADMIN_PASSWORD;
  return pass ? createHmac("sha256", pass).update("ms-leads-ingest-v1").digest("hex") : null;
}

/** Kunci API untuk extension: "Authorization: Bearer <kunci sambungan>" (atau ADMIN_PASSWORD, cara lama). */
export function checkBearer(authorization: string | null | undefined): AdminGate {
  const pass = process.env.ADMIN_PASSWORD;
  if (!pass) return process.env.NODE_ENV === "production" ? "unconfigured" : "open";
  const m = /^Bearer\s+(.+)$/i.exec(authorization ?? "");
  if (!m) return "denied";
  const given = digest(m[1].trim());
  const okToken = timingSafeEqual(given, digest(ingestToken()!));
  const okPass = timingSafeEqual(given, digest(pass));
  return okToken || okPass ? "ok" : "denied";
}
