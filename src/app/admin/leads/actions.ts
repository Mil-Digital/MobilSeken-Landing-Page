"use server";

import { headers } from "next/headers";
import { checkAdmin } from "@/lib/admin-auth";
import { saveEdit } from "@/lib/leads/db";

const DAY_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/**
 * Koreksi lead dari website: keluarkan / hitung lagi, atau ubah tanggal masuk ("" = kembali ke tanggal otomatis).
 * Disimpan sebagai edit tertunda; extension menerapkannya ke datanya sendiri saat kirim data berikutnya,
 * sehingga sync berikutnya tidak menimpa koreksi ini.
 */
export async function editLead(
  key: string,
  patch: { excluded?: boolean; day?: string },
): Promise<{ ok: boolean; at?: number; error?: string }> {
  const gate = checkAdmin((await headers()).get("authorization"));
  if (gate !== "ok" && gate !== "open") return { ok: false, error: "Sesi admin tidak valid." };
  if (typeof key !== "string" || !key || key.length > 300) return { ok: false, error: "Lead tidak dikenal." };
  const p: { excluded?: boolean; day?: string } = {};
  if (patch.excluded !== undefined) {
    if (typeof patch.excluded !== "boolean") return { ok: false, error: "Data tidak valid." };
    p.excluded = patch.excluded;
  }
  if (patch.day !== undefined) {
    if (patch.day !== "" && !DAY_RE.test(patch.day)) return { ok: false, error: "Tanggal tidak valid." };
    p.day = patch.day;
  }
  if (p.excluded === undefined && p.day === undefined) return { ok: false, error: "Tidak ada perubahan." };
  try {
    const at = await saveEdit(key, p);
    return { ok: true, at };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Gagal menyimpan." };
  }
}
