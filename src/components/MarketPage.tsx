import { useMemo, useState } from "react";
import { bytesToHex } from "@noble/hashes/utils";
import { toHex, type Address } from "viem";
import { hardnessMarketAbi, publicBreakRegistryAbi } from "../chain/abi";
import { useApp, useMarket } from "../chain/AppData";
import type { MarketView } from "../chain/market";
import { useTx } from "../chain/tx";
import { CURVE_GUIDE } from "../curveGuide";
import { challengeHash, curveById, deriveChallenge, dstFor, parseScalar, publicChallenge, publicDstFor, samePoint, scalarMatches } from "../curves";
import { Lockjaw } from "./Lockjaw";
import { BlockLink, LiveTradePanel, SharesPanel, TxStatus, WalletGate } from "./LiveTrade";
import { LiquidityCard, LiquidityPanel, MarketStats } from "./Liquidity";
import { PriceChart } from "./PriceChart";
import { CopyIcon, BreakOMeter, CurveSticker, dateStr, pct, shortHex } from "./bits";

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

type Target = "market" | "public";

/** One form for both ways to prove the curve is broken: this market's challenge, or a public challenge made from any message. */
function BreakBox({ m }: { m: MarketView }) {
  const c = curveById(m.curve);
  const { state, run } = useTx();
  const [target, setTarget] = useState<Target>("market");
  const [message, setMessage] = useState(`${c.short.toLowerCase()} is broken`);
  const [dst, setDst] = useState(publicDstFor(m.curve));
  const [input, setInput] = useState("");
  const [verdict, setVerdict] = useState<{ kind: "miss" | "hit" | "error"; msg?: string; scalar?: bigint; target?: Target } | null>(null);
  const [tries, setTries] = useState(0);
  const [shake, setShake] = useState(0);

  // The point a guess is checked against: the market's stored challenge, or the public challenge for this message.
  const pub = useMemo(() => {
    try { return { point: publicChallenge(m.curve, message, dst) }; } catch (e) { return { error: (e as Error).message }; }
  }, [m.curve, message, dst]);
  const point = target === "market" ? m.challenge : pub.point ?? null;
  const solved = target === "market" ? m.solvedAt > 0 : m.publicBreakAt > 0;
  const switchTo = (t: Target) => { setTarget(t); setVerdict(null); };

  function attempt(raw: string) {
    if (!point) return;
    try {
      const k = parseScalar(raw);
      setTries((t) => t + 1);
      if (scalarMatches(m.curve, k, point)) setVerdict({ kind: "hit", scalar: k, target });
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

  const submit = (scalar: bigint, t: Target) =>
    t === "market"
      ? run("Proof accepted. Every market on this challenge now resolves YES.", (write) =>
          write({ label: "Submit proof", address: m.anchor as Address, abi: hardnessMarketAbi, functionName: "submitProof", args: [scalar] }).then(() => {}),
        )
      : run(`Public break recorded. Every open ${c.name} market now resolves YES.`, (write) =>
          write({
            label: "Submit public break",
            address: m.contracts!.registry,
            abi: publicBreakRegistryAbi,
            functionName: "submit",
            args: [m.curve, toHex(new TextEncoder().encode(message)), toHex(new TextEncoder().encode(dst)), scalar],
          }).then(() => {}),
        );

  const hit = verdict?.kind === "hit" && verdict.target === target ? verdict : null;
  return (
    <div className="card break">
      <div className="break__head">
        <div key={shake} className={verdict?.kind === "miss" ? "shake" : ""}>
          <Lockjaw mood={solved || hit ? "broken" : verdict?.kind === "miss" ? "smug" : "wow"} size={84} body={`var(${c.color})`} />
        </div>
        <div>
          <h3>Think you can break it?</h3>
          <p className="muted small">
            Prove the private key of either challenge below before the deadline, and this market resolves YES.
          </p>
        </div>
      </div>
      <div className="seg seg--two" role="tablist" aria-label="Which challenge">
        <button role="tab" aria-selected={target === "market"} className={`seg__btn is-no ${target === "market" ? "is-on" : ""}`} onClick={() => switchTo("market")}>Market challenge</button>
        <button role="tab" aria-selected={target === "public"} className={`seg__btn is-no ${target === "public" ? "is-on" : ""}`} onClick={() => switchTo("public")}>Public challenge</button>
      </div>
      {target === "market" && <MarketChallenge m={m} />}
      {target === "public" && (
        <>
          <p className="small muted">
            Hash any message into a {c.name} point. Proving its private key resolves every open {c.name} market YES.
          </p>
          <label className="field">
            <span>Message</span>
            <input className="mono" value={message} onChange={(e) => { setMessage(e.target.value); setVerdict(null); }} />
          </label>
          <label className="field">
            <span>Domain separation tag</span>
            <input className="mono" value={dst} onChange={(e) => { setDst(e.target.value); setVerdict(null); }} />
          </label>
          {pub.error && <p className="verdict verdict--miss">{pub.error}</p>}
        </>
      )}
      {solved ? (
        <p className="status status--bad small">
          {target === "market"
            ? `💥 Solved on ${dateStr(m.solvedAt)}.`
            : `💥 ${c.name} was publicly broken on ${dateStr(m.publicBreakAt)}. Only the first proof counts.`}
        </p>
      ) : point ? (
        <>
          <form className="field" onSubmit={(e) => { e.preventDefault(); attempt(input); }}>
            <label htmlFor="break-key">Private key</label>
            <div className="field__row">
              <input id="break-key" className="mono" placeholder="0x… or a decimal number" value={input} onChange={(e) => setInput(e.target.value)} />
              <button className="btn btn--ink" type="submit">Try it</button>
            </div>
          </form>
          <div className="break__foot">
            <button className="chip" onClick={lucky}>🎲 I'm feeling lucky</button>
            <span className="tiny muted">{tries} {tries === 1 ? "guess" : "guesses"} so far · odds per guess ≈ 1 in 2<sup>{m.curve === 0 || m.curve === 1 || m.curve === 4 ? "252+" : "254+"}</sup></span>
          </div>
        </>
      ) : null}
      {verdict && verdict.kind !== "hit" && <p className="verdict verdict--miss">{verdict.msg}</p>}
      {hit && !solved && (
        <div className="verdict verdict--hit">
          <p>🎉 It matches. You broke {c.name}!</p>
          {m.live && m.contracts ? (
            <>
              <p className="small">
                Your key becomes public the moment you submit. To profit, buy YES first.
              </p>
              <WalletGate>
                <button className="btn btn--tomato btn--block" disabled={!!state.busy} onClick={() => submit(hit.scalar!, hit.target!)}>Submit proof</button>
              </WalletGate>
            </>
          ) : (
            <p className="small">Demo market: nothing to submit.</p>
          )}
        </div>
      )}
      <TxStatus s={state} />
    </div>
  );
}

/** This market's challenge point, the browser's check of it, and where it came from. Shown in the "Think you can break it?" box. */
function MarketChallenge({ m }: { m: MarketView }) {
  // On live markets, re-derive the point in the browser and compare with what the contract stores.
  const check = useMemo(() => {
    if (!m.live || !m.challenge) return null;
    try { return samePoint(deriveChallenge(m.anchor, m.curve, m.seed), m.challenge); } catch { return false; }
  }, [m.live, m.challenge, m.anchor, m.curve, m.seed]);
  const c = curveById(m.curve);
  const mixed = useMemo(() => {
    try { return "0x" + bytesToHex(challengeHash(m.anchor, m.curve, m.seed)); } catch { return null; }
  }, [m.anchor, m.curve, m.seed]);
  const msg = mixed && mixed + "0".repeat(64);
  const p = m.challenge;
  const rows: [string, string][] = p
    ? m.curve === 5
      ? [["x₁", p.x], ["x₂", p.xIm!], ["y₁", p.y], ["y₂", p.yIm!]]
      : [["x", p.x], ["y", p.y]]
    : [];
  return (
    <div className="break__challenge">
      <p className="small muted">
        Made by hashing public Ethereum data, so nobody, not even the market's creator, knows its private key.
      </p>
      {rows.length > 0 && (
        <>
          <p className="break__label">Challenge point</p>
          <p className="facts__hint break__hint">
            A public key on {c.name}: a point (x, y) on the curve. Its private key is the secret number <i>k</i> where <i>k</i> × <i>G</i> lands
            exactly here, with <i>G</i> the curve's standard starting point.
          </p>
        </>
      )}
      {rows.map(([label, v]) => (
        <div className="hexrow" key={label}>
          <span className="hexrow__label">{label}</span>
          <code className="hexrow__val">{v}</code>
          <CopyIcon text={v} what={`${label} coordinate`} />
        </div>
      ))}
      {check === true && <p className="status status--holds small">✅ Your browser rebuilt this point from public data and it matches.</p>}
      {check === false && <p className="status status--bad small">⚠️ Your browser rebuilt a different point from public data. Be careful with this market.</p>}
      <details className="origin">
        <summary>How your browser checked it</summary>
        <ol className="checksteps">
          <li>
            <span className="checksteps__num">1</span>
            <div>
              <h4>Gather the public inputs</h4>
              <dl className="checksteps__list">
                <div>
                  <dt>Market contract</dt>
                  <dd>
                    <span className="hexline"><code>{m.anchor}</code><CopyIcon text={m.anchor} what="contract address" /></span>
                    <span className="facts__hint">
                      {m.linked && m.anchorKey
                        ? <>Shared with <a href={`#/market/${m.anchorKey}`}>an earlier market</a>. Proofs go there and settle both.</>
                        : "Created this challenge and checks proofs."}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>Curve id</dt>
                  <dd className="checksteps__inline"><code>{m.curve}</code> ({c.name})</dd>
                </div>
                <div>
                  <dt>Random seed</dt>
                  <dd>
                    <span className="hexline"><code>{m.seed}</code><CopyIcon text={m.seed} what="seed" /></span>
                    <span className="facts__hint">Hash of an Ethereum <BlockLink hash={m.seed} live={m.live} /> from shortly before launch. Nobody controls it.</span>
                  </dd>
                </div>
              </dl>
            </div>
          </li>
          <li>
            <span className="checksteps__num">2</span>
            <div>
              <h4>Mix them together</h4>
              <p className="facts__hint">
                <code>keccak256(abi.encode("challenge", contract, curve id, seed))</code> blends them into one number. Change any input and it changes completely.
              </p>
              {mixed && <span className="hexline"><code>{mixed}</code><CopyIcon text={mixed} what="hash" /></span>}
            </div>
          </li>
          <li>
            <span className="checksteps__num">3</span>
            <div>
              <h4>Turn it into a point</h4>
              <p className="facts__hint">
                <code>point = hash_to_curve(msg, DST)</code>, the standard RFC 9380 method for this curve. The result must equal the challenge point above.
              </p>
              <dl className="checksteps__list">
                <div>
                  <dt>msg</dt>
                  <dd>
                    {msg && <span className="hexline"><code>{msg}</code><CopyIcon text={msg} what="message" /></span>}
                    <span className="facts__hint">The hash from step 2, followed by 32 zero bytes.</span>
                  </dd>
                </div>
                <div>
                  <dt>DST (domain separation tag)</dt>
                  <dd>
                    <span className="hexline"><code>"{dstFor(m.curve)}"</code><CopyIcon text={dstFor(m.curve)} what="tag" /></span>
                    <span className="facts__hint">Text mixed into the hashing, so this point can't be reused from any other protocol.</span>
                  </dd>
                </div>
              </dl>
            </div>
          </li>
        </ol>
      </details>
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
      <div className="guide__break">
        <b>💥 If it broke</b>
        <p>{g.ifBroken}</p>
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
          {x.status === "open" ? (x.price === null ? "" : ` · ${pct(x.price)}`) : x.status === "broken" ? " · YES won" : " · NO won"}
        </a>
      ))}
    </nav>
  );
}

