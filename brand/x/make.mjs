// Builds the @hardnessmarket X profile picture and header from the site's own artwork
// (Lockjaw, the elliptic-curve drawing, colours and fonts), then renders them with headless Chrome.
//
//   node brand/x/make.mjs
//
// Writes avatar.html / banner.html (sources) and avatar.png (800×800) / banner.png (3000×1000).
// X shows the avatar as a circle and the header at 1500×500; both are rendered at 2× for sharpness.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const C = {
  night: "#1d1733", // the site's dark background
  dots: "rgba(183,174,211,0.22)",
  cream: "#fff4e0",
  paper: "#fff7e8",
  ink: "#1b1530",
  soft: "#b7aed3",
  tomato: "#ff5a4e",
  mint: "#3ddc97",
  lemon: "#ffd23f",
  sky: "#6cc4ff",
  grape: "#b28dff",
  bubblegum: "#ff8fc7",
  tangerine: "#ff9f43",
  steel: "#c9c4d8",
};

// ---- Lockjaw (wide-eyed and worried: the "wow" mood), as in src/components/Lockjaw.tsx, in a 200×230 box ----
const lockjaw = `
  <path d="M55 110 V70 a45 45 0 0 1 90 0 V110" fill="none" stroke="${C.ink}" stroke-width="26" stroke-linecap="round"/>
  <path d="M55 110 V70 a45 45 0 0 1 90 0 V110" fill="none" stroke="${C.steel}" stroke-width="14" stroke-linecap="round"/>
  <rect x="28" y="104" width="160" height="118" rx="30" fill="${C.ink}"/>
  <rect x="20" y="96" width="160" height="118" rx="30" fill="${C.lemon}" stroke="${C.ink}" stroke-width="7"/>
  <ellipse cx="52" cy="170" rx="13" ry="8" fill="${C.bubblegum}" opacity="0.7"/>
  <ellipse cx="148" cy="170" rx="13" ry="8" fill="${C.bubblegum}" opacity="0.7"/>
  <g fill="${C.paper}" stroke="${C.ink}" stroke-width="6">
    <circle cx="74" cy="144" r="13"/><circle cx="126" cy="144" r="13"/>
    <circle cx="76" cy="146" r="5" fill="${C.ink}"/><circle cx="128" cy="146" r="5" fill="${C.ink}"/>
  </g>
  <ellipse cx="100" cy="182" rx="10" ry="13" fill="${C.ink}"/>
  <circle cx="100" cy="122" r="6" fill="${C.ink}"/>`;

// ---- The curve y² = x³ − x + 1 with P + Q, as in src/components/CurveArt.tsx ----
const f = (x) => x ** 3 - x + 1;
const ROOT = -1.324717957244746;
function curveArt({ W, H, X1, Y, labels = true, dotR = 11, width = 12, curveOpacity = 1, mirror = true, axes = true, xMax = X1 + 0.3, chord = [-2.0, 2.35], lines = true }) {
  const UNIT = H / 2 / Y;
  const sx = (x) => W - (X1 - x) * UNIT;
  const sy = (y) => H / 2 - y * UNIT;
  const branch = (sign) => {
    const pts = [];
    for (let i = 0; i <= 120; i++) {
      const t = i / 120;
      const x = ROOT + (xMax - ROOT) * t * t;
      pts.push(`${sx(x).toFixed(1)},${sy(sign * Math.sqrt(Math.max(0, f(x)))).toFixed(1)}`);
    }
    return pts;
  };
  const d = `M${[...branch(-1).reverse(), ...branch(1)].join(" L")}`;
  const P = { x: -1.3, y: Math.sqrt(f(-1.3)) };
  const Q = { x: -0.15, y: Math.sqrt(f(-0.15)) };
  const m = (Q.y - P.y) / (Q.x - P.x);
  const R = { x: m * m - P.x - Q.x, y: 0 };
  R.y = P.y + m * (R.x - P.x);
  const S = { x: R.x, y: -R.y };
  const ly = (x) => P.y + m * (x - P.x);
  const dot = (p, fill, label, dx, dy, ghost = false) => `
    <circle cx="${sx(p.x)}" cy="${sy(p.y)}" r="${dotR}" fill="${ghost ? C.night : fill}" stroke="${ghost ? C.cream : C.ink}" stroke-width="4" ${ghost ? 'stroke-dasharray="4 3"' : ""}/>
    ${labels ? `<text x="${sx(p.x) + dx}" y="${sy(p.y) + dy}" class="pt">${label}</text>` : ""}`;
  return `<g opacity="${curveOpacity}">
    ${axes ? `<g stroke="${C.soft}" stroke-width="3" opacity="0.4">
      <line x1="${sx(-2.4)}" y1="${sy(0)}" x2="${W - 4}" y2="${sy(0)}"/>
      <line x1="${sx(0)}" y1="4" x2="${sx(0)}" y2="${H - 4}"/>
    </g>` : ""}
    <path d="${d}" fill="none" stroke="${C.grape}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="22 14"/>
    ${lines ? `<line x1="${sx(chord[0])}" y1="${sy(ly(chord[0]))}" x2="${sx(chord[1])}" y2="${sy(ly(chord[1]))}" stroke="${C.cream}" stroke-width="3" stroke-dasharray="7 8" opacity="0.75"/>` : ""}
    ${lines && mirror ? `<line x1="${sx(R.x)}" y1="${sy(R.y)}" x2="${sx(S.x)}" y2="${sy(S.y)}" stroke="${C.tomato}" stroke-width="3" stroke-dasharray="3 7" stroke-linecap="round"/>` : ""}
    ${dot(P, C.lemon, "P", -8, -20)}
    ${dot(Q, C.lemon, "Q", -6, -20)}
    ${dot(R, C.lemon, "R", -36, 6, true)}
    ${dot(S, C.tomato, "P+Q", -66, 6)}</g>`;
}

