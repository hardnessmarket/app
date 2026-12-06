import { useMemo, useState } from "react";
import type { Address } from "viem";
import { hardnessMarketAbi } from "../chain/abi";
import { useApp, useMarket } from "../chain/AppData";
import type { MarketView } from "../chain/market";
import { useTx } from "../chain/tx";
import { CURVE_GUIDE } from "../curveGuide";
import { curveById, deriveChallenge, dstFor, parseScalar, samePoint, scalarMatches } from "../curves";
import { Lockjaw } from "./Lockjaw";
import { LiveTradePanel, SharesPanel, TxStatus, WalletGate } from "./LiveTrade";
import { LiquidityCard, LiquidityPanel, MarketStats } from "./Liquidity";
import { PriceChart } from "./PriceChart";
import { CopyIcon, CrackOMeter, CurveSticker, dateStr, pct, shortHex } from "./bits";

/* ---------- demo trading (play money) ---------- */

type Side = "BuyYes" | "SellYes" | "BuyNo" | "SellNo";
const SIDES: { side: Side; label: string; send: "USDC" | "YES" | "NO" }[] = [
  { side: "BuyYes", label: "Buy YES", send: "USDC" },
  { side: "BuyNo", label: "Buy NO", send: "USDC" },
  { side: "SellYes", label: "Sell YES", send: "YES" },
  { side: "SellNo", label: "Sell NO", send: "NO" },
];

const DEPTH = 40_000; // pretend pool depth for the demo price impact
const clampP = (p: number) => Math.min(0.99, Math.max(0.01, p));
const buyYesAvg = (p: number, a: number) => clampP(p * (1 + a / (2 * DEPTH)));
const sellYesAvg = (p: number, s: number) => clampP(p * (1 - (s * p) / (2 * DEPTH)));

interface Quote { out: number; extra?: number; newPrice: number; outLabel: string }

function quote(side: Side, p: number, amt: number): Quote {
  switch (side) {
    case "BuyYes":
      return { out: amt / buyYesAvg(p, amt), newPrice: clampP(p * (1 + amt / DEPTH)), outLabel: "YES" };
    case "SellYes":
      return { out: amt * sellYesAvg(p, amt), newPrice: clampP(p * (1 - (amt * p) / DEPTH)), outLabel: "USDC" };
    case "BuyNo":
      return { out: amt, extra: amt * sellYesAvg(p, amt), newPrice: clampP(p * (1 - (amt * p) / DEPTH)), outLabel: "NO" };
    case "SellNo":
      return { out: Math.max(0, amt - amt * buyYesAvg(p, amt * p)), newPrice: clampP(p * (1 + (amt * p) / DEPTH)), outLabel: "USDC" };
  }
}

interface PlayWallet { USDC: number; YES: number; NO: number }

