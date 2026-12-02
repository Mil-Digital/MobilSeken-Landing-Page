import "server-only";

// Data contoh untuk melihat tampilan dashboard sebelum ada pengunjung asli.
// Hanya dipakai di laptop (next dev) lewat /admin?demo=1 — tidak pernah di production.

import { readStoredCars } from "@/lib/store/local";
import type { Range, Report } from "./report";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

export async function demoReport(range: Range): Promise<Report> {
  const rand = rng(range * 97);
  const stored = await readStoredCars();
  const today = new Date();
  const daily = Array.from({ length: range }, (_, i) => {
    const d = new Date(today);
    d.setDate(d.getDate() - (range - 1 - i));
    const wk = d.getDay() === 0 || d.getDay() === 6 ? 1.35 : 1;
    const sessions = Math.round((38 + i * (40 / range) + rand() * 22) * wk);
    const meta = Math.round(sessions * (0.52 + rand() * 0.14));
    return { day: d.toISOString().slice(0, 10), sessions, meta, leads: Math.round(sessions * (0.06 + rand() * 0.05)) };
  });
  const sum = (k: "sessions" | "meta" | "leads") => daily.reduce((s, x) => s + x[k], 0);
  const sessions = sum("sessions");
  const meta = sum("meta");
  const leads = sum("leads");
  const cars = stored.slice(0, 10).map((c, i) => {
    const views = Math.round((420 - i * 34) * (0.8 + rand() * 0.4) * (range / 30));
    return {
      id: c.id,
      name: `${c.brand} ${c.model}`,
      category: c.category,
      image: c.images[0]?.src ?? null,
      views,
      clicks: Math.round(views * 0.7),
      leads: Math.round(views * (0.05 + rand() * 0.05)),
    };
  });
  const hours = Array.from({ length: 24 }, (_, h) => {
    const base = h < 6 ? 4 : h < 9 ? 18 : h < 12 ? 46 : h < 14 ? 38 : h < 18 ? 52 : h < 22 ? 70 : 24;
    const s = Math.round(base * (0.85 + rand() * 0.3) * (range / 30) * 4);
    return { hour: h, sessions: s, leads: Math.round(s * 0.08) };
  });
  return {
    range,
    since: new Date(today.getTime() - 120 * 864e5).toISOString(),
    totals: {
      sessions: { now: sessions, prev: Math.round(sessions * 0.86) },
      visitors: { now: Math.round(sessions * 0.81), prev: Math.round(sessions * 0.7) },
      leads: { now: leads, prev: Math.round(leads * 0.78) },
      wa: Math.round(leads * 0.88),
      tel: leads - Math.round(leads * 0.88),
      clicks: Math.round(leads * 1.6),
      junk: Math.round(leads * 0.35),
      metaVisitors: { now: Math.round(meta * 0.85), prev: Math.round(meta * 0.7) },
      metaLeads: { now: Math.round(leads * 0.64), prev: Math.round(leads * 0.5) },
    },
    daily,
    channels: [
      { channel: "meta_ads", visitors: meta, leads: Math.round(leads * 0.56) },
      { channel: "direct", visitors: Math.round(sessions * 0.17), leads: Math.round(leads * 0.14) },
      { channel: "google", visitors: Math.round(sessions * 0.11), leads: Math.round(leads * 0.1) },
      { channel: "meta_organic", visitors: Math.round(sessions * 0.09), leads: Math.round(leads * 0.07) },
      { channel: "other", visitors: Math.round(sessions * 0.04), leads: Math.round(leads * 0.02) },
    ],
    meta: {
      platforms: [
        { name: "instagram", visitors: Math.round(meta * 0.63), clicks: Math.round(Math.round(leads * 0.4) * 1.3), leads: Math.round(leads * 0.4), junk: 0 },
        { name: "facebook", visitors: Math.round(meta * 0.34), clicks: Math.round(Math.round(leads * 0.22) * 1.3), leads: Math.round(leads * 0.22), junk: 0 },
        { name: "messenger", visitors: Math.round(meta * 0.03), clicks: Math.round(Math.round(leads * 0.02) * 1.3), leads: Math.round(leads * 0.02), junk: 0 },
      ],
      campaigns: [
        { name: "Stok SUV Desember", visitors: Math.round(meta * 0.46), clicks: Math.round(Math.round(leads * 0.31) * 1.3), leads: Math.round(leads * 0.31), junk: 0 },
        { name: "Retargeting Pengunjung", visitors: Math.round(meta * 0.28), clicks: Math.round(Math.round(leads * 0.2) * 1.3), leads: Math.round(leads * 0.2), junk: 0 },
        { name: "MPV Keluarga", visitors: Math.round(meta * 0.18), clicks: Math.round(Math.round(leads * 0.09) * 1.3), leads: Math.round(leads * 0.09), junk: 0 },
        { name: "Brand Awareness Bandung", visitors: Math.round(meta * 0.08), clicks: Math.round(Math.round(leads * 0.02) * 1.3), leads: Math.round(leads * 0.02), junk: 0 },
      ],
      ads: [
        { name: "Reels Pajero Sport", visitors: Math.round(meta * 0.3), clicks: Math.round(Math.round(leads * 0.2) * 1.3), leads: Math.round(leads * 0.2), junk: 0 },
        { name: "Carousel 10 SUV", visitors: Math.round(meta * 0.22), clicks: Math.round(Math.round(leads * 0.14) * 1.3), leads: Math.round(leads * 0.14), junk: 0 },
        { name: "Story Vellfire", visitors: Math.round(meta * 0.16), clicks: Math.round(Math.round(leads * 0.1) * 1.3), leads: Math.round(leads * 0.1), junk: 0 },
        { name: "Foto Showroom", visitors: Math.round(meta * 0.1), clicks: Math.round(Math.round(leads * 0.04) * 1.3), leads: Math.round(leads * 0.04), junk: 0 },
      ],
      adsets: [
        { name: "Bandung 25-45", visitors: Math.round(meta * 0.55), clicks: Math.round(Math.round(leads * 0.36) * 1.3), leads: Math.round(leads * 0.36), junk: 0 },
        { name: "Jabar Minat Otomotif", visitors: Math.round(meta * 0.45), clicks: Math.round(Math.round(leads * 0.26) * 1.3), leads: Math.round(leads * 0.26), junk: 0 },
      ],
      untagged: Math.round(sessions * 0.02),
    },
    geo: {
      since: new Date(today.getTime() - 20 * 864e5).toISOString(),
      cities: [
        ["Bandung", "JB", 0.38, 0.11], ["Jakarta", "JK", 0.2, 0.05], ["Bekasi", "JB", 0.09, 0.06], ["Tangerang", "BT", 0.08, 0.05],
        ["Cimahi", "JB", 0.05, 0.12], ["Garut", "JB", 0.04, 0.09], ["Bogor", "JB", 0.03, 0.04], ["Depok", "JB", 0.03, 0.04],
      ].map(([name, region, share, cr]) => {
        const v = Math.round(sessions * 0.8 * (share as number));
        return { name: name as string, region: region as string, visitors: v, meta: Math.round(v * 0.7), clicks: Math.round(v * (cr as number) * 1.3), leads: Math.round(v * (cr as number)) };
      }),
      regions: [
        ["JB", 0.62, 0.09], ["JK", 0.2, 0.05], ["BT", 0.1, 0.05], ["JT", 0.04, 0.03],
      ].map(([name, share, cr]) => {
        const v = Math.round(sessions * 0.8 * (share as number));
        return { name: name as string, region: null, visitors: v, meta: Math.round(v * 0.7), clicks: Math.round(v * (cr as number) * 1.3), leads: Math.round(v * (cr as number)) };
      }),
      unknown: Math.round(sessions * 0.01),
    },
    cars,
    buttons: [
      { type: "card_click", label: "stok", count: Math.round(sessions * 0.62) },
      { type: "wa_click", label: "bar-bawah", count: Math.round(leads * 0.46) },
      { type: "card_click", label: "hero", count: Math.round(sessions * 0.21) },
      { type: "photo_open", label: "galeri", count: Math.round(sessions * 0.18) },
      { type: "wa_click", label: "header", count: Math.round(leads * 0.2) },
      { type: "wa_click", label: "tombol-melayang", count: Math.round(leads * 0.14) },
      { type: "maps_click", label: "hero", count: Math.round(sessions * 0.04) },
      { type: "tel_click", label: "bar-bawah", count: Math.round(leads * 0.1) },
      { type: "nav", label: "Stok tersedia", count: Math.round(sessions * 0.05) },
    ],
    picks: [
      { type: "category", label: "SUV", count: Math.round(sessions * 0.24) },
      { type: "category", label: "MPV", count: Math.round(sessions * 0.11) },
      { type: "category", label: "Sedan", count: Math.round(sessions * 0.07) },
      { type: "brand", label: "Toyota", count: Math.round(sessions * 0.06) },
      { type: "brand", label: "Mitsubishi", count: Math.round(sessions * 0.04) },
      { type: "brand", label: "Honda", count: Math.round(sessions * 0.03) },
      { type: "filter", label: "harga", count: Math.round(sessions * 0.05) },
      { type: "filter", label: "harga, tahun", count: Math.round(sessions * 0.02) },
    ],
    hours,
    devices: [
      { device: "mobile", sessions: Math.round(sessions * 0.86) },
      { device: "desktop", sessions: Math.round(sessions * 0.12) },
      { device: "tablet", sessions: Math.round(sessions * 0.02) },
    ],
    funnel: { visitors: Math.round(sessions * 0.81), viewed: Math.round(sessions * 0.5), contacted: leads },
    recent: cars.slice(0, 6).map((c, i) => ({
      ts: new Date(today.getTime() - i * 2.7 * 3600e3).toISOString(),
      type: i % 4 === 3 ? "tel_click" : "wa_click",
      label: i % 2 ? "bar-bawah" : "detail",
      car: c.id,
      carName: c.name,
      channel: i % 3 === 2 ? "direct" : "meta_ads",
      platform: i % 3 === 2 ? null : i % 2 ? "facebook" : "instagram",
      campaign: i % 3 === 2 ? null : "Stok SUV Desember",
    })),
  };
}
