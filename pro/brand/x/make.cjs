// Builds the @hardnessmarket X assets in the pro site's style (tokens from src/styles.css,
// fonts from @fontsource, the mark from public/favicon.svg) and renders them with Playwright.
//
//   cd pro && node brand/x/make.cjs
//
// Writes one .html source and one .png per asset, rendered at 2x:
//   avatar.png / avatar-light.png  800×800    (X shows it as a 400×400 circle)
//   banner.png                     3000×1000  (X header, 1500×500)
//   card-settle.png / card-uses.png 2400×1350 (post images, 1200×675, 16:9)
//   ../../public/og.png             2400×1260  (link preview for hardness.market)
//   ../../public/apple-touch-icon.png 180×180
const { chromium } = require("playwright");
const { writeFileSync } = require("node:fs");
const { join, resolve } = require("node:path");

const here = __dirname;
const fonts = resolve(here, "../../node_modules");

const LIGHT = { bg: "#f6f6f3", fg: "#121417", fg2: "#464b52", fg3: "#767b82", rule: "#dddcd6", rule2: "#c4c3bc", accent: "#2148c0" };
const DARK = { bg: "#0b0d10", fg: "#e7e9ec", fg2: "#a6acb4", fg3: "#6f757d", rule: "#22262c", rule2: "#353a42", accent: "#7f9dff" };

const fontFaces = `
@font-face { font-family: "Plex Sans"; font-weight: 400; src: url(file://${fonts}/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff2); }
@font-face { font-family: "Plex Sans"; font-weight: 500; src: url(file://${fonts}/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-500-normal.woff2); }
@font-face { font-family: "Plex Sans"; font-weight: 600; src: url(file://${fonts}/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff2); }
@font-face { font-family: "Plex Mono"; font-weight: 400; src: url(file://${fonts}/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2); }
@font-face { font-family: "Plex Mono"; font-weight: 500; src: url(file://${fonts}/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2); }
@font-face { font-family: "Serif 4"; font-weight: 200 900; font-style: normal; src: url(file://${fonts}/@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-normal.woff2); }
@font-face { font-family: "Serif 4"; font-weight: 200 900; font-style: italic; src: url(file://${fonts}/@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-italic.woff2); }`;

const page = (w, h, t, css, body) => `<!doctype html>
<html><head><meta charset="utf-8"><style>
${fontFaces}
html, body { margin: 0; width: ${w}px; height: ${h}px; overflow: hidden; }
body { background: ${t.bg}; color: ${t.fg}; font-family: "Plex Sans", sans-serif; -webkit-font-smoothing: antialiased; position: relative; }
.serif { font-family: "Serif 4", Georgia, serif; font-weight: 500; letter-spacing: -0.02em; }
.mono { font-family: "Plex Mono", monospace; }
.eyebrow { font-family: "Plex Mono", monospace; font-size: 13px; letter-spacing: 0.08em; text-transform: uppercase; color: ${t.fg3}; }
em { font-style: italic; color: ${t.accent}; }
${css}
</style></head><body>${body}</body></html>`;