function StatusBanner({ m }: { m: MarketView }) {
  const c = curveById(m.curve);
  if (m.status === "open") return null;
  if (m.status === "broken") {
    const how = m.solvedAt && m.solvedAt <= m.deadline
      ? `this market's challenge was solved on ${dateStr(m.solvedAt)}`
      : `a public ${c.name} break was recorded on ${dateStr(m.publicBreakAt)}`;
    return (
      <div className="banner banner--broken">
        <Lockjaw mood="broken" size={70} body={`var(${c.color})`} />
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
        <h1>Does {c.name} break by {dateStr(m.deadline)}?</h1>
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
          <div className="card odds-card slot--odds">
            <div className="odds-card__meter">
              <BreakOMeter p={price ?? 0} />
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
          {/* Slots let narrow screens put the trade panel right under the odds (see .slot in styles.css). */}
          <div className="slot slot--book"><LiquidityCard m={m} price={price} /></div>
          <div className="slot slot--guide"><CurveGuideCard m={m} /></div>
        </div>
        <div className="stack">
          <div className="slot slot--trade">{m.live ? <LiveTradePanel m={m} /> : <DemoTradePanel price={price ?? 0.5} setPrice={setDemoPrice} />}</div>
          <div className="slot slot--lp"><LiquidityPanel m={m} /></div>
          {m.live && <div className="slot slot--shares"><SharesPanel m={m} /></div>}
        </div>
        <div className="slot slot--break"><BreakBox m={m} /></div>
      </div>
    </section>
  );
}
