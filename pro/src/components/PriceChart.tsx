import { useMemo, useRef, useState } from "react";
import type { PricePoint } from "../chain/pool";
import { dateTimeUtc, pct } from "../lib/format";

const RANGES = [
  { label: "1D", span: 86400 },
  { label: "1W", span: 7 * 86400 },
  { label: "1M", span: 30 * 86400 },
  { label: "All", span: Infinity },
] as const;

const W = 720, H = 240;
const PAD = { l: 44, r: 8, t: 10, b: 24 };

/** Index of the last point at or before time t (points are sorted by time). */
function lastAtOrBefore(pts: PricePoint[], t: number) {
  let lo = 0, hi = pts.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (pts[mid].t <= t) lo = mid; else hi = mid - 1; }
  return lo;
}

/** At most a few points per pixel column (lowest, highest and last), so spikes survive while long histories stay fast. */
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

/** A round top for the y axis a little above the highest price, with 3–5 gridlines. */
function yScale(max: number) {
  const steps = [0.01, 0.02, 0.025, 0.05, 0.1, 0.2, 0.25];
  const target = Math.min(1, Math.max(0.02, max * 1.2));
  const step = steps.find((s) => target / s <= 5) ?? 0.25;
  const top = Math.min(1, Math.ceil(target / step) * step);
  return { top, ticks: Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step) };
}

function timeLabel(t: number, span: number) {
  const d = new Date(t * 1000);
  if (span <= 2 * 86400) return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  if (span <= 400 * 86400) return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return d.toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
}

/**
 * Implied probability (YES price) over time. The pool price changes only on trades, so the line is a
 * step function running up to the current price.
 */
export function PriceChart({ history, price, progress = 1 }: { history: PricePoint[]; price: number; progress?: number }) {
  const now = Math.max(Math.floor(Date.now() / 1000), history[history.length - 1]?.t ?? 0);
  const [range, setRange] = useState<(typeof RANGES)[number]["label"]>("All");
  const [hover, setHover] = useState<PricePoint | null>(null);
  const svg = useRef<SVGSVGElement>(null);

  const view = useMemo(() => {
    const all = [...history, { t: now, p: price }];
    const span = RANGES.find((r) => r.label === range)!.span;
    const start = Math.max(all[0].t, now - span);
    const before = [...all].reverse().find((h) => h.t <= start);
    const pts = perPixel([...(before ? [{ t: start, p: before.p }] : []), ...all.filter((h) => h.t > start)]);
    const t0 = pts[0].t, t1 = Math.max(now, t0 + 60);
    return { pts, t0, t1, y: yScale(Math.max(...pts.map((h) => h.p))) };
  }, [history, price, now, range]);

  const { pts, t0, t1, y } = view;
  const x = (t: number) => PAD.l + ((t - t0) / (t1 - t0)) * (W - PAD.l - PAD.r);
  const yy = (p: number) => PAD.t + (1 - p / y.top) * (H - PAD.t - PAD.b);
  const { line, area } = useMemo(() => {
    const line = pts.map((h, i) => (i ? `H${x(h.t).toFixed(1)} V${yy(h.p).toFixed(1)}` : `M${x(h.t).toFixed(1)},${yy(h.p).toFixed(1)}`)).join(" ");
    return { line, area: `${line} H${x(t1).toFixed(1)} V${H - PAD.b} H${x(t0).toFixed(1)} Z` };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);
  const last = pts[pts.length - 1];

  const onMove = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    const t = t0 + ((((e.clientX - r.left) / r.width) * W - PAD.l) / (W - PAD.l - PAD.r)) * (t1 - t0);
    if (t < t0 || t > t1) return setHover(null);
    setHover({ t, p: pts[lastAtOrBefore(pts, t)].p });
  };

  const span = t1 - t0;
  const xTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => t0 + f * span);
  const shown = hover ?? last;
  return (
    <figure className="chart">
      <div className="chart__head">
        <span className="chart__read">
          <b>{pct(shown.p)}</b>
          {hover ? dateTimeUtc(Math.floor(hover.t)) : "Implied probability, now"}
        </span>
        <div className="seg seg--sm" role="tablist" aria-label="Time range" style={{ marginBottom: 0 }}>
          {RANGES.map((r) => (
            <button key={r.label} type="button" role="tab" aria-selected={range === r.label} onClick={() => setRange(r.label)}>{r.label}</button>
          ))}
        </div>
      </div>
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`YES price over time, now ${pct(price)}`} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        {y.ticks.map((p) => (
          <g key={p}>
            <line x1={PAD.l} x2={W - PAD.r} y1={yy(p)} y2={yy(p)} className={p === 0 ? "chart__axis" : "chart__grid"} />
            <text x={PAD.l - 8} y={yy(p) + 3.5} textAnchor="end" className="chart__tick">{pct(p)}</text>
          </g>
        ))}
        {xTicks.map((t, i) => (
          <text key={i} x={x(t)} y={H - 6} textAnchor={i === 0 ? "start" : i === xTicks.length - 1 ? "end" : "middle"} className="chart__tick">
            {i === xTicks.length - 1 ? "now" : timeLabel(t, span)}
          </text>
        ))}
        <path d={area} className="chart__area" />
        <path d={line} className="chart__line" />
        {hover ? (
          <>
            <line x1={x(hover.t)} x2={x(hover.t)} y1={PAD.t} y2={H - PAD.b} className="chart__cursor" />
            <circle cx={x(hover.t)} cy={yy(hover.p)} r="3.5" className="chart__dot" />
          </>
        ) : (
          <circle cx={x(last.t)} cy={yy(last.p)} r="3.5" className="chart__dot" />
        )}
      </svg>
      {progress < 1 ? (
        <figcaption className="xs faint">Reading trade history from the chain: {Math.floor(progress * 100)}%</figcaption>
      ) : history.length <= 1 ? (
        <figcaption className="xs faint">No trades yet. The line is the opening price.</figcaption>
      ) : (
        <figcaption className="xs faint">YES price in USDC, from the market's Uniswap v4 pool. Times are UTC.</figcaption>
      )}
    </figure>
  );
}