function DemoTradePanel({ price, setPrice }: { price: number; setPrice: (p: number) => void }) {
  const [side, setSide] = useState<Side>("BuyYes");
  const [amount, setAmount] = useState("100");
  const [wallet, setWallet] = useState<PlayWallet>({ USDC: 1000, YES: 0, NO: 0 });
  const [toast, setToast] = useState<string | null>(null);
  const meta = SIDES.find((s) => s.side === side)!;
  const amt = Number(amount);
  const q = amt > 0 && Number.isFinite(amt) ? quote(side, price, amt) : null;
  const tooMuch = !!q && amt > wallet[meta.send];
  const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

  function trade() {
    if (!q || tooMuch) return;
    const w = { ...wallet };
    w[meta.send] -= amt;
    if (side === "BuyYes") w.YES += q.out;
    if (side === "BuyNo") { w.NO += q.out; w.USDC += q.extra ?? 0; }
    if (side === "SellYes" || side === "SellNo") w.USDC += q.out;
    setWallet(w);
    setPrice(q.newPrice);
    setToast(`${meta.label}: ${fmt(amt)} ${meta.send} → ${fmt(q.out)} ${q.outLabel}${q.extra ? ` + ${fmt(q.extra)} USDC` : ""}`);
    setTimeout(() => setToast(null), 2600);
  }

  return (
    <div className="card trade">
      <div className="trade__head">
        <h3>Make a prediction</h3>
        <span className="chip chip--quiet" title="Trades here are simulated with play money">play money</span>
      </div>
      <div className="seg" role="tablist" aria-label="Trade side">
        {SIDES.map((s) => (
          <button key={s.side} role="tab" aria-selected={side === s.side} className={`seg__btn ${s.side.endsWith("Yes") ? "is-yes" : "is-no"} ${side === s.side ? "is-on" : ""}`} onClick={() => setSide(s.side)}>
            {s.label}
          </button>
        ))}
      </div>
      <label className="field">
        <span>You send ({meta.send})</span>
        <div className="field__row">
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} />
          <button className="chip" onClick={() => setAmount(String(Math.floor(wallet[meta.send] * 100) / 100))}>max</button>
        </div>
      </label>
      <div className="trade__quote">
        <div><span>You get about</span><b>{q ? `${fmt(q.out)} ${q.outLabel}` : "–"}</b></div>
        {q?.extra !== undefined && <div><span>Plus a rebate of</span><b>{fmt(q.extra)} USDC</b></div>}
        <div><span>Odds after</span><b>{q ? pct(q.newPrice) : "–"}</b></div>
      </div>
      <button className={`btn btn--block ${side.endsWith("Yes") ? "btn--tomato" : "btn--mint"}`} disabled={!q || tooMuch} onClick={trade}>
        {tooMuch ? `Not enough ${meta.send}` : meta.label}
      </button>
      <div className="wallet">
        <span>💵 {fmt(wallet.USDC)} USDC</span>
        <span>💥 {fmt(wallet.YES)} YES</span>
        <span>🛡️ {fmt(wallet.NO)} NO</span>
      </div>
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}

/* ---------- the challenge ---------- */

const QUIPS = [
  "Nope. Still hard.",
  "Lockjaw yawns.",
  "Not even close. Probably.",
  "That's a number, but not the number.",
  "Try again in about 10⁷⁰ years.",
  "The discrete log remains discreet.",
  "Swing and a miss!",
];