// The mark from public/favicon.svg: a square frame, a curve, a point on it.
const mark = (t, size, dot = t.fg) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
  <rect x="1" y="1" width="22" height="22" fill="none" stroke="${t.fg}" stroke-width="1.8"/>
  <path d="M4 18 C 9 18, 9 6, 13 6 S 17 14, 20 14" fill="none" stroke="${t.fg}" stroke-width="1.8"/>
  <circle cx="13" cy="6" r="2.4" fill="${dot}"/></svg>`;

const wordmark = (t, size) => `<div style="display:flex;align-items:center;gap:${size * 0.45}px">
  ${mark(t, size)}<span class="serif" style="font-size:${size * 0.92}px;font-weight:600;letter-spacing:-0.01em">Hardnessmarket</span></div>`;

// ---- A technical figure: y² = x³ − x + 1 with P + Q, drawn like a plate in a paper ----
const f = (x) => x ** 3 - x + 1;
const ROOT = -1.324717957244746;
function curveFigure(t, { W, H, X0, X1, Y }) {
  const sx = (x) => ((x - X0) / (X1 - X0)) * W;
  const sy = (y) => H / 2 - (y / Y) * (H / 2);
  const pts = (sign) => Array.from({ length: 161 }, (_, i) => {
    const u = i / 160, x = ROOT + (X1 + 0.2 - ROOT) * u * u;
    return `${sx(x).toFixed(1)},${sy(sign * Math.sqrt(Math.max(0, f(x)))).toFixed(1)}`;
  });
  const d = `M${[...pts(-1).reverse(), ...pts(1)].join(" L")}`;
  const P = { x: -1.1, y: Math.sqrt(f(-1.1)) };
  const Q = { x: 0.1, y: Math.sqrt(f(0.1)) };
  const m = (Q.y - P.y) / (Q.x - P.x);
  const R = { x: m * m - P.x - Q.x };
  R.y = P.y + m * (R.x - P.x);
  const S = { x: R.x, y: -R.y };
  const ly = (x) => P.y + m * (x - P.x);
  const grid = [];
  for (let x = Math.ceil(X0); x <= X1; x++) grid.push(`<line x1="${sx(x)}" y1="0" x2="${sx(x)}" y2="${H}"/>`);
  for (let y = -Math.floor(Y); y <= Y; y++) grid.push(`<line x1="0" y1="${sy(y)}" x2="${W}" y2="${sy(y)}"/>`);
  const dot = (p, fill, stroke, label, dx, dy, dash = "") => `
    <circle cx="${sx(p.x)}" cy="${sy(p.y)}" r="5.5" fill="${fill}" stroke="${stroke}" stroke-width="1.6" ${dash}/>
    <text x="${sx(p.x) + dx}" y="${sy(p.y) + dy}" class="mono" font-size="14" fill="${t.fg2}">${label}</text>`;
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
    <defs><clipPath id="plot"><rect width="${W}" height="${H}"/></clipPath></defs>
    <g clip-path="url(#plot)">
    <g stroke="${t.rule}" stroke-width="1">${grid.join("")}</g>
    <g stroke="${t.rule2}" stroke-width="1.2"><line x1="0" y1="${sy(0)}" x2="${W}" y2="${sy(0)}"/><line x1="${sx(0)}" y1="0" x2="${sx(0)}" y2="${H}"/></g>
    <path d="${d}" fill="none" stroke="${t.fg}" stroke-width="2"/>
    <line x1="${sx(X0)}" y1="${sy(ly(X0))}" x2="${sx(X1)}" y2="${sy(ly(X1))}" stroke="${t.fg3}" stroke-width="1.2" stroke-dasharray="5 5"/>
    <line x1="${sx(R.x)}" y1="${sy(R.y)}" x2="${sx(S.x)}" y2="${sy(S.y)}" stroke="${t.accent}" stroke-width="1.2" stroke-dasharray="2 5" stroke-linecap="round"/>
    </g>
    ${dot(P, t.fg, t.fg, "P", -22, -10)}
    ${dot(Q, t.fg, t.fg, "Q", -6, -14)}
    ${dot(R, t.bg, t.fg2, "R", 12, 18, 'stroke-dasharray="3 2"')}
    ${dot(S, t.accent, t.accent, "P + Q", 12, 5)}
  </svg>`;
}

// ---- Avatars: the mark, centred and sized for X's circular crop ----
const avatar = (t, dot) => page(400, 400, t, "", `
  <div style="position:absolute;inset:0;display:grid;place-items:center">${mark(t, 196, dot)}</div>`);

// ---- Header. X lays the avatar over the bottom-left (about x < 380, y > 330 at 1500×500) and
// crops the top and bottom on some screens, so everything sits between y ≈ 70 and 430. ----
const banner = page(1500, 500, LIGHT, `
  .head { position: absolute; left: 96px; top: 104px; width: 760px; }
  .head h1 { margin: 18px 0 0; font-size: 54px; line-height: 1.06; }
  .fig { position: absolute; right: 96px; top: 80px; width: 470px; }
  .fig .eyebrow span:first-child { text-transform: none; letter-spacing: 0.04em; }
  .fig figcaption { margin-top: 12px; padding-top: 10px; border-top: 1px solid ${LIGHT.rule2}; display: flex; justify-content: space-between; }
`, `
  <div class="head">
    <div class="eyebrow">Onchain pricing for cryptographic assumptions</div>
    <h1 class="serif" style="white-space:nowrap">Every protocol's security rests<br>on assumptions nobody prices.<br><em>Hardnessmarket prices them.</em></h1>
  </div>
  <figure class="fig" style="margin:0">
    ${curveFigure(LIGHT, { W: 470, H: 280, X0: -2, X1: 2.7, Y: 3 })}
    <figcaption class="eyebrow" style="font-size:12px"><span>FIG. 1 · y² = x³ − x + 1</span><span>Point addition</span></figcaption>
  </figure>`);

