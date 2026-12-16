"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setCarInventoryCode } from "../actions";

/**
 * Kode mobil di sheet Vehicle Inventory (MSB-…). Tersimpan saat kolom ditinggalkan atau Enter. Kode unit di website
 * ikut diganti ke kode ini (link lama dialihkan). sharedWith: mobil lain dengan kode yang sama (kode dobel di sheet).
 */
export function InventoryCodeInput({ id, value, sharedWith }: { id: string; value: string | null; sharedWith: string[] }) {
  const router = useRouter();
  const [saved, setSaved] = useState(value ?? "");
  const [text, setText] = useState(value ?? "");
  const [msg, setMsg] = useState<{ error: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const save = () => {
    if (text.trim().toUpperCase() === saved) {
      setText(saved);
      return;
    }
    setMsg(null);
    start(async () => {
      const res = await setCarInventoryCode(id, text);
      if (!res.ok) {
        setMsg({ error: true, text: res.error ?? "Gagal menyimpan" });
        return;
      }
      const code = res.code ?? "";
      setSaved(code);
      setText(code);
      setMsg({ error: false, text: res.id && res.id !== id ? `Kode unit diganti ${id} → ${res.id}` : code ? "Tersimpan" : "Kode dihapus" });
      if (res.id && res.id !== id) router.refresh(); // daftar memakai kode unit baru
    });
  };

  return (
    <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-micro">
      <label className="flex items-center gap-1.5 text-steel">
        Kode Vehicle Inventory
        <input
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setMsg(null);
          }}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          placeholder="MSB-…"
          disabled={pending}
          spellCheck={false}
          autoComplete="off"
          aria-describedby={`inv-${id}`}
          className="tnum h-7 w-[92px] rounded-[8px] border border-hairline bg-panel px-2 text-micro uppercase text-platinum placeholder:normal-case placeholder:text-steel/70"
        />
      </label>
      <span id={`inv-${id}`} aria-live="polite" className={msg?.error ? "text-sold" : "text-steel"}>
        {pending ? "Menyimpan…" : msg ? msg.text : saved ? "" : "belum diisi"}
      </span>
      {sharedWith.length > 0 && (
        <span className="text-sold">
          Kode dobel: juga dipakai {sharedWith.join(", ")}. Perbaiki di Vehicle Inventory, lalu isi kode yang benar di sini.
        </span>
      )}
    </span>
  );
}
