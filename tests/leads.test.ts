import { describe, expect, it } from "vitest";
import { demoSnapshot } from "@/lib/leads/demo";
import { deviceGate, IngestBody, toSnapshot } from "@/lib/leads/ingest";
import {
  applyEdits,
  autoPlan,
  completeness,
  coverageGaps,
  daily,
  dailyCSV,
  dayCoverage,
  dayKey,
  dayRange,
  effectiveCoverage,
  events,
  inboxReach,
  hours,
  intervalDay,
  kpis,
  leadsCSV,
  presetRange,
  rangeText,
  topUnits,
  type Lead,
} from "@/lib/leads/model";

const TZ = "Asia/Jakarta";
const at = (iso: string) => new Date(iso).getTime();

function lead(p: Partial<Lead> & { key: string; channel: Lead["channel"]; day: string }): Lead {
  const t = at(`${p.day}T10:00:00+07:00`);
  return {
    source: p.channel === "olx" ? "olx" : p.channel === "wa" ? "manychat" : "meta",
    certain: true,
    at: t,
    start: t,
    end: t,
    precision: "exact",
    timeSrc: "created:net",
    accuracy: { level: "exact", label: "Tepat" },
    name: "Contoh",
    extId: null,
    phone: null,
    handle: null,
    unit: null,
    snippet: null,
    adReply: false,
    link: null,
    lastActive: null,
    firstSeen: null,
    counted: true,
    excluded: null,
    manualDay: null,
    reeng: [],
    ...p,
  };
}

describe("leads model: waktu & periode", () => {
  it("dayKey memakai zona waktu laporan (WIB), bukan UTC", () => {
    // 23.30 WIB tanggal 8 = 16.30 UTC tanggal 8; 00.30 WIB tanggal 9 = 17.30 UTC tanggal 8
    expect(dayKey(at("2026-12-08T23:30:00+07:00"), TZ)).toBe("2026-12-08");
    expect(dayKey(at("2026-12-09T00:30:00+07:00"), TZ)).toBe("2026-12-09");
  });
  it("intervalDay: rentang melewati tengah malam = perkiraan", () => {
    expect(intervalDay(at("2026-12-08T09:00:00+07:00"), at("2026-12-08T11:00:00+07:00"), TZ)).toEqual({ day: "2026-12-08", certain: true });
    expect(intervalDay(at("2026-12-07T20:00:00+07:00"), at("2026-12-08T22:00:00+07:00"), TZ).certain).toBe(false);
  });
  it("presetRange sama dengan extension", () => {
    expect(presetRange("today", "2026-12-09")).toEqual(["2026-12-09", "2026-12-09"]);
    expect(presetRange("7d", "2026-12-09")).toEqual(["2026-12-03", "2026-12-09"]);
    expect(presetRange("month", "2026-12-09")).toEqual(["2026-12-01", "2026-12-09"]);
    expect(presetRange("lastmonth", "2026-03-15")).toEqual(["2026-02-01", "2026-02-28"]);
    expect(presetRange("x", "2026-12-09")).toBeNull();
    expect(rangeText("2026-12-03", "2026-12-09")).toBe("3 Des – 9 Des 2026");
  });
});

