import type { NextRequest } from "next/server";
import { checkAdmin } from "@/lib/admin-auth";
import { webStats } from "@/lib/leads/web-stats";

// GET /admin/leads/web?from=YYYY-MM-DD&to=YYYY-MM-DD — data website untuk tab "Analisa" di Leads Chat.
// Sudah dilindungi proxy (/admin/*); diperiksa ulang di sini.

const DAY_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export async function GET(req: NextRequest) {
  const gate = checkAdmin(req.headers.get("authorization"));
  if (gate !== "ok" && gate !== "open") return new Response("Butuh login admin.", { status: 401 });
  const from = req.nextUrl.searchParams.get("from") ?? "";
  const to = req.nextUrl.searchParams.get("to") ?? "";
  if (!DAY_RE.test(from) || !DAY_RE.test(to) || from > to) return Response.json({ error: "Periode tidak valid." }, { status: 400 });
  if (Date.parse(to) - Date.parse(from) > 400 * 86_400_000) return Response.json({ error: "Periode maksimal 400 hari." }, { status: 400 });
  try {
    return Response.json(await webStats(from, to), { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Gagal membaca data website." }, { status: 500 });
  }
}
