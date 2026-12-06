import { useEffect, useMemo, useState } from "react";
import { bytesToHex } from "@noble/hashes/utils";
import { toHex, type Address } from "viem";
import { hardnessMarketAbi, publicBreakRegistryAbi } from "../chain/abi";
import { useApp } from "../chain/AppData";
import { isAddress } from "../chain/config";
import type { MarketView } from "../chain/market";
import { useTx } from "../chain/tx";
import { CURVES, challengeHash, curveById, deriveChallenge, dstFor, parseScalar, pointFromWords, samePoint, type ChallengePoint, type CurveId } from "../curves";
import { Lockjaw, type Mood } from "./Lockjaw";
import { TxStatus, WalletGate } from "./LiveTrade";
import { CopyIcon, dateStr, shortHex } from "./bits";

/** Reads the challenge a deployed market stores, when a chain is configured. */
function useOnChainPoint(market: string, curve: CurveId) {
  const { publicClient } = useApp();
  const [point, setPoint] = useState<ChallengePoint | null>(null);
  useEffect(() => {
    setPoint(null);
    if (!publicClient || !isAddress(market)) return;
    let stale = false;
    publicClient
      .readContract({ address: market, abi: hardnessMarketAbi, functionName: "challengePoint" })
      .then((w) => !stale && setPoint(pointFromWords(curve, w)), () => {});
    return () => { stale = true; };
  }, [publicClient, market, curve]);
  return point;
}

function readQuery() {
  const q = new URLSearchParams(location.hash.split("?")[1] ?? "");
  return { key: q.get("m") ?? "", market: q.get("market") ?? "", curve: Number(q.get("curve") ?? 0) as CurveId, seed: q.get("blockhash") ?? "" };
}

