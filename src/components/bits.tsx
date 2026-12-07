import { useEffect, useState } from "react";
import { curveById, type CurveId } from "../curves";

export const pct = (p: number) => `${Math.round(p * 100)}%`;
export const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n < 100 ? 2 : 0 });
export const shortHex = (h: string, n = 6) => (h.length <= n * 2 + 4 ? h : `${h.slice(0, n + 2)}…${h.slice(-n)}`);
export const year = (t: number) => new Date(t * 1000).getUTCFullYear();
export const dateStr = (t: number) => new Date(t * 1000).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });

export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function Countdown({ deadline }: { deadline: number }) {
  const now = useNow();
  let s = Math.max(0, deadline - Math.floor(now / 1000));
  const days = Math.floor(s / 86400); s %= 86400;
  const h = Math.floor(s / 3600); s %= 3600;
  const m = Math.floor(s / 60); s %= 60;
  const cells: [number, string][] = [[days, "days"], [h, "hrs"], [m, "min"], [s, "sec"]];
  return (
    <div className="countdown" aria-label="Time left until the deadline">
      {cells.map(([v, l]) => (
        <div key={l} className="countdown__cell">
          <b>{l === "days" ? v.toLocaleString() : String(v).padStart(2, "0")}</b>
          <span>{l}</span>
        </div>
      ))}
    </div>
  );
}

export function CurveSticker({ curve, big }: { curve: CurveId; big?: boolean }) {
  const c = curveById(curve);
  return (
    <span className={`sticker ${big ? "sticker--big" : ""}`} style={{ background: `var(${c.color})` }}>
      <span aria-hidden>{c.emoji}</span> {c.name}
    </span>
  );
}

export function Sparkline({ data, w = 220, h = 60, stroke = "var(--ink)" }: { data: number[]; w?: number; h?: number; stroke?: string }) {
  const max = Math.max(...data), min = Math.min(...data);
  const pad = 4;
  const pts = data.map((v, i) => {
    const x = pad + (i / (data.length - 1)) * (w - pad * 2);
    const y = pad + (1 - (v - min) / (max - min || 1)) * (h - pad * 2);
    return [x, y];
  });
  const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const [lx, ly] = pts[pts.length - 1];
  return (
    <svg className="sparkline" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden>
      <path d={`${d} L${w - pad},${h} L${pad},${h} Z`} fill="var(--c-tangerine)" opacity="0.18" />
      <path d={d} fill="none" stroke={stroke} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={lx} cy={ly} r="5" fill="var(--c-tomato)" stroke="var(--ink)" strokeWidth="2.5" />
    </svg>
  );
}

/** Half-donut gauge showing the market's odds of a break. */
export function BreakOMeter({ p }: { p: number }) {
  const angle = -90 + p * 180;
  return (
    <div className="meter">
      <svg viewBox="0 0 200 116" aria-label={`Market odds of a break: ${pct(p)}`}>
        <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="var(--ink)" strokeWidth="26" strokeLinecap="round" />
        <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="var(--c-mint)" strokeWidth="18" strokeLinecap="round" />
        <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="var(--c-tomato)" strokeWidth="18" strokeLinecap="round" pathLength={100} strokeDasharray={`${p * 100} 100`} />
        <g style={{ transform: `rotate(${angle}deg)`, transformOrigin: "100px 100px", transition: "transform .6s cubic-bezier(.3,1.6,.5,1)" }}>
          <path d="M96 100 L100 34 L104 100 Z" fill="var(--ink)" />
        </g>
        <circle cx="100" cy="100" r="11" fill="var(--c-lemon)" stroke="var(--ink)" strokeWidth="5" />
      </svg>
      <div className="meter__labels"><span>NO</span><span>YES</span></div>
    </div>
  );
}

/** A small icon button that copies `text`, showing a check mark for a moment. */
export function CopyIcon({ text, what = "value" }: { text: string; what?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={`copy-icon ${done ? "copy-icon--done" : ""}`}
      aria-label={done ? "Copied" : `Copy ${what}`}
      title={done ? "Copied!" : `Copy ${what}`}
      onClick={() => {
        navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        }, () => {});
      }}
    >
      {done ? (
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      ) : (
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
          <rect x="5" y="5" width="9" height="9" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="M11 3.5V3a1.5 1.5 0 0 0-1.5-1.5h-6A1.5 1.5 0 0 0 2 3v6a1.5 1.5 0 0 0 1.5 1.5H4" fill="none" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      )}
    </button>
  );
}