// ---- Alternate header: the settlement line and the four uses, in a 2×2 grid on the right.
// Everything stays out of the bottom-left, where X places the profile picture. ----
const bannerOracle = page(1500, 500, LIGHT, `
  .head { position: absolute; left: 96px; top: 118px; }
  .head h1 { margin: 18px 0 0; font-size: 52px; line-height: 1.08; white-space: nowrap; }
  .uses { position: absolute; left: 800px; right: 96px; top: 118px; display: grid; grid-template-columns: 1fr 1fr; }
  .uses > div { padding: 20px 24px 22px 0; display: flex; flex-direction: column; gap: 6px; font-size: 20px; line-height: 1.35;
                color: ${LIGHT.fg2}; border-top: 1px solid ${LIGHT.rule2}; }
  .uses > div:nth-child(odd):not(.uses__label) { padding-left: 24px; border-left: 1px solid ${LIGHT.rule}; }
  .uses > .uses__label { grid-column: 1 / -1; border-top: 0; padding: 0 0 12px; font-size: 13px; color: ${LIGHT.fg3}; }
  .uses b { color: ${LIGHT.fg}; font-weight: 600; font-size: 27px; letter-spacing: -0.01em; }
  .uses .n { font-family: "Plex Mono", monospace; font-size: 14px; color: ${LIGHT.accent}; }`, `
  <div class="head">
    <div class="eyebrow">Settlement</div>
    <h1 class="serif">Markets settle by verifying<br>proofs, <em>not by trusting<br>an oracle.</em></h1>
  </div>
  <div class="uses">
    <div class="uses__label eyebrow">How projects use a market</div>
    <div><span class="n">01</span><b>Bounty</b><span>YES liquidity is the reward.</span></div>
    <div><span class="n">02</span><b>Hedge</b><span>YES pays out on a break.</span></div>
    <div><span class="n">03</span><b>Kill switch</b><span>Contracts halt on a break.</span></div>
    <div><span class="n">04</span><b>Migration signal</b><span>Prices say when to move.</span></div>
  </div>`);

// ---- Post card 1: the settlement rule ----
const card = (t, body, css = "") => page(1200, 675, t, `
  .top { position: absolute; left: 72px; right: 72px; top: 56px; display: flex; justify-content: space-between; align-items: center;
         padding-bottom: 22px; border-bottom: 1px solid ${t.fg}; }
  .bottom { position: absolute; left: 72px; right: 72px; bottom: 48px; display: flex; justify-content: space-between; }
  ${css}`, `
  <div class="top">${wordmark(t, 30)}<span class="eyebrow" style="text-transform:none;letter-spacing:0.02em;font-size:15px">hardness.market</span></div>
  ${body}
  <div class="bottom eyebrow"><span>Sepolia testnet · contracts unaudited</span><span>Discrete log · six curves</span></div>`);

const settle = card(LIGHT, `
  <div style="position:absolute;left:72px;right:72px;top:150px">
    <div class="eyebrow">Settlement</div>
    <h1 class="serif" style="margin:16px 0 0;font-size:64px;line-height:1.06;max-width:15em">Markets settle by verifying proofs, <em>not by trusting an oracle.</em></h1>
  </div>
  <div class="steps">
    <div><span class="n">01</span><b>Challenge from public entropy</b><span>A block hash, mapped to a point nobody chose.</span></div>
    <div><span class="n">02</span><b>Proof verified onchain</b><span>The contract checks k·G = P itself.</span></div>
    <div><span class="n">03</span><b>Settles in the proof's block</b><span>YES wins at once. No proof by the deadline: NO.</span></div>
  </div>`, `
  .steps { position: absolute; left: 72px; right: 72px; top: 400px; display: grid; grid-template-columns: repeat(3, 1fr); border-top: 1px solid ${LIGHT.rule2}; }
  .steps > div { padding: 18px 24px 0 0; display: flex; flex-direction: column; gap: 6px; font-size: 17px; line-height: 1.4; color: ${LIGHT.fg2}; }
  .steps > div + div { padding-left: 24px; border-left: 1px solid ${LIGHT.rule}; }
  .steps b { color: ${LIGHT.fg}; font-weight: 600; font-size: 19px; }
  .steps .n { font-family: "Plex Mono", monospace; font-size: 13px; color: ${LIGHT.accent}; }`);

