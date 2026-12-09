import { useMemo, useState } from "react";
import { bytesToHex } from "@noble/hashes/utils";
import { toHex, type Address } from "viem";
import { hardnessMarketAbi, publicBreakRegistryAbi } from "../chain/abi";
import { useApp } from "../chain/AppData";
import type { MarketView } from "../chain/market";
import { useTx } from "../chain/tx";
import { challengeHash, curveById, deriveChallenge, dstFor, parseScalar, publicChallenge, publicDstFor, samePoint, scalarMatches, type ChallengePoint } from "../lib/curves";
import { dateTimeUtc } from "../lib/format";
import { TxStatus, WalletGate } from "./Trade";
import { Code, Hex } from "./ui";

const coords = (curve: number, p: ChallengePoint): [string, string][] =>
  curve === 5 ? [["x (real)", p.x], ["x (imaginary)", p.xIm!], ["y (real)", p.y], ["y (imaginary)", p.yIm!]] : [["x", p.x], ["y", p.y]];

/** The full challenge specification for a market, with an in-browser re-derivation. */
export function ChallengeSpec({ m }: { m: MarketView }) {
  const c = curveById(m.curve);
  const hash = useMemo(() => {
    try { return "0x" + bytesToHex(challengeHash(m.anchor, m.curve, m.seed)); } catch { return null; }
  }, [m.anchor, m.curve, m.seed]);
  const msg = hash && hash + "0".repeat(64);
  const [check, setCheck] = useState<{ ok: boolean; ms: number; error?: string } | null>(null);
  const [running, setRunning] = useState(false);

  const verify = () => {
    if (!m.challenge) return;
    setRunning(true);
    setCheck(null);
    // Let the button repaint before the (synchronous) hash-to-curve runs.
    setTimeout(() => {
      const t = performance.now();
      try {
        const p = deriveChallenge(m.anchor, m.curve, m.seed);
        setCheck({ ok: samePoint(p, m.challenge!), ms: performance.now() - t });
      } catch (e) {
        setCheck({ ok: false, ms: performance.now() - t, error: (e as Error).message });
      }
      setRunning(false);
    }, 30);
  };

  return (
    <>
      <table className="kv">
        <tbody>
          <tr><th>Assumption</th><td>Computing discrete logs in the prime-order group of {c.name} is infeasible</td></tr>
          <tr><th>Challenge</th><td>Find <i>k</i> such that <i>k</i>·G = P, the point below. P comes from public data, so nobody chose it.</td></tr>
          <tr><th>Curve id</th><td className="mono">{m.curve} <span className="faint">({c.name})</span></td></tr>
          <tr><th>Hash-to-curve suite</th><td className="mono">{c.suite}</td></tr>
          <tr><th>Map</th><td>{c.map}</td></tr>
          <tr><th>DST</th><td><Hex value={dstFor(m.curve)} what="DST" /></td></tr>
          <tr><th>Anchor market</th><td><Hex value={m.anchor} kind="address" what="anchor address" />{m.linked && <div className="xs faint">This market is linked: it uses the anchor's challenge, and proofs go to the anchor.</div>}</td></tr>
          <tr><th>Seed</th><td><Hex value={m.seed} kind={m.live ? "block" : undefined} what="seed" /><div className="xs faint">Hash of the block 256 blocks before the anchor was deployed: blockhash(block.number − 256)</div></td></tr>
          <tr><th>Challenge hash</th><td>{hash ? <Hex value={hash} what="challenge hash" /> : "—"}<div className="xs faint">keccak256(abi.encode("challenge", anchor, curve, seed))</div></td></tr>
          <tr><th>hash_to_curve msg</th><td>{msg ? <Hex value={msg} what="message" /> : "—"}<div className="xs faint">The challenge hash followed by 32 zero bytes, 64 bytes in all</div></td></tr>
          {m.challenge && coords(m.curve, m.challenge).map(([k, v]) => (
            <tr key={k}><th>P.{k}</th><td><Hex value={v} what={`${k} coordinate`} /></td></tr>
          ))}
        </tbody>
      </table>
      <div className="verify">
        <button className="btn btn--ghost" onClick={verify} disabled={!m.challenge || running}>{running ? "Deriving…" : "Verify in your browser"}</button>
        {check && (
          <span className={`verify__result ${check.ok ? "verify__result--ok" : "verify__result--bad"}`} role="status">
            {check.ok
              ? `✓ Match. Your browser derived P in ${check.ms.toFixed(0)} ms and it equals ${m.live ? "challengePoint() onchain" : "the sample point"}.`
              : `✗ ${check.error ?? "Mismatch. The point your browser derived differs from the stored challenge. Don't trade this market until this is explained."}`}
          </span>
        )}
      </div>
      <p className="xs faint" style={{ marginTop: 10 }}>
        Your browser recomputes the challenge hash and the RFC 9380 hash_to_curve point from the seed, the anchor address and the curve id, then
        compares the result with {m.live ? "the point the contract stores" : "the point shown above"}. Any standard RFC 9380 library gives the same point.
        {m.curve === 3 ? " For BN254, use gnark-crypto's HashToG1; this page implements the same SvdW map." : ""}
      </p>
    </>
  );
}

/** Every contract this market touches, with explorer links. */
export function ContractsTable({ m }: { m: MarketView }) {
  const rows: [string, string, "address" | undefined][] = [
    ["Market (hook)", m.address, "address"],
    ...(m.linked ? [["Anchor market", m.anchor, "address"] as [string, string, "address"]] : []),
    ...(m.contracts
      ? ([
          ["YES token", m.contracts.yes, "address"],
          ["NO token", m.contracts.no, "address"],
          ["USDC", m.contracts.usdc, "address"],
          ["Uniswap v4 PoolManager", m.contracts.manager, "address"],
          ["PublicBreakRegistry", m.contracts.registry, "address"],
        ] as [string, string, "address"][])
      : []),
    ...(m.pool ? [["Pool id", m.pool.id, undefined] as [string, string, undefined]] : []),
  ];
  return (
    <table className="kv">
      <tbody>
        {rows.map(([k, v, kind]) => (
          <tr key={k}><th>{k}</th><td><Hex value={v} kind={m.live || k === "USDC" || k.startsWith("Uniswap") || k === "PublicBreakRegistry" || k.startsWith("Market") ? kind : undefined} what={k} /></td></tr>
        ))}
      </tbody>
    </table>
  );
}

type Target = "market" | "public";

/** Submit a proof: the scalar for this market's challenge, or message + DST + scalar for a public break. */
export function SubmitProof({ m }: { m: MarketView }) {
  const c = curveById(m.curve);
  const { mode } = useApp();
  const { state, run } = useTx();
  const [target, setTarget] = useState<Target>("market");
  const [message, setMessage] = useState(`${c.short.toLowerCase()} is broken`);
  const [dst, setDst] = useState(publicDstFor(m.curve));
  const [input, setInput] = useState("");
  const [result, setResult] = useState<{ ok: boolean; scalar?: bigint; target: Target; error?: string } | null>(null);

  const pub = useMemo(() => {
    try { return { point: publicChallenge(m.curve, message, dst) }; } catch (e) { return { error: (e as Error).message }; }
  }, [m.curve, message, dst]);
  const point = target === "market" ? m.challenge : pub.point ?? null;
  const solved = target === "market" ? m.solvedAt > 0 : m.publicBreakAt > 0;

  const check = () => {
    if (!point) return;
    try {
      const k = parseScalar(input);
      setResult({ ok: scalarMatches(m.curve, k, point), scalar: k, target });
    } catch (e) {
      setResult({ ok: false, target, error: (e as Error).message });
    }
  };

  const submit = (scalar: bigint, t: Target) =>
    t === "market"
      ? run("Proof accepted. Every market that shares this challenge has resolved YES.", (write) =>
          write({ label: "Submit proof", address: m.anchor as Address, abi: hardnessMarketAbi, functionName: "submitProof", args: [scalar] }).then(() => {}),
        )
      : run(`Public break recorded. Every ${c.name} market whose deadline hadn't passed has resolved YES.`, (write) =>
          write({
            label: "Submit public break",
            address: m.contracts!.registry,
            abi: publicBreakRegistryAbi,
            functionName: "submit",
            args: [m.curve, toHex(new TextEncoder().encode(message)), toHex(new TextEncoder().encode(dst)), scalar],
          }).then(() => {}),
        );

  const hit = result?.ok && result.target === target ? result : null;
  const callSnippet = target === "market"
    ? `// On the anchor market. One accepted call settles every market linked to it.\nIHardnessMarket(${m.anchor}).submitProof(k);`
    : `// Any message, any non-empty DST. The registry derives the point itself.\nPublicBreakRegistry(${m.contracts?.registry ?? "registry"}).submit(\n    ${m.curve},                       // ${c.name}\n    bytes(${JSON.stringify(message)}),\n    bytes(${JSON.stringify(dst)}),\n    k\n);`;

  return (
    <div>
      <div className="seg" role="tablist" aria-label="Proof type" style={{ maxWidth: 420 }}>
        <button role="tab" aria-selected={target === "market"} onClick={() => { setTarget("market"); setResult(null); }}>Market challenge</button>
        <button role="tab" aria-selected={target === "public"} onClick={() => { setTarget("public"); setResult(null); }}>Public break</button>
      </div>
      {target === "market" ? (
        <p className="small muted">Enter the number <i>k</i> with <i>k</i>·G = P for the challenge above. The proof goes to the anchor market and settles every market that shares its challenge.</p>
      ) : (
        <>
          <p className="small muted">
            Pick any message and any non-empty DST, and hash them to a {c.name} point with the curve's standard RFC 9380 suite. Proving the discrete
            log of that point records a public break, which resolves YES every {c.name} market whose deadline hasn't passed. Only the first public
            break on each curve is recorded.
          </p>
          <div className="grid grid--2" style={{ gap: 12 }}>
            <label className="field"><span>Message (UTF-8)</span><input className="input mono" value={message} onChange={(e) => { setMessage(e.target.value); setResult(null); }} /></label>
            <label className="field"><span>DST</span><input className="input mono" value={dst} onChange={(e) => { setDst(e.target.value); setResult(null); }} /></label>
          </div>
          {pub.error && <div className="notice notice--bad" style={{ marginBottom: 12 }}>{pub.error}</div>}
          {pub.point && (
            <table className="kv" style={{ marginBottom: 14 }}>
              <tbody>{coords(m.curve, pub.point).map(([k, v]) => <tr key={k}><th>Point.{k}</th><td><Hex value={v} /></td></tr>)}</tbody>
            </table>
          )}
        </>
      )}
      {solved ? (
        <div className="notice notice--bad">
          {target === "market" ? `This challenge was solved on ${dateTimeUtc(m.solvedAt)}.` : `A public break on ${c.name} was recorded on ${dateTimeUtc(m.publicBreakAt)}.`}
        </div>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); check(); }}>
          <label className="field" htmlFor="scalar">
            <span>Scalar k (decimal, or hex starting with 0x)</span>
          </label>
          <div className="input-row" style={{ marginBottom: 10 }}>
            <input id="scalar" className="input mono" placeholder="0x…" value={input} onChange={(e) => { setInput(e.target.value); setResult(null); }} autoComplete="off" spellCheck={false} />
            <button className="btn btn--ghost" type="submit" disabled={!point}>Check locally</button>
          </div>
          <p className="xs faint">The check runs only in your browser. Nothing leaves this page unless the scalar matches and you sign a transaction.</p>
        </form>
      )}
      {result && !result.ok && <div className="notice" style={{ marginTop: 10 }} role="status">{result.error ?? "No match: k·G does not equal P."}</div>}
      {hit && !solved && (
        <div className="notice notice--accent" style={{ marginTop: 10, display: "grid", gap: 10 }}>
          <div><b>The scalar matches.</b> Submitting it reveals k to everyone as soon as the transaction is broadcast, before it is mined. Others can
            copy it or trade ahead of you. If you want a YES position, buy it first and wait for that trade to confirm.</div>
          {mode === "live" && m.contracts ? (
            <WalletGate>
              <button className="btn btn--accent" disabled={!!state.busy} onClick={() => submit(hit.scalar!, hit.target)}>
                {target === "market" ? "Submit proof to the anchor" : "Submit public break"}
              </button>
            </WalletGate>
          ) : (
            <span className="xs">Sample data: there is nothing to submit.</span>
          )}
        </div>
      )}
      <TxStatus s={state} />
      <div style={{ marginTop: 18 }}>
        <Code lang="solidity" code={callSnippet} />
      </div>
    </div>
  );
}