function CrackBox({ m }: { m: MarketView }) {
  const c = curveById(m.curve);
  const { state, run } = useTx();
  const [input, setInput] = useState("");
  const [verdict, setVerdict] = useState<{ kind: "miss" | "hit" | "error"; msg?: string; scalar?: bigint } | null>(null);
  const [tries, setTries] = useState(0);
  const [shake, setShake] = useState(0);
  const point = m.challenge;

  function attempt(raw: string) {
    if (!point) return;
    try {
      const k = parseScalar(raw);
      setTries((t) => t + 1);
      if (scalarMatches(m.curve, k, point)) setVerdict({ kind: "hit", scalar: k });
      else {
        setVerdict({ kind: "miss", msg: QUIPS[Math.floor(Math.random() * QUIPS.length)] });
        setShake((s) => s + 1);
      }
    } catch (e) {
      setVerdict({ kind: "error", msg: (e as Error).message });
    }
  }

  function lucky() {
    const b = crypto.getRandomValues(new Uint8Array(31));
    const hex = "0x" + Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
    setInput(hex);
    attempt(hex);
  }

  const submitProof = (scalar: bigint) =>
    run("Proof accepted! Every market using this challenge now resolves YES.", (write) =>
      write({ label: "Submit proof", address: m.anchor as Address, abi: hardnessMarketAbi, functionName: "submitProof", args: [scalar] }).then(() => {}),
    );

  if (!point) {
    return (
      <div className="card crack">
        <h3>Think you can crack it?</h3>
        <p className="muted">
          This {c.name} demo challenge can't be derived in the browser. Derive it with gnark-crypto's <code>bn254.HashToG1</code>,
          then call <code>submitProof(scalar)</code> on the anchor contract.
        </p>
      </div>
    );
  }

  const solved = m.solvedAt > 0;
  return (
    <div className="card crack">
      <div className="crack__head">
        <div key={shake} className={verdict?.kind === "miss" ? "shake" : ""}>
          <Lockjaw mood={solved || verdict?.kind === "hit" ? "cracked" : verdict?.kind === "miss" ? "smug" : "wow"} size={84} body={`var(${c.color})`} />
        </div>
        <div>
          <h3>{solved ? "This challenge is solved" : "Think you can crack it?"}</h3>
          <p className="muted small">
            {solved
              ? `Someone proved the private key on ${dateStr(m.solvedAt)}.`
              : `Type a private key. Your browser multiplies the ${c.name} generator by it and checks whether it lands on this market's challenge. Nothing is sent anywhere.`}
          </p>
        </div>
      </div>
      {!solved && (
        <>
          <form className="field__row" onSubmit={(e) => { e.preventDefault(); attempt(input); }}>
            <input className="mono" placeholder="0x… or a decimal number" value={input} onChange={(e) => setInput(e.target.value)} aria-label="Private key guess" />
            <button className="btn btn--ink" type="submit">Try it</button>
          </form>
          <div className="crack__foot">
            <button className="chip" onClick={lucky}>🎲 I'm feeling lucky</button>
            <span className="tiny muted">{tries} {tries === 1 ? "guess" : "guesses"} so far · odds per guess ≈ 1 in 2<sup>{m.curve === 0 || m.curve === 1 || m.curve === 4 ? "252+" : "254+"}</sup></span>
          </div>
        </>
      )}
      {verdict && verdict.kind !== "hit" && <p className="verdict verdict--miss">{verdict.msg}</p>}
      {verdict?.kind === "hit" && (
        <div className="verdict verdict--hit">
          <p>🎉 It matches! You just broke {c.name}.</p>
          {m.live ? (
            <>
              <p className="small">
                Submitting puts the key in a public transaction, so anyone can see it before it lands. If you want to profit, buy your YES shares first.
              </p>
              <WalletGate>
                <button className="btn btn--tomato btn--block" disabled={!!state.busy} onClick={() => submitProof(verdict.scalar!)}>Submit proof on-chain</button>
              </WalletGate>
            </>
          ) : (
            <p className="small">This is a demo market, so there's nothing to submit.</p>
          )}
        </div>
      )}
      <TxStatus s={state} />
    </div>
  );
}

