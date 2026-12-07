import { useState } from "react";
import { CURVES, curveById, type CurveId } from "../curves";
import { useApp } from "../chain/AppData";
import type { MarketView } from "../chain/market";
import { Lockjaw, type Mood } from "./Lockjaw";
import { CurveArt } from "./CurveArt";
import { RESTRICTED_NOTE, useRestricted } from "../geo";
import { CurveSticker, pct, usd } from "./bits";

function moodFor(p: number): Mood {
  if (p < 0.1) return "smug";
  if (p < 0.2) return "wow";
  return "nervous";
}

function Hero() {
  const { markets } = useApp();
  const priced = markets.filter((m) => m.price !== null);
  const avg = priced.length ? priced.reduce((s, m) => s + m.price!, 0) / priced.length : 0;
  return (
    <section className="hero">
      <div className="hero__copy">
        <p className="eyebrow">a prediction market settled by proofs</p>
        <h1>
          Will anyone <span className="squiggle">break</span> the curve?
        </h1>
        <p className="lede">
          Predict whether the elliptic-curve cryptography behind wallets, passkeys and signatures gets broken before a deadline.
          Smart contracts verify proofs that anyone can provide to settle markets automatically.
        </p>
        <div className="hero__cta">
          <a className="btn btn--tomato" href="#/markets">Pick a curve →</a>
          <a className="btn btn--paper" href="#/how">How does it resolve?</a>
        </div>
      </div>
      <div className="hero__art">
        <CurveArt />
        <div className="hero__lock">
          <Lockjaw mood={moodFor(avg)} size={200} />
          <div className="speech">
            “Go on. Find my private key. <i>I'll wait.</i>”
          </div>
        </div>
      </div>
    </section>
  );
}

function Ticker() {
  const { markets } = useApp();
  // The soonest open deadline for each curve.
  const soonest = CURVES.flatMap((c) => {
    const m = markets.filter((x) => x.curve === c.id && x.status === "open").sort((a, b) => a.deadline - b.deadline)[0];
    return m ? [m] : [];
  });
  if (!soonest.length) return null;
  const items = [...soonest, ...soonest, ...soonest];
  return (
    <div className="ticker" aria-hidden>
      <div className="ticker__track">
        {items.map((m, i) => (
          <span key={i} className="ticker__item">
            {curveById(m.curve).emoji} {curveById(m.curve).short} by {shortDate(m.deadline)}: <b>{m.price === null ? "–" : pct(m.price)}</b> YES
          </span>
        ))}
      </div>
    </div>
  );
}

const byDeadline = (a: MarketView, b: MarketView) => a.deadline - b.deadline;
const shortDate = (t: number) => new Date(t * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** Odds at each deadline, so you can see how the market prices time. */
function TermChart({ markets }: { markets: MarketView[] }) {
  const pts = markets.filter((m) => m.price !== null);
  if (pts.length < 2) return null;
  const w = 280, h = 64, pad = 8;
  const max = Math.max(...pts.map((m) => m.price!)) * 1.15;
  const t0 = pts[0].deadline, t1 = pts[pts.length - 1].deadline;
  const xy = pts.map((m) => [pad + ((m.deadline - t0) / (t1 - t0 || 1)) * (w - pad * 2), h - pad - (m.price! / max) * (h - pad * 2)] as const);
  const d = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  return (
    <figure className="term">
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`YES odds rise from ${pct(pts[0].price!)} to ${pct(pts[pts.length - 1].price!)} across ${pts.length} deadlines`}>
        <path d={`${d} L${xy[xy.length - 1][0]},${h} L${xy[0][0]},${h} Z`} className="term__area" />
        <path d={d} className="term__line" />
        {xy.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="3.5" className="term__dot" />)}
      </svg>
      <figcaption className="tiny muted">YES odds by deadline</figcaption>
    </figure>
  );
}

function ExpiryRow({ m }: { m: MarketView }) {
  const done = m.status !== "open";
  return (
    <a className={`expiry ${done ? "expiry--done" : ""}`} href={`#/market/${m.key}`}>
      <span className="expiry__date">{done ? "" : "by "}{shortDate(m.deadline)}</span>
      {m.status === "broken" && <span className="expiry__pill expiry__pill--yes">YES won</span>}
      {m.status === "held" && <span className="expiry__pill expiry__pill--no">NO won</span>}
      {m.volume ? <span className="expiry__vol">{compactUsd(m.volume)} vol</span> : null}
      {!done && <span className="expiry__pill">{m.price === null ? "–" : pct(m.price)}<small> YES</small></span>}
      <span className="expiry__go" aria-hidden>›</span>
    </a>
  );
}

const compactUsd = (n: number) => (n >= 1000 ? `$${(n / 1000).toLocaleString("en-US", { maximumFractionDigits: n >= 100_000 ? 0 : 1 })}k` : usd(n));

