"use client";

// Pemilih tanggal (popover) — sama dengan dashboard extension: periode cepat di kiri, dua bulan berdampingan
// (satu bulan + lembar bawah di HP), jumlah lead per tanggal. Klik satu tanggal = satu hari, klik tanggal kedua
// = rentang. Mode `single`: klik langsung menerapkan (untuk koreksi tanggal lead). Keyboard: panah, Enter, Esc.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { addDays, dayRange, fmt, fmtDay, ID_MONTHS_LONG, rangeText, weekday } from "@/lib/leads/model";
import { Icon } from "./icons";

export type PickerPreset = { key: string; label: string; from: string; to: string };

type Props = {
  anchor: RefObject<HTMLElement | null>;
  from: string;
  to: string;
  max: string;
  presets?: PickerPreset[];
  single?: boolean;
  title?: string;
  counts: (a: string, b: string) => Record<string, number>;
  total?: (a: string, b: string) => number;
  onApply: (key: string, a: string, b: string) => void;
  onClose: () => void;
};

const DOW = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
const monthKey = (d: string) => d.slice(0, 7);
function addMonths(mk: string, n: number) {
  let [y, m] = mk.split("-").map(Number);
  m += n;
  while (m < 1) {
    m += 12;
    y--;
  }
  while (m > 12) {
    m -= 12;
    y++;
  }
  return `${y}-${String(m).padStart(2, "0")}`;
}
const firstOf = (mk: string) => `${mk}-01`;
const lastOf = (mk: string) => addDays(firstOf(addMonths(mk, 1)), -1);
const sorted = (x: string, y: string): [string, string] => (x <= y ? [x, y] : [y, x]);

function useNarrow() {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(max-width: 699px)");
    const on = () => setNarrow(q.matches);
    on();
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return narrow;
}

