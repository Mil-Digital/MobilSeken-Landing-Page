import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { carPath } from "@/lib/cars";
import { priceShort } from "@/lib/format";
import { olxSellerIds } from "@/lib/olx/sellers";
import { recentOlxRuns } from "@/lib/olx/sync-log";
import { olxStatusLabel } from "@/lib/olx/sync-plan";
import { readStoredCars } from "@/lib/store/local";
import { CategorySelect } from "../category-select";
import { RefreshButton } from "../refresh-button";
import { StatusSelect } from "../status-select";
import { AutoSyncStatus } from "./auto-sync";
import { planRenames } from "@/lib/inventory-code";
import { InventoryCodeInput } from "./inventory-code";
import { RenameAll } from "./rename-all";
import { OlxSync } from "./olx-sync";

// "Sync dengan OLX" (server action di halaman ini) bisa memproses puluhan foto sampul pada sync pertama.
export const maxDuration = 300;

export default function AdminCatalog() {
  return (
    <div>
      <h1 className="wide-section text-title text-platinum">Katalog mobil</h1>
      <p className="mt-2 max-w-[60ch] text-body text-steel">
        Katalog disamakan dengan iklan OLX MS Garage secara otomatis tiap jam, termasuk menambahkan iklan mobil baru beserta
        foto dan deskripsinya. Tekan <strong className="text-platinum">Sync dengan OLX</strong> untuk menyamakan sekarang
        juga. Satu iklan saja juga bisa lewat tombol{" "}
        <strong className="text-platinum">Kirim ke MS Garage</strong> di halaman iklan OLX (
        <Link href="/admin/tombol" className="text-[var(--accent-text)] underline underline-offset-4">
          cara pasang
        </Link>
        ).
      </p>
      <Suspense fallback={<p className="mt-8 text-body text-steel">Memuat…</p>}>
        <CarList />
      </Suspense>
    </div>
  );
}

async function CarList() {
  await connection(); // selalu baca data terbaru
  const [cars, runs] = await Promise.all([readStoredCars(), recentOlxRuns(40)]);
  if (cars.length === 0) {
    return (
      <div className="mt-8 rounded-[18px] border border-dashed border-hairline bg-cabin p-6 text-body text-steel">
        Belum ada mobil hasil impor. Selama katalog kosong, landing page menampilkan data contoh.
      </div>
    );
  }
  const onCode = cars.filter((c) => c.inventoryCode && c.inventoryCode === c.id).length;
  const plan = planRenames(cars);
  const sameCode = (c: (typeof cars)[number]) =>
    c.inventoryCode ? cars.filter((o) => o.id !== c.id && o.inventoryCode === c.inventoryCode).map((o) => o.id) : [];
  return (
    <>
    <OlxSync sellers={olxSellerIds()} knownIds={cars.map((c) => c.olx.listingId).filter(Boolean)}>
      <AutoSyncStatus runs={runs} />
    </OlxSync>
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-[14px] bg-panel p-3">
      <p className="text-micro text-steel">
        Landing page menampilkan {cars.filter((c) => c.status !== "sold").length} mobil di daftar ini (kecuali yang berstatus
        Terjual). Perubahan muncul otomatis dalam ±1 menit. {onCode} dari {cars.length} mobil sudah memakai kode Vehicle
        Inventory (MSB-…) sebagai kode unit: di alamat halaman, pesan WhatsApp, feed katalog Meta, dan Advertising Log.
        Mobil baru dari OLX memakai kode sementara MS-00xx sampai kode MSB-nya diisi.
      </p>
      <RefreshButton />
    </div>
    <RenameAll ready={plan.renames.length} skipped={plan.skipped.map((x) => ({ id: x.id, reason: x.reason }))} />
    <ul className="mt-4 grid gap-3">
      {cars.map((c) => (
        <li key={c.id} className="flex items-center gap-3 rounded-[16px] border border-hairline bg-cabin p-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={c.images[0]?.src} alt="" className="h-16 w-20 shrink-0 rounded-[10px] object-cover" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-body font-semibold text-platinum">
              {c.brand} {c.model} {c.year}
            </p>
            <p className="tnum mt-0.5 text-micro text-steel">
              {c.id}
              {c.inventoryCode && c.inventoryCode !== c.id ? ` → ${c.inventoryCode}` : ""} · {priceShort(c.price)} · {c.images.length} foto
            </p>
            <p className="mt-0.5 truncate text-micro text-steel">
              {c.olx.status && c.olx.status !== "active" && (
                <span className="mr-1.5 rounded-full bg-sold/10 px-2 py-0.5 text-[11px] font-medium text-sold">
                  OLX: {olxStatusLabel(c.olx.status)}
                </span>
              )}
              Sinkron {new Date(c.olx.syncedAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" })}
            </p>
            <InventoryCodeInput id={c.id} value={c.inventoryCode ?? null} sharedWith={sameCode(c)} />
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1 text-micro">
            <span className="flex gap-1.5">
              <CategorySelect id={c.id} value={c.category} />
              <StatusSelect key={c.status} id={c.id} value={c.status} />
            </span>
            <Link href={carPath(c)} className="text-[var(--accent-text)] underline underline-offset-4">
              Lihat di web
            </Link>
            <a href={c.olx.url} target="_blank" rel="noopener" className="text-steel underline underline-offset-4">
              Iklan OLX
            </a>
          </div>
        </li>
      ))}
    </ul>
    </>
  );
}