describe("leads model: hitungan", () => {
  const leads = [
    lead({ key: "a", channel: "wa", day: "2026-12-08" }),
    lead({ key: "b", channel: "wa", day: "2026-12-09" }),
    lead({ key: "c", channel: "olx", day: "2026-12-09", unit: "Honda HR-V 2018" }),
    lead({ key: "d", channel: "ig", day: "2026-12-09", counted: false, excluded: "user" }),
    lead({ key: "e", channel: "fb", day: "2026-12-02", certain: false, precision: "day" }),
    lead({
      key: "f",
      channel: "wa",
      day: "2026-11-01",
      reeng: [{ at: at("2026-12-09T15:00:00+07:00"), gapDays: 30, day: "2026-12-09", certain: true }],
    }),
  ];
  const chans = ["wa", "ig", "fb", "olx"] as const;

  it("satu kontak = satu lead; yang dikeluarkan tidak dihitung; chat lagi setelah jeda dihitung", () => {
    const evs = events(leads, 14);
    expect(evs.map((e) => e.lead.key + (e.re ? "+re" : "")).sort()).toEqual(["a", "b", "c", "e", "f", "f+re"]);
    expect(events(leads, 0).some((e) => e.re)).toBe(false);
    expect(events(leads, 31).some((e) => e.re)).toBe(false);
  });

  it("daily: per hari per channel, dengan hitungan perkiraan", () => {
    const d = daily(events(leads, 14), [...chans], "2026-12-02", "2026-12-09");
    expect(d.days).toHaveLength(8);
    expect(d.totals).toEqual({ wa: 3, ig: 0, fb: 1, olx: 1 });
    expect(d.total).toBe(5);
    expect(d.approx).toBe(1);
    const today = d.days.find((r) => r.day === "2026-12-09")!;
    expect(today.counts).toEqual({ wa: 2, ig: 0, fb: 0, olx: 1 });
    expect(today.re).toBe(1);
  });

  it("kpis: periode sebelumnya sepanjang periode yang sama", () => {
    const k = kpis(events(leads, 14), [...chans], "2026-12-08", "2026-12-09");
    expect(k.days).toBe(2);
    expect(k.total.value).toBe(4);
    expect(k.total.prev).toBe(0);
    expect(k.total.spark).toHaveLength(14);
    expect(k.byChannel.wa.value).toBe(3);
  });

  it("topUnits & hours", () => {
    const evs = events(leads, 14);
    expect(topUnits(evs, "2026-12-01", "2026-12-09")).toEqual([{ label: "Honda HR-V", count: 1 }]);
    const h = hours(evs, "2026-12-08", "2026-12-09", TZ);
    expect(h.n).toBe(3);
    expect(h.buckets[10]).toBe(3);
  });

  it("CSV: BOM, header, baris total, sel dengan koma di-quote", () => {
    const evs = events([lead({ key: "x", channel: "wa", day: "2026-12-09", name: "Budi, S", snippet: 'kata "nego"' })], 0);
    const d = daily(evs, ["wa"], "2026-12-09", "2026-12-09");
    const csv = dailyCSV(d, () => "WhatsApp");
    expect(csv.startsWith("﻿Tanggal,Hari,WhatsApp,Total")).toBe(true);
    expect(csv).toContain("TOTAL,,1,1,0");
    const lc = leadsCSV(evs, TZ, () => "WhatsApp");
    expect(lc).toContain('"Budi, S"');
    expect(lc).toContain('"kata ""nego"""');
  });
});

describe("leads model: edit dari website", () => {
  const base = [
    lead({ key: "a", channel: "wa", day: "2026-12-08" }),
    lead({ key: "b", channel: "wa", day: "2026-12-08", counted: false, excluded: "rule" }),
    lead({
      key: "c",
      channel: "fb",
      day: "2026-12-05",
      manualDay: "2026-12-05",
      start: at("2026-12-07T09:00:00+07:00"),
      end: at("2026-12-07T09:00:00+07:00"),
      accuracy: { level: "manual", label: "Diubah manual" },
    }),
  ];
  it("keluarkan, hitung lagi, pindah tanggal, kembali otomatis", () => {
    const out = applyEdits(
      base,
      [
        { key: "a", excluded: true, day: null, at: 1 },
        { key: "b", excluded: false, day: "2026-12-01", at: 2 },
        { key: "c", excluded: null, day: "", at: 3 },
      ],
      TZ,
    );
    const [a, b, c] = out;
    expect(a).toMatchObject({ counted: false, excluded: "web", pendingEdit: true, day: "2026-12-08" });
    expect(b).toMatchObject({ counted: true, excluded: null, day: "2026-12-01", manualDay: "2026-12-01", certain: true });
    expect(b.accuracy.level).toBe("manual");
    expect(c).toMatchObject({ day: "2026-12-07", manualDay: null, certain: true });
    expect(c.accuracy.level).toBe("exact");
    expect(base[0].counted).toBe(true); // data asli tidak diubah
    // tanggal manual dihapus dari lead yang baru terbaca 3 hari kemudian → kembali "perkiraan (chat terakhir)"
    const late = applyEdits([{ ...base[2], timeSrc: "activity:exact", firstSeen: base[2].end + 3 * 864e5 }], [{ key: "c", excluded: null, day: "", at: 4 }], TZ);
    expect(late[0].accuracy).toEqual({ level: "approx", label: "Perkiraan (chat terakhir)" });
  });
  it("tanpa edit = array yang sama", () => {
    expect(applyEdits(base, [], TZ)).toBe(base);
  });
});

