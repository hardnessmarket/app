import { useEffect, useState } from "react";
import { publicBreakRegistryAbi } from "../chain/abi";
import { useApp } from "../chain/AppData";
import { CURVES } from "../curves";
import { Lockjaw } from "./Lockjaw";
import { dateStr } from "./bits";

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
              <Lockjaw mood={at ? "broken" : "smug"} size={80} body={`var(${c.color})`} />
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
        Found a private key for one? Prove it in the <b>Think you can break it?</b> box on any market for that curve, or call{" "}
        <code>submit(curve, message, dst, scalar)</code> on the contract. A tweet or a paper doesn't count until the proof is on-chain.
      </div>
    </section>
  );
}