const SHOW = 4;

function CurveCard({ curve, markets, i }: { curve: CurveId; markets: MarketView[]; i: number }) {
  const c = curveById(curve);
  const [all, setAll] = useState(false);
  const open = markets.filter((m) => m.status === "open").sort(byDeadline);
  const done = markets.filter((m) => m.status !== "open").sort((a, b) => b.deadline - a.deadline);
  const expanded = all || open.length === 0; // with nothing open, just show the results
  const hidden = open.length === 0 ? 0 : Math.max(0, open.length - SHOW) + done.length;
  const rows = expanded ? [...open, ...done] : open.slice(0, SHOW);
  const volume = markets.reduce((s, m) => s + (m.volume ?? 0), 0);
  return (
    <div className="card curve-markets" style={{ ["--tilt" as string]: `${(i % 3) - 1}deg`, ["--accent" as string]: `var(${c.color})` }}>
      <div className="market-card__top">
        <CurveSticker curve={curve} />
        <span className="chip chip--quiet">{open.length} open</span>
      </div>
      <h3>Will {c.short} break?</h3>
      <p className="muted small">{c.nickname} · {c.usedBy}</p>
      <TermChart markets={open} />
      {open.length === 0 && <p className="small muted">No open markets right now.{done.length ? " Past results:" : ""}</p>}
      <div className="expiries">
        {rows.map((m) => <ExpiryRow key={m.key} m={m} />)}
      </div>
      {hidden > 0 && (
        <button className="chip expiries__more" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show ${hidden} more${done.length ? ` (${done.length} resolved)` : ""}`}
        </button>
      )}
      {volume > 0 && <p className="tiny muted">{usd(volume)} total volume across all deadlines</p>}
    </div>
  );
}

export function Markets({ compact }: { compact?: boolean }) {
  const { markets, mode, error } = useApp();
  const curves = CURVES.filter((c) => markets.some((m) => m.curve === c.id));
  return (
    <section className="section" id="markets">
      <div className="section__head">
        <div>
          <h2>{compact ? "Open markets" : "Every curve, every deadline"}</h2>
          <p className="muted">One card per curve. Pick a deadline to see that market.</p>
        </div>
      </div>
      {error && <p className="verdict verdict--miss">{error}</p>}
      {mode === "loading" && <p className="muted">Reading markets from the chain…</p>}
      {mode !== "loading" && !markets.length && <p className="muted">No markets yet.</p>}
      <div className="grid">
        {curves.map((c, i) => <CurveCard key={c.id} curve={c.id} markets={markets.filter((m) => m.curve === c.id)} i={i} />)}
      </div>
    </section>
  );
}

export function HowItWorks() {
  const panels: { n: number; title: string; body: string; mood: Mood; color: string }[] = [
    { n: 1, title: "A challenge nobody can cheat", body: "Each market turns a recent Ethereum block hash into a public key. Nobody, not even the market's creator, knows the private key behind it.", mood: "smug", color: "var(--c-lemon)" },
    { n: 2, title: "Pick a side", body: "Buy YES if you think the curve will break, or NO if you think it will hold. A winning share pays 1 USDC, so a 7¢ price means the market thinks a break is about 7% likely.", mood: "wow", color: "var(--c-sky)" },
    { n: 3, title: "Proofs, not claims", body: "YES wins only if someone submits the private key on-chain: for this challenge, or for any public challenge on the same curve.", mood: "nervous", color: "var(--c-bubblegum)" },
    { n: 4, title: "It settles itself", body: "A proof accepted before the deadline? YES pays out instantly. Deadline passes with no proof? NO pays out. Nobody has to vote.", mood: "broken", color: "var(--c-mint)" },
  ];
  return (
    <section className="section" id="how">
      <div className="section__head"><h2>How it works, in four steps</h2></div>
      <div className="comic">
        {panels.map((p) => (
          <div className="comic__panel" key={p.n} style={{ background: p.color }}>
            <span className="comic__num">{p.n}</span>
            <Lockjaw mood={p.mood} size={92} body="var(--paper)" />
            <h3>{p.title}</h3>
            <p>{p.body}</p>
          </div>
        ))}
      </div>
      <div className="callout">
        <b>No bounty, no oracle.</b> There's no cash prize for a breaker. The only way to profit from a break is to hold YES shares.
        And because the contract checks the private key itself, you never have to trust anyone to report the outcome.
      </div>
    </section>
  );
}

export function Home() {
  const restricted = useRestricted();
  return (
    <>
      {restricted && (
        <div className="geo-banner" role="status">
          <b>{RESTRICTED_NOTE}</b> Hardnessmarket can't be used from the United States, its territories or sanctioned
          regions (see the <a href="#/terms">Terms</a>). You can still browse the markets.
        </div>
      )}
      <Hero />
      <Ticker />
      <Markets compact />
      <HowItWorks />
    </>
  );
}
