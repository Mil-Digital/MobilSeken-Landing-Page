import { describe, expect, it } from "vitest";
import { carIdFromSlug, displayCode, isCarId, isLegacyId, normalizeInventoryCode, planRenames } from "../src/lib/inventory-code";
import { carFromPath } from "../src/lib/track";

describe("kode Vehicle Inventory (MSB-…)", () => {
  it("menyeragamkan tulisan bebas ke format sheet", () => {
    expect(normalizeInventoryCode("MSB-073")).toBe("MSB-073");
    expect(normalizeInventoryCode(" msb 73 ")).toBe("MSB-073");
    expect(normalizeInventoryCode("msb073")).toBe("MSB-073");
    expect(normalizeInventoryCode("MSB-0090")).toBe("MSB-090");
    expect(normalizeInventoryCode("MSB-1203")).toBe("MSB-1203");
  });

  it("kosong = hapus kode, selain MSB ditolak", () => {
    expect(normalizeInventoryCode("")).toBeNull();
    expect(normalizeInventoryCode("   ")).toBeNull();
    expect(normalizeInventoryCode(null)).toBeNull();
    expect(normalizeInventoryCode("MS-0012")).toBeUndefined();
    expect(normalizeInventoryCode("MSB-000")).toBeUndefined();
    expect(normalizeInventoryCode("Beetle")).toBeUndefined();
  });

  it("kode yang ditampilkan: MSB bila ada, selain itu kode website", () => {
    expect(displayCode({ id: "MS-0012", inventoryCode: "MSB-073" })).toBe("MSB-073");
    expect(displayCode({ id: "MS-0012", inventoryCode: null })).toBe("MS-0012");
    expect(displayCode({ id: "MS-0012" })).toBe("MS-0012");
  });
});

describe("kode unit = kode Vehicle Inventory", () => {
  it("mengenali kode unit MSB & kode sementara MS dari slug / URL", () => {
    expect(carIdFromSlug("MSB-073-volkswagen-beetle-12-bensin-at-2013")).toBe("MSB-073");
    expect(carIdFromSlug("msb-1203-honda")).toBe("MSB-1203");
    expect(carIdFromSlug("MSB-073")).toBe("MSB-073");
    expect(carIdFromSlug("MS-0012-volkswagen-beetle")).toBe("MS-0012");
    expect(carIdFromSlug("MSB-73-x")).toBeNull();
    expect(carIdFromSlug("beetle")).toBeNull();
    expect(carFromPath("/mobil/MSB-073-volkswagen-beetle")).toBe("MSB-073");
    expect(carFromPath("/mobil/MS-0045-honda-brio")).toBe("MS-0045");
    expect(carFromPath("/mobil/MSB-0731")).toBe("MSB-0731");
    expect(carFromPath("/")).toBeNull();
    expect(isCarId("MSB-073")).toBe(true);
    expect(isCarId("MS-0012")).toBe(true);
    expect(isCarId("MSB-73")).toBe(false);
    expect(isCarId("MS-12")).toBe(false);
    expect(isLegacyId("MS-0012")).toBe(true);
    expect(isLegacyId("MSB-073")).toBe(false);
  });

  it("rencana ganti kode: kode dobel & yang belum diisi tidak diganti", () => {
    const plan = planRenames([
      { id: "MS-0012", inventoryCode: "MSB-073" },
      { id: "MSB-090", inventoryCode: "MSB-090" }, // sudah memakai kode MSB
      { id: "MS-0025", inventoryCode: "MSB-074" },
      { id: "MS-0011", inventoryCode: "MSB-074" }, // kode dobel di Vehicle Inventory
      { id: "MS-0026", inventoryCode: null },
      { id: "MS-0030", inventoryCode: "MSB-090" }, // kode sudah jadi kode unit mobil lain
    ]);
    expect(plan.renames).toEqual([{ from: "MS-0012", to: "MSB-073" }]);
    expect(plan.skipped).toEqual([
      { id: "MS-0025", code: "MSB-074", reason: "kode MSB-074 juga dipakai MS-0011 — cek Vehicle Inventory" },
      { id: "MS-0011", code: "MSB-074", reason: "kode MSB-074 juga dipakai MS-0025 — cek Vehicle Inventory" },
      { id: "MS-0026", code: null, reason: "kode Vehicle Inventory belum diisi" },
      { id: "MS-0030", code: "MSB-090", reason: "kode MSB-090 juga dipakai MSB-090 — cek Vehicle Inventory" },
    ]);
  });
});