const page = (w, h, body) => `<!doctype html>
<html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,600;12..96,800&family=Space+Mono:wght@700&display=block" rel="stylesheet">
<style>
  html, body { margin: 0; width: ${w}px; height: ${h}px; overflow: hidden; }
  body {
    background-color: ${C.night};
    background-image: radial-gradient(${C.dots} 1.6px, transparent 1.6px);
    background-size: 24px 24px;
    font-family: "Bricolage Grotesque", sans-serif; color: ${C.cream};
  }
  .pt { font-family: "Space Mono", monospace; font-weight: 700; font-size: 19px; fill: ${C.cream}; paint-order: stroke; stroke: ${C.night}; stroke-width: 6px; }
</style></head><body>${body}</body></html>`;

// ---- Profile picture: worried Lockjaw standing in front of the curve, centred for X's circular crop ----
const avatar = page(400, 400, `
<svg width="400" height="400" viewBox="0 0 400 400" xmlns="http://www.w3.org/2000/svg">
  <!-- The whole construction (P, Q, R, P+Q), trimmed just past R and P+Q and centred in the
       circle, with Lockjaw in front. No axes: at this size they're clutter. -->
  ${curveArt({ W: 400, H: 400, X1: 0.36 + 3.35, Y: 3.35, xMax: 2.6, chord: [-1.6, 2.05], labels: false, dotR: 10, width: 10, axes: false, lines: false })}
  <g transform="translate(105 83) scale(0.95)">${lockjaw}</g>
</svg>`);