function ChallengeCard({ m }: { m: MarketView }) {
  const c = curveById(m.curve);
  // On live markets, re-derive the point in the browser and compare with what the contract stores.
  const check = useMemo(() => {
    if (!m.live || !m.challenge || !c.browser) return null;
    try { return samePoint(deriveChallenge(m.anchor, m.curve, m.seed), m.challenge); } catch { return false; }
  }, [m.live, m.challenge, m.anchor, m.curve, m.seed, c.browser]);
  const p = m.challenge;
  const rows: [string, string][] = p
    ? m.curve === 5
      ? [["x (part 1)", p.x], ["x (part 2)", p.xIm!], ["y (part 1)", p.y], ["y (part 2)", p.yIm!]]
      : [["x", p.x], ["y", p.y]]
    : [];
  return (
    <div className="card challenge">
      <h3>The challenge</h3>
      <p className="small">
        A challenge is a public key whose <b>private key</b> (one very large number) nobody knows. Finding it proves {c.name} can be broken.
        This market resolves YES if anyone proves that by the deadline, in either of two ways. Both count the same:
      </p>
      <ul className="challenge__ways small">
        <li><b>This market's own challenge:</b> the point below. Its private key can be submitted right here.</li>
        <li>
          <b>Any public {c.name} challenge:</b> a point anyone can make from a message of their choosing. Proving its private key on-chain
          settles every {c.name} market at once. <a href="#/curves">Submit one here</a>.
        </li>
      </ul>
      <p className="muted small">
        Nobody knows this market's answer, not even its creator. The point below was made by putting public Ethereum data through a scrambling
        (hash) function, so no one ever picked a private key to begin with.
      </p>
      {rows.length > 0 && <p className="tiny muted">This market's challenge point{m.curve === 5 ? " (each coordinate has two parts on this curve)" : ""}:</p>}
      {rows.map(([label, v]) => (
        <div className="hexrow" key={label}>
          <span className="hexrow__label">{label}</span>
          <code className="hexrow__val">{v}</code>
          <CopyIcon text={v} what={`${label} coordinate`} />
        </div>
      ))}
      {!p && <p className="small muted">This demo challenge can't be shown in the browser for {c.name}.</p>}
      {check === true && <p className="status status--holds small">✅ Checked in your browser: this challenge really was made from the public data below</p>}
      {check === false && <p className="status status--bad small">⚠️ Your browser got a different challenge from the public data below. Be careful with this market.</p>}
      {m.live && !c.browser && <p className="tiny muted">Your browser can't recreate {c.name} challenges yet, so this one hasn't been checked here.</p>}
      <details className="origin">
        <summary>Where did this challenge come from?</summary>
        <dl className="facts">
          <div>
            <dt>Challenge contract</dt>
            <dd>
              <span className="hexline"><code>{m.anchor}</code><CopyIcon text={m.anchor} what="contract address" /></span>
              <span className="facts__hint">
                {m.linked && m.anchorKey
                  ? <>This market reuses the challenge of <a href={`#/market/${m.anchorKey}`}>an earlier market</a> with a different deadline. Solutions are submitted there and count for both.</>
                  : "The market contract that created this challenge and checks submitted answers."}
              </span>
            </dd>
          </div>
          <div>
            <dt>Random seed</dt>
            <dd>
              <span className="hexline"><code>{m.seed}</code><CopyIcon text={m.seed} what="seed" /></span>
              <span className="facts__hint">The block hash of an Ethereum block from just before the market launched. Nobody controls it.</span>
            </dd>
          </div>
          <div>
            <dt>Recipe</dt>
            <dd>
              <span className="hexline"><code>{dstFor(m.curve)}</code><CopyIcon text={dstFor(m.curve)} what="recipe" /></span>
              <span className="facts__hint">The name of the published, standard method (RFC 9380) used to turn the seed into a point on this curve.</span>
            </dd>
          </div>
        </dl>
      </details>
      <a className="small" href={`#/verify?m=${m.key}`}>Check this challenge yourself →</a>
    </div>
  );
}

function CurveGuideCard({ m }: { m: MarketView }) {
  const c = curveById(m.curve);
  const g = CURVE_GUIDE[m.curve];
  return (
    <div className="card guide" style={{ ["--accent" as string]: `var(${c.color})` }}>
      <div className="guide__head">
        <span className="guide__emoji" aria-hidden>{c.emoji}</span>
        <div>
          <p className="eyebrow">meet the curve</p>
          <h3>{c.name}</h3>
          <p className="guide__tagline">{g.tagline}</p>
        </div>
      </div>
      <p>{g.what}</p>
      <h4>What it keeps safe</h4>
      <ul className="guide__chips">
        {g.protects.map((x) => <li key={x}>{x}</li>)}
      </ul>
      <div className="guide__crack">
        <b>💥 If it cracked</b>
        <p>{g.ifCracked}</p>
      </div>
    </div>
  );
}

/** Every deadline for this curve, so you can hop between them. */
function Deadlines({ m }: { m: MarketView }) {
  const { markets } = useApp();
  const siblings = markets.filter((x) => x.curve === m.curve).sort((a, b) => a.deadline - b.deadline);
  if (siblings.length < 2) return null;
  return (
    <nav className="deadlines" aria-label={`Other ${curveById(m.curve).name} deadlines`}>
      {siblings.map((x) => (
        <a key={x.key} href={`#/market/${x.key}`} className={`chip ${x.key === m.key ? "chip--on" : ""}`} aria-current={x.key === m.key ? "page" : undefined}>
          {new Date(x.deadline * 1000).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" })}
          {x.status === "open" ? (x.price === null ? "" : ` · ${pct(x.price)}`) : x.status === "cracked" ? " · YES won" : " · NO won"}
        </a>
      ))}
    </nav>
  );
}

function StatusBanner({ m }: { m: MarketView }) {
  const c = curveById(m.curve);
  if (m.status === "open") return null;
  if (m.status === "cracked") {
    const how = m.solvedAt && m.solvedAt <= m.deadline
      ? `this market's challenge was solved on ${dateStr(m.solvedAt)}`
      : `a public ${c.name} break was recorded on ${dateStr(m.publicBreakAt)}`;
    return (
      <div className="banner banner--cracked">
        <Lockjaw mood="cracked" size={70} body={`var(${c.color})`} />
        <div><h3>Resolved: YES 💥</h3><p>{how[0].toUpperCase() + how.slice(1)}. YES shares redeem for 1 USDC each.</p></div>
      </div>
    );
  }
  return (
    <div className="banner banner--held">
      <Lockjaw mood="smug" size={70} body={`var(${c.color})`} />
      <div><h3>Resolved: NO 🛡️</h3><p>The deadline passed with no proof. NO shares redeem for 1 USDC each.</p></div>
    </div>
  );
}

/** The deadline to the second, in UTC, e.g. "Dec 5, 2031, 23:59:59 UTC". */
const exactUtc = (t: number) =>
  new Date(t * 1000).toLocaleString("en-US", {
    month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", timeZone: "UTC",
  }) + " UTC";

export function MarketPage({ id }: { id: string }) {
  const { mode } = useApp();
  const m = useMarket(id);
  const [demoPrice, setDemoPrice] = useState<number | null>(null);
  if (mode === "loading") return <section className="section center"><Lockjaw mood="wow" /><p>Reading the chain…</p></section>;
  if (!m) {
    return (
      <section className="section center">
        <Lockjaw mood="wow" />
        <h2>No market called “{shortHex(id)}”.</h2>
        <a className="btn btn--paper" href="#/markets">See all markets</a>
      </section>
    );
  }
  const c = curveById(m.curve);
  const price = m.live ? m.price : demoPrice ?? m.price;
  return (
    <section className="section market">
      <a className="back" href="#/markets">← all markets</a>
      <div className="market__head">
        <CurveSticker curve={m.curve} big />
        <h1>Does {c.name} crack by {dateStr(m.deadline)}?</h1>
        <Deadlines m={m} />
        <details className="muted resolves">
          <summary>
            Resolves <b>YES</b> if anyone proves a {c.name} private key on-chain at or before <b>{exactUtc(m.deadline)}</b>.
          </summary>
          <p>Either of these counts:</p>
          <ul>
            <li>
              Someone submits the private key for {m.linked ? <>the challenge this market shares with <a href={`#/market/${m.anchorKey}`}>an earlier market</a></> : "this market's challenge point"} and
              the contract accepts it.
            </li>
            <li>Someone proves the private key for any public {c.name} challenge: a point anyone can make from a message of their choosing.</li>
          </ul>
          <p>
            Otherwise it resolves <b>NO</b>. Times are Ethereum block timestamps. The contract checks the proof itself and settles automatically:
            nobody votes on or reports the outcome.
          </p>
        </details>
      </div>
      <StatusBanner m={m} />
      <div className="market__layout">
        <div className="stack">
          <div className="card odds-card">
            <div className="odds-card__meter">
              <CrackOMeter p={price ?? 0} />
              <div className="odds-card__big">
                <b>{price === null ? "–" : pct(price)}</b>
                <span>chance of YES</span>
              </div>
            </div>
            {m.history && m.history.length > 0 && price !== null && (
              <div className="odds-card__chart">
                <PriceChart history={m.history} price={price} progress={m.historyProgress} />
              </div>
            )}
            <MarketStats m={m} price={price} />
            {m.live && <p className="tiny muted">Spot price from the Uniswap v4 pool · market <code>{shortHex(m.address)}</code></p>}
          </div>
          <LiquidityCard m={m} price={price} />
          <CurveGuideCard m={m} />
          <ChallengeCard m={m} />
        </div>
        <div className="stack">
          {m.live ? <LiveTradePanel m={m} /> : <DemoTradePanel price={price ?? 0.5} setPrice={setDemoPrice} />}
          {m.live && <SharesPanel m={m} />}
          <LiquidityPanel m={m} />
          <CrackBox m={m} />
        </div>
      </div>
    </section>
  );
}