describe("leads model: kelengkapan data", () => {
  const snap = {
    channels: [
      { key: "wa" as const, label: "WhatsApp", short: "WA", color: "#000", soft: "#eee", source: "manychat" },
      { key: "olx" as const, label: "OLX", short: "OLX", color: "#000", soft: "#eee", source: "olx" },
    ],
    coverage: {
      wa: { days: { "2026-12-08": "full" as const, "2026-12-07": "full" as const }, until: 1 },
      olx: { days: { "2026-12-08": "full" as const, "2026-12-07": "partial" as const }, until: 1 },
    },
  };
  it("full / partial / none / future", () => {
    expect(dayCoverage(snap, "2026-12-08", "2026-12-09").s).toBe("full");
    expect(dayCoverage(snap, "2026-12-07", "2026-12-09")).toEqual({ s: "partial", miss: ["olx"] });
    expect(dayCoverage(snap, "2026-12-01", "2026-12-09")).toEqual({ s: "none", miss: ["wa", "olx"] });
    expect(dayCoverage(snap, "2026-12-10", "2026-12-09").s).toBe("future");
  });
});

describe("ingest", () => {
  const now = at("2026-12-09T12:00:00+07:00");
  it("snapshot contoh (bentuk yang sama dengan kiriman extension) lolos validasi", () => {
    const { receivedAt: _r, ...snap } = demoSnapshot(now);
    const r = IngestBody.safeParse({ ...snap, ack: ["manychat:wa:1@123", "rusak", "olx:olx:9@abc"] });
    expect(r.success).toBe(true);
    if (!r.success) return;
    const { snapshot, ack } = toSnapshot(r.data);
    expect(snapshot.leads.length).toBe(snap.leads.length);
    expect((snapshot as unknown as { ack?: unknown }).ack).toBeUndefined();
    expect(ack).toEqual([{ key: "manychat:wa:1", at: 123 }]);
  });
  it("menolak channel tak dikenal & tanggal rusak; memotong teks panjang", () => {
    const { receivedAt: _r, ...snap } = demoSnapshot(now);
    const l0 = snap.leads[0];
    expect(IngestBody.safeParse({ ...snap, leads: [{ ...l0, channel: "tiktok" }] }).success).toBe(false);
    expect(IngestBody.safeParse({ ...snap, leads: [{ ...l0, day: "9-12-2026" }] }).success).toBe(false);
    const r = IngestBody.safeParse({ ...snap, leads: [{ ...l0, snippet: "x".repeat(5000) }] });
    expect(r.success && r.data.leads[0].snippet?.length).toBe(200);
  });
  it("pengaman dobel (v1.2.4): status dup & lead yang dipertahankan ikut tersimpan; status asing tidak menolak kiriman", () => {
    const { receivedAt: _r, ...snap } = demoSnapshot(now);
    const [l0, l1] = snap.leads;
    const r = IngestBody.safeParse({ ...snap, leads: [l0, { ...l1, counted: false, excluded: "dup", dupOf: l0.key }] });
    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(r.data.leads[1]).toMatchObject({ counted: false, excluded: "dup", dupOf: l0.key });
    expect(r.data.leads[0].dupOf).toBe(null);
    const odd = IngestBody.safeParse({ ...snap, leads: [{ ...l0, excluded: "masa-depan" }] });
    expect(odd.success && odd.data.leads[0].excluded).toBe(null);
  });
  it("identitas perangkat & takeover: ikut divalidasi, takeover tidak disimpan, extension lama tetap lolos", () => {
    const { receivedAt: _r, ...snap } = demoSnapshot(now);
    const dev = { id: "3f2a9c1e-0b7d-4c55-9e21-6a8f0d4b7c10", name: "Mac · 3F2A" };
    const r = IngestBody.safeParse({ ...snap, device: dev, takeover: true, known: true, excludeNames: ["Admin"] });
    expect(r.success).toBe(true);
    if (!r.success) return;
    const t = toSnapshot(r.data);
    expect(t.takeover).toBe(true);
    expect(t.known).toBe(true);
    expect(t.snapshot.device).toEqual(dev);
    expect(t.snapshot.excludeNames).toEqual(["Admin"]);
    expect((t.snapshot as unknown as { takeover?: unknown }).takeover).toBeUndefined();
    expect((t.snapshot as unknown as { known?: unknown }).known).toBeUndefined();
    // v1.2.1: tanpa device/takeover
    const old = IngestBody.safeParse(snap);
    expect(old.success && toSnapshot(old.data).snapshot.device).toBe(null);
    expect(old.success && toSnapshot(old.data).takeover).toBe(false);
    // id aneh → diabaikan, bukan menolak seluruh kiriman
    const bad = IngestBody.safeParse({ ...snap, device: { id: "<script>", name: "x" } });
    expect(bad.success && bad.data.device).toBe(null);
  });
  it("perangkat utama: hanya satu Chrome yang boleh mengganti data", () => {
    const A = { id: "aaaaaaaa-1111", name: "Mac · AAAA" };
    const B = { id: "bbbbbbbb-2222", name: "Windows · BBBB" };
    const inc = (device: typeof A | null, o: { takeover?: boolean; known?: boolean } = {}) => ({ device, takeover: !!o.takeover, known: !!o.known });
    const empty = { device: null, at: null, hasData: false };
    const legacy = { device: null, at: now, hasData: true }; // data dari extension < v1.2.2
    const withA = { device: A, at: now, hasData: true };
    expect(deviceGate(empty, inc(B))).toEqual({ ok: true }); // website masih kosong
    expect(deviceGate(legacy, inc(null))).toEqual({ ok: true }); // extension lama, sebelum reload
    expect(deviceGate(legacy, inc(A, { known: true }))).toEqual({ ok: true }); // Mac yang sama setelah reload ke v1.2.2
    const fresh = deviceGate(legacy, inc(B)); // komputer baru dipasang lebih dulu → tidak boleh mengosongkan data
    expect(fresh.ok === false && fresh.code).toBe("other-device");
    expect(deviceGate(legacy, inc(B, { takeover: true }))).toEqual({ ok: true });
    expect(deviceGate(withA, inc(A))).toEqual({ ok: true });
    const g = deviceGate(withA, inc(B, { known: true }));
    expect(g.ok).toBe(false);
    if (!g.ok) {
      expect(g.code).toBe("other-device");
      expect(g.primary).toEqual({ name: "Mac · AAAA", at: now });
      expect(g.error).toContain("Mac · AAAA");
      expect(g.error).toContain("9 Des");
    }
    expect(deviceGate(withA, inc(B, { takeover: true }))).toEqual({ ok: true }); // "Jadikan perangkat utama"
    const o = deviceGate(withA, inc(null, { takeover: true }));
    expect(o.ok === false && o.code).toBe("old-extension"); // versi lama tidak bisa mengambil alih
  });
  it("data contoh konsisten: tanggal lead pasti = tanggal WIB dari waktunya", () => {
    const s = demoSnapshot(now);
    for (const l of s.leads) if (l.certain) expect(l.day).toBe(dayKey(l.at, TZ));
    expect(s.leads.every((l) => l.at <= now)).toBe(true);
  });
});

