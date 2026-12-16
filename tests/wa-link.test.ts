import { describe, expect, it } from "vitest";
import { isWhatsAppLink } from "../src/lib/track";

describe("link WhatsApp", () => {
  it("mengenali semua bentuk link WA", () => {
    for (const h of [
      "https://wa.me/6282121356565?text=Halo",
      "https://api.whatsapp.com/send?phone=6282121356565",
      "https://web.whatsapp.com/send?phone=6282121356565",
      "whatsapp://send?phone=6282121356565",
      "https://l.facebook.com/l.php?u=https%3A%2F%2Fwa.me%2F6282121356565",
      "https://l.instagram.com/?u=https%3A%2F%2Fapi.whatsapp.com%2Fsend",
    ])
      expect(isWhatsAppLink(h), h).toBe(true);
  });
  it("bukan link WA", () => {
    for (const h of ["/mobil/MS-0008", "tel:+6282121356565", "https://maps.app.goo.gl/x", "https://evil.com/wa.me/1", "https://fakewhatsapp.com/"])
      expect(isWhatsAppLink(h), h).toBe(false);
  });
});

import { isJunkLead, MIN_DWELL_MS, REPEAT_MS } from "../src/lib/track";

describe("klik lead yang diabaikan", () => {
  const now = 1_800_000_000_000;
  it("terlalu cepat setelah halaman tampil", () => {
    expect(isJunkLead(400, undefined, now)).toBe(true);
    expect(isJunkLead(MIN_DWELL_MS, undefined, now)).toBe(false);
  });
  it("ulangan untuk mobil yang sama dalam 24 jam", () => {
    expect(isJunkLead(5000, now - 60_000, now)).toBe(true);
    expect(isJunkLead(5000, now - REPEAT_MS - 1, now)).toBe(false);
  });
});

import { cleanUtm } from "../src/lib/analytics/utm";

describe("parameter iklan ter-encode dua kali", () => {
  it("dirapikan tanpa merusak nama dengan +", () => {
    expect(cleanUtm("NV+%7C+Leads+-+Website+%7C+Mobil+Seken+%7C+ABO")).toBe("NV | Leads - Website | Mobil Seken | ABO");
    expect(cleanUtm("NV | Garasi Cici | SUV | Adv+ | 24-55")).toBe("NV | Garasi Cici | SUV | Adv+ | 24-55");
    expect(cleanUtm("NV+%7C+Garasi+Cici+%7C+SUV+%7C+Adv%2B+%7C+24-55")).toBe("NV | Garasi Cici | SUV | Adv+ | 24-55");
    expect(cleanUtm(null)).toBeNull();
  });
});

import { waLink, WA_SOURCE } from "../src/lib/site";

describe("pesan WhatsApp dari website", () => {
  const text = (href: string) => decodeURIComponent(new URL(href).searchParams.get("text") ?? "");
  it("selalu diakhiri penanda sumber iklan, tanpa link", () => {
    expect(WA_SOURCE).toBe("Source : ads");
    expect(text(waLink("Halo MS Garage, saya ingin tanya stok mobil."))).toBe("Halo MS Garage, saya ingin tanya stok mobil.\n\nSource : ads");
    expect(text(waLink())).toBe("Source : ads");
    expect(text(waLink("Kode unit: MS-0042"))).not.toMatch(/https?:/);
  });
});