// ---- Post card 2: four uses, dark ----
const uses = card(DARK, `
  <div style="position:absolute;left:72px;right:72px;top:150px">
    <div class="eyebrow">Uses</div>
    <h1 class="serif" style="margin:16px 0 0;font-size:64px;line-height:1.06">One market, <em>four jobs.</em></h1>
  </div>
  <div class="steps">
    <div><span class="n">01</span><b>Bounty</b><span>YES liquidity is the reward for breaking an assumption.</span></div>
    <div><span class="n">02</span><b>Hedge</b><span>Each YES pays 1 USDC in the block a break is proven.</span></div>
    <div><span class="n">03</span><b>Kill switch</b><span>Contracts read the outcome and halt in the same block.</span></div>
    <div><span class="n">04</span><b>Migration signal</b><span>Prices across deadlines show when to move.</span></div>
  </div>`, `
  .steps { position: absolute; left: 72px; right: 72px; top: 330px; display: grid; grid-template-columns: repeat(4, 1fr); border-top: 1px solid ${DARK.rule2}; }
  .steps > div { padding: 20px 22px 0 0; display: flex; flex-direction: column; gap: 8px; font-size: 17px; line-height: 1.42; color: ${DARK.fg2}; }
  .steps > div + div { padding-left: 22px; border-left: 1px solid ${DARK.rule}; }
  .steps b { color: ${DARK.fg}; font-weight: 600; font-size: 21px; }
  .steps .n { font-family: "Plex Mono", monospace; font-size: 13px; color: ${DARK.accent}; }`);

// ---- Link preview (og:image) for hardness.market: the headline and the figure ----
const og = card(LIGHT, `
  <div style="position:absolute;left:72px;top:150px;width:600px">
    <div class="eyebrow">Onchain pricing for cryptographic assumptions</div>
    <h1 class="serif" style="margin:16px 0 0;font-size:48px;line-height:1.08;white-space:nowrap">Every protocol's security<br>rests on assumptions<br>nobody prices.<br><em>Hardnessmarket prices them.</em></h1>
  </div>
  <figure style="position:absolute;right:72px;top:160px;width:400px;margin:0">
    ${curveFigure(LIGHT, { W: 400, H: 250, X0: -2, X1: 2.7, Y: 3 })}
    <figcaption class="eyebrow" style="font-size:12px;margin-top:10px;padding-top:8px;border-top:1px solid ${LIGHT.rule2};display:flex;justify-content:space-between"><span style="text-transform:none;letter-spacing:0.04em">FIG. 1 · y² = x³ − x + 1</span><span>Point addition</span></figcaption>
  </figure>`);

// ---- Home-screen icon: the mark on the light background ----
const touch = page(180, 180, LIGHT, "", `<div style="position:absolute;inset:0;display:grid;place-items:center">${mark(LIGHT, 112, LIGHT.accent)}</div>`);

const PUBLIC = resolve(here, "../../public");
const assets = [
  ["avatar", 400, 400, avatar(DARK, DARK.accent)],
  ["avatar-light", 400, 400, avatar(LIGHT, LIGHT.accent)],
  ["banner", 1500, 500, banner],
  ["banner-oracle", 1500, 500, bannerOracle],
  ["card-settle", 1200, 675, settle],
  ["card-uses", 1200, 675, uses],
  ["og", 1200, 630, og, PUBLIC],
  ["apple-touch-icon", 180, 180, touch, PUBLIC, 1],
];

(async () => {
  const browser = await chromium.launch();
  for (const [name, w, h, html, dir = here, dpr = 2] of assets) {
    const file = join(here, `${name}.html`);
    writeFileSync(file, html);
    const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
    await p.goto(`file://${file}`);
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: join(dir, `${name}.png`) });
    await p.close();
    console.log(`${join(dir, name)}.png ${w * dpr}×${h * dpr}`);
  }
  await browser.close();
})();
