// The logo: worried Lockjaw in front of the elliptic curve y² = x³ − x + 1, drawn exactly as the
// @hardnessmarket X profile picture (brand/x/make.mjs) and shown in the same circle.
import { useId, type CSSProperties } from "react";
import { Lockjaw } from "./Lockjaw";

const f = (x: number) => x ** 3 - x + 1;
const ROOT = -1.324717957244746;
// The X picture's framing: 400 × 400, centred on x = 0.36, 3.35 units from the centre to each edge.
const W = 400, Y = 3.35, X1 = 0.36 + Y, X_MAX = 2.6, UNIT = W / 2 / Y;
const sx = (x: number) => W - (X1 - x) * UNIT;
const sy = (y: number) => W / 2 - y * UNIT;

const CURVE = (() => {
  const branch = (sign: number) =>
    Array.from({ length: 121 }, (_, i) => {
      const t = i / 120;
      const x = ROOT + (X_MAX - ROOT) * t * t;
      return `${sx(x).toFixed(1)},${sy(sign * Math.sqrt(Math.max(0, f(x)))).toFixed(1)}`;
    });
  return `M${[...branch(-1).reverse(), ...branch(1)].join(" L")}`;
})();

// P + Q on the curve, as in the hero drawing: R is where the line through P and Q meets it again.
const P = { x: -1.3, y: Math.sqrt(f(-1.3)) };
const Q = { x: -0.15, y: Math.sqrt(f(-0.15)) };
const M = (Q.y - P.y) / (Q.x - P.x);
const RX = M * M - P.x - Q.x;
const R = { x: RX, y: P.y + M * (RX - P.x) };
const S = { x: R.x, y: -R.y };

// Fixed light-theme colours, so the mark looks the same as the X picture in dark mode too.
const COLOURS = { "--ink": "#1b1530", "--paper": "#fff7e8", "--c-lemon": "#ffd23f", "--c-steel": "#c9c4d8", "--c-bubblegum": "#ff8fc7", "--c-sky": "#6cc4ff" } as CSSProperties;

export function BrandMark({ size = 40 }: { size?: number }) {
  const id = "bm" + useId().replace(/[^a-zA-Z0-9]/g, ""); // safe inside url(#…)
  return (
    <svg className="brandmark" style={COLOURS} width={size} height={size} viewBox="0 0 400 400" role="img" aria-label="Lockjaw the padlock in front of an elliptic curve">
      <defs>
        <clipPath id={`${id}-clip`}><circle cx="200" cy="200" r="200" /></clipPath>
        <pattern id={`${id}-dots`} width="24" height="24" patternUnits="userSpaceOnUse">
          <circle cx="12" cy="12" r="1.6" fill="rgba(183,174,211,0.22)" />
        </pattern>
      </defs>
      <g clipPath={`url(#${id}-clip)`}>
        <rect width="400" height="400" fill="#1d1733" />
        <rect width="400" height="400" fill={`url(#${id}-dots)`} />
        <path d={CURVE} fill="none" stroke="#b28dff" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="22 14" />
        {[P, Q].map((p, i) => <circle key={i} cx={sx(p.x)} cy={sy(p.y)} r="10" fill="#ffd23f" stroke="#1b1530" strokeWidth="4" />)}
        <circle cx={sx(R.x)} cy={sy(R.y)} r="10" fill="#1d1733" stroke="#fff4e0" strokeWidth="4" strokeDasharray="4 3" />
        <circle cx={sx(S.x)} cy={sy(S.y)} r="10" fill="#ff5a4e" stroke="#1b1530" strokeWidth="4" />
        <g transform="translate(105 83) scale(0.95)">
          <Lockjaw mood="wow" size={200} />
        </g>
      </g>
    </svg>
  );
}