describe("kunci sambungan extension", () => {
  it("Bearer menerima kunci turunan & password lama, menolak yang lain", async () => {
    const prev = process.env.ADMIN_PASSWORD;
    process.env.ADMIN_PASSWORD = "rahasia-uji";
    try {
      const { checkBearer, ingestToken } = await import("@/lib/admin-auth");
      const tok = ingestToken()!;
      expect(tok).toMatch(/^[a-f0-9]{64}$/);
      expect(tok).not.toContain("rahasia");
      expect(checkBearer(`Bearer ${tok}`)).toBe("ok");
      expect(checkBearer("Bearer rahasia-uji")).toBe("ok");
      expect(checkBearer("Bearer salah")).toBe("denied");
      expect(checkBearer(null)).toBe("denied");
      process.env.ADMIN_PASSWORD = "ganti";
      expect(checkBearer(`Bearer ${tok}`)).toBe("denied"); // ganti password = kunci lama tidak berlaku
    } finally {
      process.env.ADMIN_PASSWORD = prev;
    }
  });
});

describe("auto-sync & jangkauan sync", () => {
  const TZ2 = "Asia/Jakarta";
  const t = (iso: string) => Date.parse(iso);
  const a = { enabled: true, minutes: 60, startHour: 7, endHour: 22 };
  it("autoPlan: jadwal berikutnya mengikuti fase alarm & jam aktif", () => {
    const last = t("2026-12-10T14:21:58+07:00");
    const p = autoPlan(last, a, t("2026-12-10T14:50:00+07:00"), TZ2);
    expect(p.next).toBe(last + 3600e3);
    expect(p.late).toBe(false);
    // malam: berikutnya besok setelah jam 07.00, bukan tengah malam
    const night = autoPlan(t("2026-12-10T21:21:58+07:00"), a, t("2026-12-10T23:00:00+07:00"), TZ2);
    expect(new Date(night.next!).toISOString()).toBe("2026-12-11T00:21:58.000Z"); // 07.21 WIB
    expect(night.late).toBe(false);
    // jadwal 15.21 lewat jauh tanpa sync → tertunda (Chrome mati / laptop tidur)
    const late = autoPlan(last, a, t("2026-12-10T16:40:00+07:00"), TZ2);
    expect(late.late).toBe(true);
    expect(autoPlan(last, { ...a, enabled: false }, t("2026-12-10T16:40:00+07:00"), TZ2).next).toBe(null);
  });
  it("coverageGaps: hari lebih lama dari jangkauan dipisah dari celah yang diisi otomatis", () => {
    const days: Record<string, "full" | "partial"> = {};
    for (const d of ["2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29", "2026-11-30"]) days[d] = "full";
    const snap = {
      lastSync: 1,
      channels: [{ key: "wa", label: "WhatsApp", short: "WA", color: "", soft: "", source: "manychat" }],
      coverage: { wa: { days: { ...days, "2026-11-28": "partial" as const }, until: 1 } },
    } as Parameters<typeof coverageGaps>[0];
    const g = coverageGaps(snap, "2026-11-01", "2026-11-30", "2026-12-10", 14);
    expect(g.reach).toBe("2026-11-27");
    expect(g.old[0].days[0]).toBe("2026-11-01");
    expect(g.old[0].days.slice(-1)[0]).toBe("2026-11-25"); // 26 Nov sudah lengkap
    expect(g.recent).toEqual([{ channel: "wa", days: ["2026-11-28"] }]);
    // jangkauan 45 hari: semuanya masuk jangkauan
    expect(coverageGaps(snap, "2026-11-01", "2026-11-30", "2026-12-10", 45).old).toEqual([]);
  });
});

