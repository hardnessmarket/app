// A mathematically honest picture of elliptic-curve point addition on y² = x³ − x + 1.
// P and Q sit on the curve; the line through them meets the curve again at R;
// P + Q is R mirrored across the x-axis.

const f = (x: number) => x ** 3 - x + 1;
const ROOT = -1.324717957244746; // the curve's one real root (the plastic number, negated)

// Curve coordinates mapped onto a 600×400 SVG. The plot hugs the right edge;
// the empty left side is where Lockjaw stands.
const W = 520, X1 = 2.5, Y = 3.1, UNIT = 200 / Y;
const sx = (x: number) => W - (X1 - x) * UNIT;
const sy = (y: number) => 200 - y * UNIT;

function branch(sign: 1 | -1): string {
  const pts: string[] = [];
  const n = 90;
  for (let i = 0; i <= n; i++) {
    // Squared spacing packs samples near the root, where the curve turns vertical.
    const t = i / n;
    const x = ROOT + (X1 + 0.3 - ROOT) * t * t;
    const y = sign * Math.sqrt(Math.max(0, f(x)));
    pts.push(`${sx(x).toFixed(1)},${sy(y).toFixed(1)}`);
  }
  return pts.join(" L");
}

const CURVE = `M${branch(-1).split(" L").reverse().join(" L")} L${branch(1)}`;

// Point addition by the chord rule.
const P = { x: -1.3, y: Math.sqrt(f(-1.3)) };
const Q = { x: -0.15, y: Math.sqrt(f(-0.15)) };
const slope = (Q.y - P.y) / (Q.x - P.x);
const R = { x: slope * slope - P.x - Q.x, y: 0 };
R.y = P.y + slope * (R.x - P.x);
const SUM = { x: R.x, y: -R.y };

const lineY = (x: number) => P.y + slope * (x - P.x);
const LX0 = -2.0, LX1 = 2.35;

export function CurveArt() {
  const dot = (p: { x: number; y: number }, cls: string, label: string, dx: number, dy: number) => (
    <g className={cls}>
      <circle cx={sx(p.x)} cy={sy(p.y)} r="11" />
      <text x={sx(p.x) + dx} y={sy(p.y) + dy}>{label}</text>
    </g>
  );
  return (
    <svg className="hero__curve" viewBox="0 0 520 400" preserveAspectRatio="xMaxYMid meet" role="img" aria-label="Adding two points on an elliptic curve: the line through P and Q meets the curve at R, and P plus Q is R mirrored across the x-axis">
      <g className="hero__axes">
        <line x1={sx(-2.4)} y1={sy(0)} x2={W - 4} y2={sy(0)} />
        <line x1={sx(0)} y1="4" x2={sx(0)} y2="396" />
      </g>
      <path className="hero__path" d={CURVE} />
      <line className="hero__chord" x1={sx(LX0)} y1={sy(lineY(LX0))} x2={sx(LX1)} y2={sy(lineY(LX1))} />
      <line className="hero__mirror" x1={sx(R.x)} y1={sy(R.y)} x2={sx(SUM.x)} y2={sy(SUM.y)} />
      {dot(P, "hero__pt", "P", -8, -18)}
      {dot(Q, "hero__pt", "Q", -6, -18)}
      {dot(R, "hero__pt hero__pt--ghost", "R", -34, 6)}
      {dot(SUM, "hero__pt hero__sum", "P+Q", -62, 6)}
    </svg>
  );
}
