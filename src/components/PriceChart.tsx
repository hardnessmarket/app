import { useMemo, useRef, useState } from "react";
import type { PricePoint } from "../chain/pool";
import { pct } from "./bits";

const RANGES = [
  { label: "1D", span: 86400 },
  { label: "1W", span: 7 * 86400 },
  { label: "1M", span: 30 * 86400 },
  { label: "All", span: Infinity },
] as const;

const W = 520, H = 190;
const PAD = { l: 40, r: 12, t: 12, b: 26 };

/** Index of the last point at or before time t (points are sorted by time). */
function lastAtOrBefore(pts: PricePoint[], t: number) {
  let lo = 0, hi = pts.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (pts[mid].t <= t) lo = mid; else hi = mid - 1; }
  return lo;
}

/**
 * At most a few points per pixel column: for each column keep the lowest, the highest and the
 * last price (in time order), so spikes still show while thousands of trades draw as fast as a few.
 */
function perPixel(pts: PricePoint[], columns = W - PAD.l - PAD.r): PricePoint[] {
  if (pts.length <= columns * 2) return pts;
  const t0 = pts[0].t, span = pts[pts.length - 1].t - t0 || 1;
  const out: PricePoint[] = [pts[0]];
  let col = -1, group: PricePoint[] = [];
  const flush = () => {
    if (!group.length) return;
    const lo = group.reduce((a, b) => (b.p < a.p ? b : a)), hi = group.reduce((a, b) => (b.p > a.p ? b : a));
    const keep = new Set([lo, hi, group[group.length - 1]]);
    out.push(...group.filter((g) => keep.has(g)));
    group = [];
  };
  for (const h of pts.slice(1)) {
    const c = Math.floor(((h.t - t0) / span) * columns);
    if (c !== col) { flush(); col = c; }
    group.push(h);
  }
  flush();
  return out;
}

/** A round top for the y axis, a bit above the highest price, with 3–5 gridlines. */
function yScale(max: number) {
  const steps = [0.01, 0.02, 0.05, 0.1, 0.2, 0.25];
  const target = Math.min(1, Math.max(0.02, max * 1.25));
  const step = steps.find((s) => target / s <= 5) ?? 0.25;
  const top = Math.min(1, Math.ceil(target / step) * step);
  return { top, ticks: Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step) };
}

function timeLabel(t: number, span: number) {
  const d = new Date(t * 1000);
  if (span <= 2 * 86400) return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  if (span <= 400 * 86400) return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return d.toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

const fullTime = (t: number) =>
  new Date(t * 1000).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

/**
 * YES price over time. The pool's price only changes when someone trades, so the line is a
 * staircase: flat between trades, with a step at each one, running up to the current price now.
 */
export function PriceChart({ history, price, progress = 1 }: { history: PricePoint[]; price: number; progress?: number }) {
  // "Now" is the wall clock, or the latest trade if the chain runs ahead of it (as a local test chain can).
  const now = Math.max(Math.floor(Date.now() / 1000), history[history.length - 1]?.t ?? 0);
  const [range, setRange] = useState<(typeof RANGES)[number]["label"]>("All");
  const [hover, setHover] = useState<PricePoint | null>(null);
  const svg = useRef<SVGSVGElement>(null);

  const view = useMemo(() => {
    const all = [...history, { t: now, p: price }];
    const span = RANGES.find((r) => r.label === range)!.span;
    const start = Math.max(all[0].t, now - span);
    // Carry the price in force at the window's start, so the line begins at the left edge.
    const before = [...all].reverse().find((h) => h.t <= start);
    const pts = perPixel([...(before ? [{ t: start, p: before.p }] : []), ...all.filter((h) => h.t > start)]);
    const t0 = pts[0].t, t1 = Math.max(now, t0 + 60);
    return { pts, t0, t1, y: yScale(Math.max(...pts.map((h) => h.p))) };
  }, [history, price, now, range]);

  const { pts, t0, t1, y } = view;
  const x = (t: number) => PAD.l + ((t - t0) / (t1 - t0)) * (W - PAD.l - PAD.r);
  const yy = (p: number) => PAD.t + (1 - p / y.top) * (H - PAD.t - PAD.b);
  // Built once per data change, not on every mouse move.
  const { line, area } = useMemo(() => {
    const line = pts.map((h, i) => (i ? `H${x(h.t).toFixed(1)} V${yy(h.p).toFixed(1)}` : `M${x(h.t).toFixed(1)},${yy(h.p).toFixed(1)}`)).join(" ");
    return { line, area: `${line} H${x(t1).toFixed(1)} V${H - PAD.b} H${x(t0).toFixed(1)} Z` };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);
  const last = pts[pts.length - 1];

  const onMove = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    const t = t0 + (((e.clientX - r.left) / r.width) * W - PAD.l) / (W - PAD.l - PAD.r) * (t1 - t0);
    if (t < t0 || t > t1) return setHover(null);
    setHover({ t, p: pts[lastAtOrBefore(pts, t)].p });
  };

  const span = t1 - t0;
  const xTicks = [t0, (t0 + t1) / 2, t1];
  const shown = hover ?? last;
  return (
    <figure className="pchart">
      <div className="pchart__head">
        <span className="pchart__read">
          <b>{pct(shown.p)}</b> <span className="tiny muted">{hover ? fullTime(hover.t) : "now"}</span>
        </span>
        <span className="pchart__ranges" role="group" aria-label="Time range">
          {RANGES.map((r) => (
            <button key={r.label} type="button" className={`pchart__range ${range === r.label ? "is-on" : ""}`} onClick={() => setRange(r.label)}>
              {r.label}
            </button>
          ))}
        </span>
      </div>
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`YES price over time, now ${pct(price)}`} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        {y.ticks.map((p) => (
          <g key={p}>
            <line x1={PAD.l} x2={W - PAD.r} y1={yy(p)} y2={yy(p)} className="pchart__grid" />
            <text x={PAD.l - 6} y={yy(p) + 4} textAnchor="end" className="pchart__tick">{pct(p)}</text>
          </g>
        ))}
        {xTicks.map((t, i) => (
          <text key={i} x={x(t)} y={H - 8} textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"} className="pchart__tick">
            {i === 2 ? "now" : timeLabel(t, span)}
          </text>
        ))}
        <path d={area} className="pchart__area" />
        <path d={line} className="pchart__line" />
        {hover ? (
          <>
            <line x1={x(hover.t)} x2={x(hover.t)} y1={PAD.t} y2={H - PAD.b} className="pchart__cursor" />
            <circle cx={x(hover.t)} cy={yy(hover.p)} r="5" className="pchart__dot" />
          </>
        ) : (
          <circle cx={x(last.t)} cy={yy(last.p)} r="5" className="pchart__dot" />
        )}
      </svg>
      {progress < 1 ? (
        <figcaption className="tiny muted">Reading past trades from the chain… {Math.floor(progress * 100)}%</figcaption>
      ) : history.length <= 1 && <figcaption className="tiny muted">No trades yet: the line shows the opening price.</figcaption>}
    </figure>
  );
}