describe("leads model: kelengkapan data per channel", () => {
  const ch = (key: Lead["channel"], source: string) => ({ key, label: key, short: key, color: "", soft: "", source });
  const full = (a: string, b: string) => Object.fromEntries(dayRange(a, b).map((d) => [d, "full" as const]));

  it("inboxReach: titik lama dipertahankan selama kontaknya masih ada", () => {
    const a = lead({ key: "a", channel: "wa", day: "2026-11-15", lastActive: at("2026-11-15T13:38:00+07:00") });
    const b = lead({ key: "b", channel: "wa", day: "2026-11-20", lastActive: at("2026-11-20T09:00:00+07:00") });
    const r1 = inboxReach([a, b]);
    expect(r1.wa).toEqual({ at: a.lastActive, key: "a" });
    // kontak a chat lagi → lastActive-nya maju; batas tetap di titik lama
    const a2 = { ...a, lastActive: at("2026-12-14T10:00:00+07:00") };
    expect(inboxReach([a2, b], r1).wa).toEqual(r1.wa);
    // data diganti (kontak a hilang) → batas dihitung ulang
    expect(inboxReach([b], r1).wa.key).toBe("b");
  });

  it("completeness: inbox terpotong di channel ramai → lengkap mulai hari sesudah chat tertua", () => {
    const leads: Lead[] = [];
    // 15 lead/hari sejak 15 Nov; chat tertua yang terbaca 15 Nov 13.38; 3 kontak lama (chat lagi belakangan)
    for (const d of dayRange("2026-11-15", "2026-12-14")) for (let i = 0; i < 15; i++) leads.push(lead({ key: `w${d}${i}`, channel: "wa", day: d, lastActive: at(`${d}T20:00:00+07:00`) }));
    leads.push(lead({ key: "tua", channel: "wa", day: "2026-11-15", lastActive: at("2026-11-15T13:38:00+07:00") }));
    for (const d of ["2026-06-01", "2026-10-02", "2026-11-03"]) leads.push(lead({ key: `old${d}`, channel: "wa", day: d, lastActive: at("2026-12-01T10:00:00+07:00") }));
    // Messenger sepi: 4 lead/minggu, chat tertua 21 Sep, klaim lengkap sejak 17 Sep → kosong 17–21 Sep wajar
    for (const d of ["2026-09-21", "2026-09-23", "2026-09-25", "2026-09-26"]) leads.push(lead({ key: `f${d}`, channel: "fb", day: d, lastActive: at(`${d}T17:00:00+07:00`) }));
    const snap = {
      tz: TZ,
      leads,
      channels: [ch("wa", "manychat"), ch("fb", "meta")],
      coverage: { wa: { days: full("2026-08-18", "2026-12-15"), until: 1 }, fb: { days: full("2026-09-17", "2026-12-15"), until: 2 } },
    } as Parameters<typeof completeness>[0];
    const c = completeness(snap, "2026-12-15");
    expect(c.wa.cut).toBe(at("2026-11-15T13:38:00+07:00"));
    expect(c.wa.from).toBe("2026-11-16");
    expect(c.wa.before).toBe(15 + 1 + 3); // 15 Nov (hari batas, terbaca sebagian) + kontak lama yang chat lagi
    expect(c.fb).toMatchObject({ cut: null, from: "2026-09-17", holes: [] });

    // hari sebelum batas = sebagian, dan tidak dianggap celah yang bisa diisi sync
    const eff = effectiveCoverage(snap, c);
    expect(eff.wa.days["2026-11-15"]).toBe("partial");
    expect(eff.wa.days["2026-11-16"]).toBe("full");
    expect(eff.fb.days["2026-09-17"]).toBe("full");
    const g = coverageGaps({ ...snap, coverage: eff, lastSync: 1 }, "2026-10-01", "2026-10-31", "2026-12-15", 90, c);
    expect(g.recent).toEqual([]);
    expect(g.old).toEqual([]);
    expect(g.cut).toEqual([{ channel: "wa", days: dayRange("2026-10-01", "2026-10-31") }]);
  });

  it("completeness: celah sync sesudah batas lengkap dicatat sebagai holes", () => {
    const days = { ...full("2026-12-01", "2026-12-14"), "2026-12-05": "partial" as const };
    const c = completeness({ tz: TZ, leads: [], channels: [ch("ig", "meta")], coverage: { ig: { days, until: 1 } } }, "2026-12-15");
    expect(c.ig).toMatchObject({ from: "2026-12-01", cut: null, holes: ["2026-12-05"] });
  });
});