export function DatePicker({ anchor, from, to, max, presets = [], single, title, counts, total, onApply, onClose }: Props) {
  const narrow = useNarrow();
  const n = narrow || single ? 1 : 2;
  const [a, setA] = useState(from);
  const [b, setB] = useState(to);
  const [picking, setPicking] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const [focus, setFocus] = useState(to);
  const [view, setView] = useState(() => addMonths(monthKey(to), -(n - 1)));
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  // layar berubah sempit/lebar: tampilkan ulang bulan yang memuat tanggal akhir
  useEffect(() => setView(addMonths(monthKey(to), -(n - 1))), [n, to]);
  const months = useMemo(() => Array.from({ length: n }, (_, i) => addMonths(view, i)), [view, n]);
  const cnt = useMemo(() => counts(firstOf(months[0]), lastOf(months[months.length - 1])), [counts, months]);
  const [sa, sb] = picking && hover ? sorted(a, hover) : [a, b];

  const place = useCallback(() => {
    const el = box.current;
    const r = anchor.current?.getBoundingClientRect();
    if (!el || !r || narrow) return setPos(null);
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let left = r.right - w;
    if (left < 12) left = Math.min(r.left, window.innerWidth - w - 12);
    left = Math.max(12, left);
    let top = r.bottom + 8;
    if (top + h > window.innerHeight - 12 && r.top - h - 8 > 12) top = r.top - h - 8;
    setPos({ left: Math.round(left), top: Math.round(Math.max(12, top)) });
  }, [anchor, narrow]);
  useLayoutEffect(place, [place, months]);
  useEffect(() => {
    const out = (e: MouseEvent) => {
      if (box.current?.contains(e.target as Node) || anchor.current?.contains(e.target as Node)) return;
      onClose();
    };
    document.addEventListener("mousedown", out, true);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      document.removeEventListener("mousedown", out, true);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [anchor, onClose, place]);
  useEffect(() => {
    box.current?.querySelector<HTMLButtonElement>(`.dp-d[data-day="${focus}"]`)?.focus({ preventScroll: true });
  }, [focus, view]);

  function apply(key?: string, x = a, y = b) {
    const [p, q] = sorted(x, y);
    const match = key || presets.find((pr) => pr.from === p && pr.to === q)?.key || "custom";
    onApply(match, p, q);
  }
  function pick(day: string) {
    if (day > max) return;
    if (single) return apply("custom", day, day);
    if (!picking) {
      setA(day);
      setB(day);
      setPicking(true);
    } else {
      const [p, q] = sorted(a, day);
      setA(p);
      setB(q);
      setPicking(false);
    }
    setHover(null);
    setFocus(day);
  }
  function onKey(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      return onClose();
    }
    const day = (e.target as HTMLElement).closest<HTMLElement>(".dp-d")?.dataset.day;
    if (!day) return;
    const step = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 } as Record<string, number>)[e.key];
    if (step) {
      e.preventDefault();
      let next = addDays(day, step);
      if (next > max) next = max;
      if (monthKey(next) < months[0]) setView(addMonths(view, -1));
      else if (monthKey(next) > months[months.length - 1]) setView(addMonths(view, 1));
      if (picking) setHover(next);
      setFocus(next);
    } else if (e.key === "Enter" && e.shiftKey && !single) {
      e.preventDefault();
      apply();
    }
  }

  const days = dayRange(sa, sb).length;
  const sum = total ? total(sa, sb) : null;

  return (
    <>
      {narrow && <div className="dp-scrim on" onClick={onClose} />}
      <div
        ref={box}
        className={`dp${narrow ? " sheet" : ""}${single ? " single" : ""}`}
        role="dialog"
        aria-label={title || "Pilih tanggal"}
        style={narrow ? undefined : pos ? { left: pos.left, top: pos.top } : { visibility: "hidden", left: 0, top: 0 }}
        onKeyDown={onKey}
        onMouseLeave={() => setHover(null)}
      >
        {presets.length > 0 && (
          <div className="dp-side" role="group" aria-label="Periode cepat">
            <div className="dp-cap">Periode cepat</div>
            {presets.map((p) => (
              <button
                type="button"
                key={p.key}
                className={`dp-pre${!picking && p.from === a && p.to === b ? " on" : ""}`}
                onClick={() => apply(p.key, p.from, p.to)}
              >
                <span>{p.label}</span>
                <small>{p.from === p.to ? fmtDay(p.from) : `${fmtDay(p.from)} – ${fmtDay(p.to)}`}</small>
              </button>
            ))}
          </div>
        )}
        <div className="dp-main">
          {title && <div className="dp-title">{title}</div>}
          <div className="dp-months">
            {months.map((mk, i) => {
              const [y, m] = mk.split("-").map(Number);
              const lead = (weekday(firstOf(mk)) + 6) % 7;
              return (
                <div className="dp-m" key={mk}>
                  <div className="dp-mh">
                    {i === 0 ? (
                      <button type="button" className="dp-nav" aria-label="Bulan sebelumnya" onClick={() => setView(addMonths(view, -1))}>
                        <Icon name="chevL" size={16} />
                      </button>
                    ) : (
                      <span className="dp-nav-sp" />
                    )}
                    <b>
                      {ID_MONTHS_LONG[m - 1]} {y}
                    </b>
                    {i === months.length - 1 ? (
                      <button
                        type="button"
                        className="dp-nav"
                        aria-label="Bulan berikutnya"
                        disabled={addMonths(mk, 1) > monthKey(max)}
                        onClick={() => setView(addMonths(view, 1))}
                      >
                        <Icon name="chevR" size={16} />
                      </button>
                    ) : (
                      <span className="dp-nav-sp" />
                    )}
                  </div>
                  <div className="dp-g" role="grid">
                    {DOW.map((d) => (
                      <span key={d} className="dp-dow" role="columnheader">
                        {d}
                      </span>
                    ))}
                    {Array.from({ length: lead }, (_, k) => (
                      <span key={`p${k}`} className="dp-pad" />
                    ))}
                    {dayRange(firstOf(mk), lastOf(mk)).map((day) => {
                      const c = cnt[day] || 0;
                      const dis = day > max;
                      const inR = day >= sa && day <= sb;
                      const cls = [
                        "dp-d",
                        inR && sa !== sb ? "in" : "",
                        day === sa ? "start" : "",
                        day === sb ? "end" : "",
                        day === max ? "today" : "",
                        picking && hover && inR ? "preview" : "",
                      ]
                        .filter(Boolean)
                        .join(" ");
                      return (
                        <button
                          type="button"
                          key={day}
                          className={cls}
                          data-day={day}
                          tabIndex={day === focus ? 0 : -1}
                          disabled={dis}
                          aria-selected={inR}
                          aria-label={`${fmtDay(day, "long")}${dis ? "" : ` · ${fmt(c)} lead`}`}
                          onClick={() => pick(day)}
                          onMouseEnter={() => picking && !dis && setHover(day)}
                        >
                          <span className="n">{+day.slice(8)}</span>
                          <span className="c">{c && !dis ? fmt(c) : ""}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
          {!single && (
            <div className="dp-foot">
              <div className="dp-sel" aria-live="polite">
                <b>{rangeText(sa, sb)}</b>
                <small>
                  {days === 1 ? "1 hari" : `${fmt(days)} hari`}
                  {sum != null && ` · ${fmt(sum)} lead`}
                  {picking && " · klik tanggal akhir, atau Terapkan untuk satu hari"}
                </small>
              </div>
              <div className="dp-act">
                <button type="button" className="btn sm" onClick={onClose}>
                  Batal
                </button>
                <button type="button" className="btn sm dark" onClick={() => apply()}>
                  Terapkan
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
