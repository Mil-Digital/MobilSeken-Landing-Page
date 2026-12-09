"use client";

// Grafik leads per hari, ditumpuk per channel (port dari drawChart di dashboard extension).
// Lebar mengikuti wadah; arahkan kursor / fokus ke batang untuk rincian, klik untuk daftar lead hari itu.

import { useEffect, useRef, useState } from "react";
import { fmt, fmtDay, type ChannelInfo, type Daily } from "@/lib/leads/model";

function niceStep(raw: number) {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1e-9))));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}

export function DailyChart({
  d,
  channels,
  coverageNote,
  onPick,
}: {
  d: Daily;
  channels: Record<string, ChannelInfo>;
  coverageNote: (day: string) => string;
  onPick: (day: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(0);
  const [hot, setHot] = useState<number | null>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const width = Math.max(320, W || 760);
  const H = 236;
  const padL = 34;
  const padR = 6;
  const padT = 22;
  const padB = 28;
  const n = d.days.length;
  const plotW = width - padL - padR;
  const plotH = H - padT - padB;
  const band = plotW / Math.max(1, n);
  const bw = Math.max(3, Math.min(24, band * 0.62));
  const maxV = Math.max(1, ...d.days.map((r) => r.total));
  const step = Math.max(1, niceStep(maxV / 4));
  const yMax = Math.ceil(maxV / step) * step;
  const y = (v: number) => padT + plotH - (v / yMax) * plotH;
  const ticks: number[] = [];
  for (let v = 0; v <= yMax + 1e-9; v += step) ticks.push(v);
  const labelEvery = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(plotW / 46))));
  const peakIdx = d.days.reduce((bi, r, i) => (r.total > d.days[bi].total ? i : bi), 0);
  const hr = hot != null ? d.days[hot] : null;

  return (
    <div className="chart" ref={host}>
      {W > 0 && (
        <svg width={width} height={H} role="img" aria-label="Grafik leads per hari per channel">
          {ticks.map((v) => (
            <g key={v}>
              <line x1={padL} x2={width - padR} y1={y(v)} y2={y(v)} stroke={v === 0 ? "#dedcd5" : "#efede8"} strokeWidth={1} />
              <text x={padL - 8} y={y(v) + 4} textAnchor="end">
                {fmt(v)}
              </text>
            </g>
          ))}
          {d.days.map((r, i) => {
            const cx = padL + band * i + band / 2;
            const x = cx - bw / 2;
            let base = y(0);
            const segs = d.channels.filter((c) => r.counts[c] > 0);
            const dd = +r.day.slice(8);
            const showLabel = i % labelEvery === 0 || i === n - 1;
            const skipLast = i === n - 1 && i % labelEvery !== 0 && labelEvery > 1 && (n - 1) % labelEvery < labelEvery / 2;
            return (
              <g key={r.day}>
                {segs.map((c, j) => {
                  const hgt = (r.counts[c] / yMax) * plotH;
                  const top = base - hgt;
                  const isTop = j === segs.length - 1;
                  const gap = !isTop && hgt > 3 ? 2 : 0;
                  const yy = top + gap;
                  const hh = Math.max(1, hgt - gap);
                  base = top;
                  const fill = channels[c]?.color ?? "#999";
                  if (isTop) {
                    const rr = Math.min(4, bw / 2, hh);
                    return (
                      <path
                        key={c}
                        fill={fill}
                        d={`M${x} ${yy + hh}V${yy + rr}Q${x} ${yy} ${x + rr} ${yy}H${x + bw - rr}Q${x + bw} ${yy} ${x + bw} ${yy + rr}V${yy + hh}Z`}
                      />
                    );
                  }
                  return <rect key={c} x={x} y={yy} width={bw} height={hh} fill={fill} />;
                })}
                {r.total > 0 && (i === peakIdx || i === n - 1) && n > 1 && (
                  <text className="cap" x={cx} y={y(r.total) - 6} textAnchor="middle">
                    {fmt(r.total)}
                  </text>
                )}
                {showLabel && !skipLast && (
                  <text x={cx} y={H - 8} textAnchor="middle">
                    {i === 0 || dd === 1 || n <= 10 ? fmtDay(r.day) : String(dd)}
                  </text>
                )}
                <rect
                  className={`hit${hot === i ? " on" : ""}`}
                  x={padL + band * i}
                  y={padT}
                  width={band}
                  height={plotH}
                  rx={6}
                  tabIndex={0}
                  role="button"
                  aria-label={`${fmtDay(r.day, "long")}: ${fmt(r.total)} lead`}
                  onMouseEnter={() => setHot(i)}
                  onFocus={() => setHot(i)}
                  onMouseLeave={() => setHot(null)}
                  onBlur={() => setHot(null)}
                  onClick={() => onPick(r.day)}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onPick(r.day))}
                />
              </g>
            );
          })}
        </svg>
      )}
      {hr && hot != null && (
        <div
          className="tip"
          style={{ left: Math.min(Math.max(padL + band * hot + band / 2, 90), width - 90), top: Math.max(60, y(hr.total) - 8) }}
        >
          <h4>{fmtDay(hr.day, "long")}</h4>
          {d.channels.map((c) => (
            <div className="r" key={c}>
              <span>
                <i style={{ background: channels[c]?.color }} />
                {channels[c]?.label ?? c}
              </span>
              <b>{fmt(hr.counts[c])}</b>
            </div>
          ))}
          <div className="r tot">
            <span>Total</span>
            <b>{fmt(hr.total)}</b>
          </div>
          {hr.approx > 0 && <div className="note">≈ {hr.approx} tanggal perkiraan</div>}
          <div className="note">{coverageNote(hr.day)} · klik untuk daftar</div>
        </div>
      )}
    </div>
  );
}
