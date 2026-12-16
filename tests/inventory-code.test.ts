import { describe, expect, it } from "vitest";
import { displayCode, normalizeInventoryCode } from "../src/lib/inventory-code";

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
