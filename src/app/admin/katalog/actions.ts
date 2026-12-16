"use server";

import { updateTag } from "next/cache";
import { headers } from "next/headers";
import { checkAdmin } from "@/lib/admin-auth";
import { runOlxSync, type OlxSyncResult } from "@/lib/olx/run";

export type { OlxSyncResult };

/**
 * "Sync dengan OLX": data iklan dibaca extension MS Leads Tracker di Chrome admin (OLX menolak akses dari server),
 * lalu di sini disamakan ke katalog: harga, deskripsi, data mobil, status iklan, dan foto sampul.
 * Iklan mobil baru dikembalikan ke halaman untuk ditambahkan satu per satu (importFromOlx).
 */
export async function syncOlxCatalog(items: unknown, dryRun = false): Promise<OlxSyncResult> {
  const gate = checkAdmin((await headers()).get("authorization"));
  if (gate !== "ok" && gate !== "open") return { ok: false, error: "Sesi admin tidak valid. Muat ulang halaman lalu login." };
  const res = await runOlxSync(items, dryRun === true);
  if (res.ok && !res.dryRun) updateTag("cars");
  return res;
}
