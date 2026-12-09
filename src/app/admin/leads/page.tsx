import { connection } from "next/server";
import { Suspense } from "react";
import { ingestToken } from "@/lib/admin-auth";
import { loadLeads, type LeadsData } from "@/lib/leads/db";
import { demoSnapshot } from "@/lib/leads/demo";
import { LeadsApp } from "./leads-app";

// Leads chat ASLI dari inbox (WhatsApp/ManyChat, Messenger & Instagram/Meta, OLX) yang dicatat extension
// MS Leads Tracker — terpisah dari Laporan yang menghitung klik tombol di website.

type Search = Promise<{ [k: string]: string | string[] | undefined }>;

export default function LeadsPage({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<div className="lt-panel muted">Memuat leads chat…</div>}>
      <Data searchParams={searchParams} />
    </Suspense>
  );
}

async function Data({ searchParams }: { searchParams: Search }) {
  await connection();
  const sp = await searchParams;
  const now = Date.now();
  const demo = sp.demo === "1" && process.env.VERCEL_ENV !== "production";
  let data: LeadsData = { snapshot: null, edits: [] };
  let error: string | null = null;
  if (demo) data = { snapshot: demoSnapshot(now), edits: [] };
  else {
    try {
      data = await loadLeads();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
  }
  const initial: Record<string, string> = {};
  for (const [k, v] of Object.entries(sp)) if (typeof v === "string") initial[k] = v;
  // Halaman ini hanya bisa dibuka setelah login admin (proxy), jadi aman memberi kunci sambungan ke extension.
  const pairToken = demo ? null : ingestToken();
  return <LeadsApp snapshot={data.snapshot} edits={data.edits} now={now} demo={demo} error={error} initial={initial} pairToken={pairToken} />;
}