const monthYear = (t: number) => new Date(t * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

type Outcome = "match" | "mismatch" | "demo" | "unchecked" | "unsupported" | "invalid";

const VERDICT: Record<Outcome, { mood: Mood; title: string; tone: string }> = {
  match: { mood: "smug", title: "✅ This challenge is fair", tone: "good" },
  mismatch: { mood: "nervous", title: "⚠️ This challenge doesn't match", tone: "bad" },
  demo: { mood: "wow", title: "🧪 Demo market: nothing to compare against", tone: "neutral" },
  unchecked: { mood: "wow", title: "Rebuilt, but not compared yet", tone: "neutral" },
  unsupported: { mood: "wow", title: "🧮 Your browser can't rebuild this curve yet", tone: "neutral" },
  invalid: { mood: "nervous", title: "Those details don't look right", tone: "bad" },
};

function verdictText(o: Outcome, curveName: string, error?: string) {
  switch (o) {
    case "match": return "Your browser rebuilt this challenge from public data and got exactly the point the market contract stores. Nobody chose it, so nobody can know its private key.";
    case "mismatch": return "Your browser rebuilt the challenge from the market's public data and got a different point from the one the contract stores. Don't trade on this market until you understand why.";
    case "demo": return "Demo markets aren't real contracts, so there's no stored challenge to compare with. The steps below show what the check does on a live market.";
    case "unchecked": return "No market contract was found at that address on this network, so there's nothing to compare with. The rebuilt point is below.";
    case "unsupported": return `Rebuilding ${curveName} challenges needs a tool your browser doesn't have yet. Developers can run the check with gnark-crypto (see the technical details).`;
    case "invalid": return error ?? "";
  }
}

export function Verify() {
  const { markets } = useApp();
  const q = useMemo(readQuery, []);
  const sorted = useMemo(() => [...markets].sort((a, b) => a.curve - b.curve || a.deadline - b.deadline), [markets]);
  const [tab, setTab] = useState<"pick" | "manual">(q.market && !q.key ? "manual" : "pick");
  const [key, setKey] = useState(q.key);
  const [manual, setManual] = useState({ market: q.market, curve: q.curve, seed: q.seed });
  const picked: MarketView | undefined = sorted.find((m) => m.key === key) ?? sorted[0];
  const manualStored = useOnChainPoint(tab === "manual" ? manual.market : "", manual.curve);

  const inputs = tab === "pick"
    ? picked && { market: picked.anchor, curve: picked.curve, seed: picked.seed }
    : manual;
  const stored = tab === "pick" ? (picked?.live ? picked.challenge : null) : manualStored;

  const result = useMemo(() => {
    if (!inputs || !inputs.market || !inputs.seed) return null;
    try {
      const hash = "0x" + bytesToHex(challengeHash(inputs.market, inputs.curve, inputs.seed));
      const point = curveById(inputs.curve).browser ? deriveChallenge(inputs.market, inputs.curve, inputs.seed) : null;
      return { hash, point };
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [inputs?.market, inputs?.curve, inputs?.seed]); // eslint-disable-line react-hooks/exhaustive-deps

  let outcome: Outcome | null = null;
  if (result && "error" in result) outcome = "invalid";
  else if (result && inputs) {
    if (!result.point) outcome = "unsupported";
    else if (stored) outcome = samePoint(stored, result.point) ? "match" : "mismatch";
    else outcome = tab === "pick" && picked && !picked.live ? "demo" : "unchecked";
  }
  const curve = inputs ? curveById(inputs.curve) : CURVES[0];

  return (
    <section className="section verify">
      <div className="verify__intro">
        <Lockjaw mood="wow" size={110} body="var(--c-sky)" />
        <div>
          <p className="eyebrow">don't trust, verify</p>
          <h1>Is this challenge fair?</h1>
          <p className="lede">
            A market only works if nobody knows its challenge's private key in advance, not even its creator. Each challenge is built from
            public data with a standard recipe, so you can rebuild it yourself and confirm nobody chose it.
          </p>
        </div>
      </div>

      <div className="card verify__form">
        <div className="seg seg--two" role="tablist" aria-label="How to choose what to check">
          <button role="tab" aria-selected={tab === "pick"} className={`seg__btn is-no ${tab === "pick" ? "is-on" : ""}`} onClick={() => setTab("pick")}>Pick a market</button>
          <button role="tab" aria-selected={tab === "manual"} className={`seg__btn is-no ${tab === "manual" ? "is-on" : ""}`} onClick={() => setTab("manual")}>Enter details by hand</button>
        </div>
        {tab === "pick" ? (
          <label className="field">
            <span>Market</span>
            <select value={picked?.key ?? ""} onChange={(e) => setKey(e.target.value)}>
              {CURVES.filter((c) => sorted.some((m) => m.curve === c.id)).map((c) => (
                <optgroup key={c.id} label={c.name}>
                  {sorted.filter((m) => m.curve === c.id).map((m) => (
                    <option key={m.key} value={m.key}>{c.short} cracks by {monthYear(m.deadline)}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        ) : (
          <>
            <p className="small muted">For checking a market that isn't listed here. You'll find all three details on a block explorer like Etherscan.</p>
            <label className="field">
              <span>Market contract address</span>
              <span className="field__hint">If the market reuses an earlier market's challenge, enter the earlier market's address.</span>
              <input className="mono" placeholder="0x…" value={manual.market} onChange={(e) => setManual({ ...manual, market: e.target.value.trim() })} />
            </label>
            <label className="field">
              <span>Curve</span>
              <select value={manual.curve} onChange={(e) => setManual({ ...manual, curve: Number(e.target.value) as CurveId })}>
                {CURVES.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.nickname.toLowerCase()})</option>)}
              </select>
            </label>
            <label className="field">
              <span>Random seed</span>
              <span className="field__hint">The value of the contract's <code>seed</code> field.</span>
              <input className="mono" placeholder="0x…" value={manual.seed} onChange={(e) => setManual({ ...manual, seed: e.target.value.trim() })} />
            </label>
          </>
        )}
      </div>

      {outcome && (
        <div className={`card verdict-card verdict-card--${VERDICT[outcome].tone}`}>
          <Lockjaw mood={VERDICT[outcome].mood} size={76} body={`var(${curve.color})`} />
          <div>
            <h2>{VERDICT[outcome].title}</h2>
            <p>{verdictText(outcome, curve.name, result && "error" in result ? result.error : undefined)}</p>
          </div>
        </div>
      )}

      {result && "hash" in result && inputs && (
        <>
          <h3 className="steps__title">How your browser checked it</h3>
          <ol className="steps">
            <li className="card step">
              <span className="step__num">1</span>
              <h4>Gather the ingredients</h4>
              <p className="small muted">Three public facts about the market.</p>
              <dl className="step__list">
                <div><dt>Market contract</dt><dd><code>{shortHex(inputs.market)}</code></dd></div>
                <div><dt>Curve</dt><dd>{curve.name}</dd></div>
                <div><dt>Random seed</dt><dd><code>{shortHex(inputs.seed)}</code></dd></div>
              </dl>
              <p className="tiny muted">The seed is the block hash of an Ethereum block from just before the market launched. Nobody controls it.</p>
            </li>
            <li className="card step">
              <span className="step__num">2</span>
              <h4>Mix them together</h4>
              <p className="small muted">A hash function blends the ingredients into one big number. Change any ingredient and the number changes completely.</p>
              <div className="hexrow hexrow--plain"><code className="hexrow__val">{shortHex(result.hash!, 10)}</code><CopyIcon text={result.hash!} what="hash" /></div>
            </li>
            <li className="card step">
              <span className="step__num">3</span>
              <h4>Turn it into a point</h4>
              <p className="small muted">A standard recipe turns that number into a point on the curve. That point is the challenge.</p>
              {result.point ? (
                Object.entries(result.point).map(([k, v]) => (
                  <div className="hexrow" key={k}>
                    <span className="hexrow__label">{({ x: "x", y: "y", xIm: "x₂", yIm: "y₂" } as Record<string, string>)[k]}</span>
                    <code className="hexrow__val">{shortHex(v!, 10)}</code>
                    <CopyIcon text={v!} what="coordinate" />
                  </div>
                ))
              ) : (
                <p className="small">Not available in the browser for {curve.name}.</p>
              )}
            </li>
            <li className="card step">
              <span className="step__num">4</span>
              <h4>Compare with the market</h4>
              <p className="small muted">Does the rebuilt point equal the challenge the market contract stores?</p>
              <p className={`step__answer step__answer--${outcome}`}>
                {outcome === "match" ? "✅ Yes, exactly"
                  : outcome === "mismatch" ? "⚠️ No"
                  : outcome === "demo" ? "No contract (demo)"
                  : outcome === "unsupported" ? "Can't check here"
                  : "No contract found"}
              </p>
            </li>
          </ol>
          <details className="origin">
            <summary>Technical details</summary>
            <p className="small">
              Step 2 is <code>keccak256(abi.encode("challenge", market, curve, seed))</code>. Step 3 is RFC 9380 <code>hash_to_curve</code> on
              that hash followed by 32 zero bytes, with the domain separation tag <code className="wrap">{dstFor(inputs.curve)}</code>. Step 4
              compares the result with the contract's <code>challengePoint()</code>.
              {!curve.browser && <> For BN254, run gnark-crypto: <code>bn254.HashToG1(msg, []byte("{dstFor(3)}"))</code>.</>}
            </p>
          </details>
        </>
      )}
    </section>
  );
}

/* ---------- public break registry ---------- */

function useBreaks() {
  const { publicClient, deployment, markets } = useApp();
  const [breaks, setBreaks] = useState<number[] | null>(null);
  useEffect(() => {
    if (!publicClient || !deployment) return;
    publicClient
      .multicall({
        allowFailure: false,
        contracts: CURVES.map((c) => ({ address: deployment.registry, abi: publicBreakRegistryAbi, functionName: "firstBreakAt", args: [c.id] }) as const),
      })
      .then((r) => setBreaks(r.map(Number)), () => setBreaks(null));
  }, [publicClient, deployment, markets]); // markets changes on every refresh
  return breaks;
}

function SubmitBreak() {
  const { deployment, publicClient } = useApp();
  const { state, run } = useTx();
  const [curve, setCurve] = useState<CurveId>(1);
  const [message, setMessage] = useState("p-256 is broken");
  const [dst, setDst] = useState("ECDLP-PROOF-V01-with-P256_XMD:SHA-256_SSWU_RO_");
  const [scalar, setScalar] = useState("");
  const [check, setCheck] = useState<string | null>(null);
  if (!deployment || !publicClient) return null;
  const args = () => [curve, toHex(new TextEncoder().encode(message)), toHex(new TextEncoder().encode(dst)), parseScalar(scalar)] as const;

  async function verify() {
    try {
      const ok = await publicClient!.readContract({ address: deployment!.registry, abi: publicBreakRegistryAbi, functionName: "verify", args: args() });
      setCheck(ok ? "✅ The contract accepts this proof." : "❌ The contract rejects this proof. Still hard.");
    } catch (e) {
      setCheck((e as Error).message);
    }
  }

  return (
    <div className="card">
      <h3>Publish a public break</h3>
      <p className="small muted">
        Know the discrete log of any hash-to-curve output? Submit it to tell the world and settle every market on that curve.
      </p>
      <label className="field">
        <span>Curve</span>
        <select value={curve} onChange={(e) => setCurve(Number(e.target.value) as CurveId)}>
          {CURVES.map((c) => <option key={c.id} value={c.id}>{c.id} · {c.name}</option>)}
        </select>
      </label>
      <label className="field"><span>Message (exact bytes, as text)</span><input className="mono" value={message} onChange={(e) => setMessage(e.target.value)} /></label>
      <label className="field"><span>Domain separation tag</span><input className="mono" value={dst} onChange={(e) => setDst(e.target.value)} /></label>
      <label className="field"><span>Scalar</span><input className="mono" placeholder="0x…" value={scalar} onChange={(e) => setScalar(e.target.value)} /></label>
      <div className="shares__actions">
        <button className="chip" disabled={!scalar} onClick={verify}>Check (free)</button>
      </div>
      {check && <p className="verdict verdict--wait">{check}</p>}
      {check?.startsWith("✅") && (
        <WalletGate>
          <button className="btn btn--tomato btn--block" disabled={!!state.busy}
            onClick={() => run("Public break recorded.", (write) => write({ label: "Submit break", address: deployment.registry as Address, abi: publicBreakRegistryAbi, functionName: "submit", args: args() }).then(() => {}))}>
            Submit proof
          </button>
        </WalletGate>
      )}
      <TxStatus s={state} />
    </div>
  );
}

export function CurvesPage() {
  const { mode, deployment } = useApp();
  const breaks = useBreaks();
  const broken = breaks?.filter(Boolean).length ?? 0;
  return (
    <section className="section">
      <div className="section__head">
        <div>
          <p className="eyebrow">public challenges</p>
          <h1>Six curves, {broken ? `${broken} broken` : "zero breaks (so far)"}</h1>
          <p className="lede">
            Anyone can prove a curve is broken: turn any message into a challenge point on that curve, then submit its private key.
            The first accepted proof for a curve settles every market on it as YES, if it lands before that market's deadline.
          </p>
          {mode === "live" && deployment && <p className="tiny muted">Contract <code>{deployment.registry}</code></p>}
        </div>
      </div>
      <div className="grid">
        {CURVES.map((c, i) => {
          const at = breaks?.[c.id] ?? 0;
          return (
            <div key={c.id} className="card curve-card" style={{ ["--tilt" as string]: `${(i % 3) - 1}deg` }}>
              <Lockjaw mood={at ? "cracked" : "smug"} size={80} body={`var(${c.color})`} />
              <h3>{c.name}</h3>
              <p className="muted small">{c.nickname} · {c.usedBy}</p>
              {at ? <div className="status status--bad">💥 broken {dateStr(at)}</div> : <div className="status status--holds">🛡️ still holding</div>}
              <p className="tiny muted">curve id {c.id} · <code className="wrap">{c.suite}</code></p>
            </div>
          );
        })}
      </div>
      <div className="callout">
        <b>Example public challenge:</b> message <code>p-256 is broken</code> with DST <code>ECDLP-PROOF-V01-with-P256_XMD:SHA-256_SSWU_RO_</code>.
        Find its scalar and call <code>submit(P256, message, dst, scalar)</code>. A tweet or a paper doesn't count until the proof is on-chain.
      </div>
      {mode === "live" && <div className="section"><SubmitBreak /></div>}
    </section>
  );
}
