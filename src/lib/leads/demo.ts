// Data contoh untuk /admin/leads?demo=1 (hanya di luar produksi): nama & nomor fiktif, angka acak tetap (seed).

import { addDays, dayKey, DAY, HOUR, MIN, type ChannelInfo, type ChannelKey, type Lead, type Snapshot } from "./model";

const CHANNELS: ChannelInfo[] = [
  { key: "wa", label: "WhatsApp", short: "WA", source: "manychat", color: "#008a17", soft: "#e3f4e6" },
  { key: "ig", label: "Instagram", short: "IG", source: "meta", color: "#e24d8b", soft: "#fce8f1" },
  { key: "fb", label: "Messenger", short: "FB", source: "meta", color: "#257de0", soft: "#e4effc" },
  { key: "olx", label: "OLX", short: "OLX", source: "olx", color: "#f2a600", soft: "#fdf3d9" },
];
const NAMES = ["Andi Pratama", "Budi Santoso", "Citra Lestari", "Dedi Kurnia", "Eka Saputra", "Fajar Nugraha", "Gita Permata", "Hendra Wijaya", "Indah Sari", "Joko Susilo", "Kiki Amalia", "Lutfi Hakim", "Maya Anggraini", "Nanda Putra", "Oki Firmansyah", "Putri Ayu", "Rizal Fauzi", "Sinta Dewi", "Taufik Hidayat", "Wulan Sari"];
const UNITS = ["Toyota Innova Reborn 2019", "Honda HR-V 2018", "Mitsubishi Pajero Sport 2017", "Toyota Fortuner 2016", "Honda Jazz 2015", "Suzuki Ertiga 2020", "Toyota Avanza 2019", "Mazda CX-5 2017"];
const SNIPPETS = ["Masih ada kak?", "Bisa nego?", "Lokasi di mana ya?", "Boleh minta foto interior?", "Pajak hidup?", "Bisa kredit?", "Halo, unit ini ready?", "Kilometer berapa?"];

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

export function demoSnapshot(now: number, tz = "Asia/Jakarta"): Snapshot & { receivedAt: number } {
  const r = rng(20261209);
  const today = dayKey(now, tz);
  const leads: Lead[] = [];
  const perDay: Record<ChannelKey, number> = { wa: 9, ig: 2.5, fb: 3, olx: 1.6, mc_ig: 0, mc_tt: 0 };
  let n = 0;
  for (let i = 59; i >= 0; i--) {
    const day = addDays(today, -i);
    const base = new Date(`${day}T00:00:00+07:00`).getTime();
    for (const c of CHANNELS) {
      const k = Math.max(0, Math.round(perDay[c.key] * (0.45 + r() * 1.1) * (i === 0 ? 0.6 : 1)));
      for (let j = 0; j < k; j++) {
        const at = base + (8 + r() * 13) * HOUR;
        if (at > now) continue;
        const exact = c.key === "wa" || r() > 0.25;
        const approx = !exact && r() > 0.7;
        const name = NAMES[Math.floor(r() * NAMES.length)];
        const unit = c.key === "olx" || r() > 0.55 ? UNITS[Math.floor(r() * UNITS.length)] : null;
        const id = String(1_000_000 + n++);
        const excluded = r() > 0.97 ? ("user" as const) : null;
        leads.push({
          key: `${c.source}:${c.key}:${id}`,
          source: c.source,
          channel: c.key,
          day: approx ? addDays(day, r() > 0.5 ? 0 : -1) : day,
          certain: !approx,
          at,
          start: approx ? at - 20 * HOUR : exact ? at : at - 30 * MIN,
          end: approx ? at + 4 * HOUR : exact ? at : at + 30 * MIN,
          precision: exact ? "exact" : approx ? "day" : "hour",
          timeSrc: exact ? (c.key === "wa" ? "created:manychat-api" : "created:net") : "activity",
          accuracy: exact ? { level: "exact", label: "Tepat" } : approx ? { level: "approx", label: "Perkiraan (±1 hari)" } : { level: "good", label: "Tanggal pasti" },
          name,
          extId: id,
          phone: c.key === "wa" ? `+62 812-0000-${String(1000 + (n % 9000)).slice(0, 4)}` : null,
          handle: c.key === "ig" ? `@${name.split(" ")[0].toLowerCase()}${n % 100}` : null,
          unit,
          snippet: SNIPPETS[Math.floor(r() * SNIPPETS.length)],
          adReply: (c.key === "ig" || c.key === "fb") && r() > 0.45,
          link: null,
          lastActive: Math.min(now, at + r() * 3 * DAY),
          firstSeen: Math.min(now, at + r() * 2 * HOUR),
          counted: !excluded,
          excluded,
          manualDay: null,
          reeng: i > 20 && r() > 0.93 ? [{ at: at + 15 * DAY, gapDays: 15, day: addDays(day, 15), certain: true }] : [],
        });
      }
    }
  }
  const coverage: Snapshot["coverage"] = {};
  const lastSync = now - 25 * MIN;
  for (const c of CHANNELS) {
    const days: Record<string, "full" | "partial"> = {};
    for (let i = 59; i >= 0; i--) days[addDays(today, -i)] = c.key === "olx" && i === 3 ? "partial" : "full";
    coverage[c.key] = { days, until: lastSync };
  }
  const src = (status: string, added: number) => ({ status, error: null, added, notes: [] });
  return {
    v: 1,
    app: "1.1.0",
    tz,
    pushedAt: lastSync + 40_000,
    receivedAt: lastSync + 41_000,
    lastSync,
    reengageDays: 14,
    detectAds: true,
    autoSync: { enabled: true, minutes: 60, startHour: 7, endHour: 22 },
    channels: CHANNELS,
    sources: {
      manychat: { label: "ManyChat", enabled: true, url: "https://app.manychat.com/" },
      meta: { label: "Meta Business Suite", enabled: true, url: "https://business.facebook.com/latest/inbox" },
      olx: { label: "OLX", enabled: true, url: "https://www.olx.co.id/chat" },
    },
    coverage,
    syncLog: Array.from({ length: 8 }, (_, i) => ({
      trigger: i % 3 === 1 ? "manual" : "auto",
      startedAt: lastSync - i * HOUR - 90_000,
      finishedAt: lastSync - i * HOUR,
      sources: { manychat: src("done", i ? 1 : 2), meta: src("done", i % 2), olx: src(i === 2 ? "partial" : "done", i === 0 ? 1 : 0) },
    })),
    leads,
  };
}