// ---- Header: "Will [curve] break by [date]?" with the curve and the date on scroll wheels: the
// chosen one in the row, its neighbours stacked above and below, fading out. X lays the avatar
// over the bottom-left (about x < 380, y > 330 at 1500×500); the wheels have faded out by then.
const curves = [
  ["BLS12-381", C.grape],
  ["P-256", C.sky],
  ["secp256k1", C.tangerine],
  ["BN254", C.mint],
  ["edwards25519", C.bubblegum],
];
const dates = ["Q3 2026", "Q4 2026", "Q1 2027", "Q2 2027", "Q3 2027"];
const PICK = 2; // index of the item in the row, on both wheels
const STEP = 92; // px between wheel rows
const wheel = (items, render) => items.map((item, i) => {
  const k = i - PICK;
  if (k === 0) return `<span class="wheel__on">${render(item)}</span>`;
  const [scale, opacity] = Math.abs(k) === 1 ? [0.8, 0.75] : [0.64, 0.5];
  return `<span class="wheel__item" style="opacity: ${opacity}; transform: translate(-50%, calc(-50% + ${k * STEP}px)) scale(${scale})">${render(item)}</span>`;
}).join("");
// ---- An abstract order book behind the headline: a depth chart along the bottom (bids in mint
// rising to the left, asks in tomato rising to the right) and faint order ladders at both edges.
// Sizes come from a fixed pseudo-random sequence so every render is identical.
function rng(seed) {
  let t = seed;
  return () => ((t = (t * 1103515245 + 12345) % 2147483648) / 2147483648);
}
function orderBook() {
  const W = 1500, H = 500, MID = 750, BASE = H - 6, STEP = 30;
  const r = rng(7);
  // Cumulative depth from the mid price outwards, scaled to a low strip along the bottom.
  const side = (dir, color, maxH) => {
    const steps = [];
    let x = MID + dir * 18, depth = 0;
    while (x > -STEP && x < W + STEP) {
      depth += 0.3 + r();
      const next = x + dir * STEP * (0.6 + r() * 0.9);
      steps.push([x, next, depth]);
      x = next;
    }
    const k = maxH / depth;
    let d = `M${steps[0][0]},${BASE}`;
    for (const [a, b, dep] of steps) d += ` L${a.toFixed(1)},${(BASE - dep * k).toFixed(1)} L${b.toFixed(1)},${(BASE - dep * k).toFixed(1)}`;
    d += ` L${x.toFixed(1)},${BASE} Z`;
    return `<path d="${d}" fill="${color}" fill-opacity="0.12" stroke="${color}" stroke-opacity="0.4" stroke-width="3" stroke-linejoin="round"/>`;
  };
  const ladder = (x0, dir, color) => Array.from({ length: 8 }, (_, i) => {
    const w = 30 + r() * 120, y = 30 + i * 26;
    const x = dir > 0 ? x0 : x0 - w;
    return `<rect x="${x.toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="16" rx="3" fill="${color}" opacity="0.13"/>`;
  }).join("");
  return `<svg class="book" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    ${side(-1, C.mint, 110)}${side(1, C.tomato, 110)}
    ${ladder(0, 1, C.mint)}${ladder(W, -1, C.tomato)}
  </svg>`;
}

const banner = page(1500, 500, `
<style>
  h1 { position: absolute; left: 50%; transform: translateX(-50%); top: 200px; height: 100px; display: flex; align-items: center; gap: 22px;
       font-weight: 800; font-size: 80px; line-height: 1; letter-spacing: -0.03em; margin: 0; white-space: nowrap; }
  h1 em { font-style: normal; color: ${C.tomato}; }
  /* A wheel is as wide as its chosen item; the others are centred on it, above and below. */
  .wheel { position: relative; display: inline-flex; align-items: center; }
  .wheel__item { position: absolute; left: 50%; top: 50%; white-space: nowrap; }
  .wheel__item .chip { box-shadow: none; }
  .book { position: absolute; left: 0; top: 0; }
  /* The site's wordmark, bottom right (X covers the bottom left with the profile picture). */
  .wordmark { position: absolute; right: 26px; bottom: 14px; font-weight: 800; font-size: 27px; letter-spacing: -0.03em; color: ${C.cream}; }
  .wordmark em { font-style: normal; color: ${C.tomato}; }
  .chip { display: inline-block; font-family: "Space Mono", monospace; font-weight: 700; font-size: 50px; letter-spacing: -0.02em; color: ${C.ink};
          padding: 6px 30px 8px; border: 4px solid ${C.ink}; border-radius: 999px; box-shadow: 6px 6px 0 #0c0918; }
</style>
${orderBook()}
<h1>
  <span>Will</span>
  <span class="wheel">${wheel(curves, ([n, c]) => `<span class="chip" style="background:${c}">${n}</span>`)}</span>
  <span><em>break</em> by</span>
  <span><span class="wheel">${wheel(dates, (d) => d)}</span><span style="margin-left: 4px">?</span></span>
</h1>
<div class="wordmark">hardness<em>market</em></div>
`);

writeFileSync(join(here, "avatar.html"), avatar);
writeFileSync(join(here, "banner.html"), banner);

for (const [name, w, h] of [["avatar", 400, 400], ["banner", 1500, 500]]) {
  execFileSync(CHROME, [
    "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=2",
    `--window-size=${w},${h}`, "--virtual-time-budget=8000",
    `--screenshot=${join(here, `${name}.png`)}`, `file://${join(here, `${name}.html`)}`,
  ], { stdio: "ignore" });
}
console.log("Wrote avatar.png (800×800) and banner.png (3000×1000).");
