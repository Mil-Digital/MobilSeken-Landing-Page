// Validasi kiriman extension MS Leads Tracker (POST /api/leads/ingest). Murni, diuji di tests/leads.test.ts.

import { z } from "zod";
import type { Snapshot } from "./model";

const CH = z.enum(["wa", "ig", "fb", "olx", "mc_ig", "mc_tt"]);
const DAYKEY = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const MS = z.number().finite().nonnegative();
const text = (max: number) =>
  z
    .string()
    .nullish()
    .transform((v) => (v == null ? null : v.slice(0, max)));

const LeadIn = z.object({
  key: z.string().min(1).max(300),
  source: z.string().max(20),
  channel: CH,
  day: DAYKEY,
  certain: z.boolean(),
  at: MS,
  start: MS,
  end: MS,
  precision: z.string().max(12),
  timeSrc: text(60),
  accuracy: z.object({ level: z.enum(["exact", "good", "approx", "manual"]), label: z.string().max(40) }),
  name: z.string().max(160).catch(""),
  extId: text(120),
  phone: text(40),
  handle: text(80),
  unit: text(120),
  snippet: text(200),
  adReply: z.boolean().catch(false),
  link: text(500),
  lastActive: MS.nullish().transform((v) => v ?? null),
  firstSeen: MS.nullish().transform((v) => v ?? null),
  counted: z.boolean(),
  excluded: z.enum(["user", "rule", "web"]).nullish().transform((v) => v ?? null),
  manualDay: DAYKEY.nullish().transform((v) => v ?? null),
  reeng: z.array(z.object({ at: MS, gapDays: z.number().int(), day: DAYKEY, certain: z.boolean() })).max(60).catch([]),
});

export const IngestBody = z.object({
  v: z.literal(1),
  app: z.string().max(20),
  tz: z.string().max(40),
  pushedAt: MS,
  lastSync: MS.nullish().transform((v) => v ?? null),
  reengageDays: z.number().int().min(0).max(365).catch(0),
  detectAds: z.boolean().catch(true),
  autoSync: z
    .object({ enabled: z.boolean(), minutes: z.number(), startHour: z.number(), endHour: z.number() })
    .catch({ enabled: true, minutes: 60, startHour: 7, endHour: 22 }),
  channels: z.array(z.object({ key: CH, label: z.string().max(40), short: z.string().max(10), color: z.string().max(20), soft: z.string().max(20), source: z.string().max(20) })).max(10),
  sources: z.record(z.object({ label: z.string().max(40), enabled: z.boolean(), url: z.string().max(500) })),
  coverage: z.record(z.object({ days: z.record(z.enum(["full", "partial"])), until: MS.nullish().transform((v) => v ?? null) })),
  syncLog: z
    .array(
      z.object({
        trigger: z.string().max(20),
        startedAt: MS,
        finishedAt: MS.nullish().transform((v) => v ?? null),
        sources: z.record(z.object({ status: z.string().max(20), error: text(300), added: z.number().catch(0), notes: z.array(z.string().max(300)).max(6).catch([]) })),
      }),
    )
    .max(20)
    .catch([]),
  leads: z.array(LeadIn).max(20000),
  /** Edit website yang sudah diterapkan extension: "kunci@waktu". */
  ack: z.array(z.string().max(320)).max(5000).catch([]),
});
export type IngestPayload = z.infer<typeof IngestBody>;

/** Pisahkan isi snapshot (disimpan) dari ack (dipakai untuk menghapus edit). */
export function toSnapshot(b: IngestPayload): { snapshot: Snapshot; ack: { key: string; at: number }[] } {
  const { ack, ...rest } = b;
  const snapshot = rest as unknown as Snapshot;
  const parsed = ack
    .map((id) => {
      const i = id.lastIndexOf("@");
      return i > 0 ? { key: id.slice(0, i), at: Number(id.slice(i + 1)) } : null;
    })
    .filter((x): x is { key: string; at: number } => !!x && Number.isFinite(x.at));
  return { snapshot, ack: parsed };
}
