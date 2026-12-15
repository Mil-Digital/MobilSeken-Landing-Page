import { describe, expect, it } from "vitest";
import { buildFamilies, familyKey, matchUnit, unitIndex, type CatalogCar } from "../src/lib/leads/units";

const car = (id: string, brand: string, model: string, year: number, olxTitle: string | null = null, category: string | null = "SUV"): CatalogCar => ({
  id,
  brand,
  model,
  year,
  status: "ready",
  category,
  price: 300_000_000,
  olxTitle,
});

const CARS: CatalogCar[] = [
  car("MS-1", "Volkswagen", "Tiguan Allspace", 2021),
  car("MS-2", "Volkswagen", "Tiguan Allspace", 2021),
  car("MS-3", "Toyota", "Kijang Innova", 2023, null, "MPV"),
  car("MS-4", "Toyota", "Avanza", 2023, null, "MPV"),
  car("MS-5", "Fiat", "Abarth", 2014, "Rare! Abarth 500 AT (D) Turbo 2014/2016 Sunroof Fiat Turismo 595", "Sedan"),
  car("MS-6", "Mercedes-Benz", "CLA200", 2017, null, "Sedan"),
  car("MS-7", "Mercedes-Benz", "C250", 2016, null, "Sedan"),
  car("MS-8", "Honda", "CR-V", 2021),
  car("MS-9", "Mini", "Cooper 5 Door", 2015, null, "Sedan"),
  car("MS-10", "Mini", "Cooper S Hatchback", 2020, null, "Sedan"),
  car("MS-11", "Kia", "Grand Sedona", 2017, null, "MPV"),
  car("MS-12", "Wuling", "Cloud EV", 2024, "Wuling Cloud EV Pro 2024/2025 (D) 460km Listrik"),
  car("MS-13", "Jeep", "Sahara", 2011),
];
const idx = unitIndex(CARS);
const fam = (unit: string) => {
  const m = matchUnit(unit, idx);
  return "family" in m ? m.family : `lain:${m.label}`;
};

describe("unit chat → mobil katalog", () => {
  it("mengelompokkan unit per model", () => {
    const f = buildFamilies(CARS);
    const tiguan = f.find((x) => x.key === familyKey(CARS[0]))!;
    expect(tiguan.name).toBe("Volkswagen Tiguan Allspace");
    expect(tiguan.units).toHaveLength(2);
    expect(f.find((x) => x.key === "mini:cooper")!.name).toBe("Mini Cooper");
    expect(f.find((x) => x.key === "kia:sedona")!.category).toBe("MPV");
  });

  it("mencocokkan nama unit dari extension, dengan/tanpa tahun & sebutan lain", () => {
    expect(fam("Volkswagen Tiguan 2021")).toBe("volkswagen:tiguan");
    expect(fam("VW Tiguan")).toBe("volkswagen:tiguan");
    expect(fam("Toyota Innova Zenix 2023")).toBe("toyota:innova");
    expect(fam("Toyota Kijang")).toBe("toyota:innova");
    expect(fam("Toyota Veloz 2023")).toBe("toyota:avanza");
    expect(fam("Fiat 500 2014")).toBe("fiat:abarth");
    expect(fam("Mercedes-Benz CLA")).toBe("mercedesbenz:cla200");
    expect(fam("Mercy C250 2016")).toBe("mercedesbenz:c250");
    expect(fam("Honda CRV")).toBe("honda:crv");
    expect(fam("MINI Cooper S 2020")).toBe("mini:cooper");
    expect(fam("Kia Sedona")).toBe("kia:sedona");
    expect(fam("Jeep Wrangler 2011")).toBe("jeep:sahara");
  });

  it("judul iklan OLX cocok persis ke mobilnya", () => {
    expect(fam("Wuling Cloud EV Pro 2024/2025 (D) 460km Listrik")).toBe("wuling:cloud");
    expect(fam("Rare! Abarth 500 AT (D) Turbo 2014/2016 Sunroof Fiat Turismo 595")).toBe("fiat:abarth");
  });

  it("unit di luar stok tidak dipaksa cocok", () => {
    expect(fam("Mercedes-Benz C200 2016")).toBe("lain:Mercedes-Benz C200");
    expect(fam("Mercedes-Benz GLA")).toBe("lain:Mercedes-Benz GLA");
    expect(fam("Honda Jazz 2013")).toBe("lain:Honda Jazz");
    expect(fam("Honda HR-V 2019")).toBe("lain:Honda HR-V");
    expect(fam("Wuling Air ev")).toBe("lain:Wuling Air ev");
    expect(fam("Piagio Vespa GTS 250 Italy 2013 / 2014 (B)")).toBe("lain:Piagio Vespa GTS");
    // satu kelompok untuk penulisan berbeda
    const a = matchUnit("Mitsubishi Xpander Cross 2021", idx);
    const b = matchUnit("Mitsubishi Xpander", idx);
    expect("other" in a && "other" in b && a.other === b.other).toBe(true);
  });
});
