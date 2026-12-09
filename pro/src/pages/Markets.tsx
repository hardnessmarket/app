import { useState } from "react";
import { useApp } from "../chain/AppData";
import { MarketsTable } from "../components/MarketsTable";
import { ChainError } from "../components/States";
import { CURVES, FAMILY_LABEL, type Family } from "../lib/curves";

type Filter = "all" | Family;
type StatusFilter = "all" | "open" | "resolved";

const PROPOSED = [
  ["Proof-system soundness", "A fixed verifier accepts a known-false statement"],
  ["Hash collisions", "Two inputs with the same SHA-256, Keccak-256 or Poseidon hash"],
  ["Integer factoring", "The factors of an RSA-2048 modulus"],
  ["Lattices", "Published SVP and LWE instances"],
  ["Post-quantum signatures", "A forged signature under a fixed key"],
  ["Umbrella and component markets", "One umbrella per verifier stack"],
];

export function Markets() {
  const { mode, markets } = useApp();
  const [family, setFamily] = useState<Filter>("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const now = Date.now() / 1000;
  const shown = markets.filter((m) => {
    if (family !== "all" && CURVES[m.curve].family !== family) return false;
    const open = m.status === "open" && m.deadline > now;
    if (status === "open" && !open) return false;
    if (status === "resolved" && open) return false;
    return true;
  });
  const count = (f: Filter) => markets.filter((m) => f === "all" || CURVES[m.curve].family === f).length;

  return (
    <div className="wrap page">
      <div className="page-head">
        <p className="eyebrow">Markets</p>
        <h1>Assumptions under price</h1>
        <p className="lede">
          Each row is one market: one assumption and one deadline. P(break) is the price of a YES share in USDC. It is the market's implied
          probability that a proof of the break lands onchain by the deadline.
        </p>
      </div>

      <div className="section__head" style={{ alignItems: "center" }}>
        <div className="chips" role="group" aria-label="Filter by family">
          {(["all", "ordinary", "pairing"] as Filter[]).map((f) => (
            <button key={f} className="chip" aria-pressed={family === f} onClick={() => setFamily(f)}>
              {f === "all" ? "All curves" : FAMILY_LABEL[f]} <span className="faint">{count(f)}</span>
            </button>
          ))}
        </div>
        <div className="chips" role="group" aria-label="Filter by status">
          {(["all", "open", "resolved"] as StatusFilter[]).map((s) => (
            <button key={s} className="chip" aria-pressed={status === s} onClick={() => setStatus(s)}>
              {s === "all" ? "Any status" : s === "open" ? "Open" : "Closed or resolved"}
            </button>
          ))}
        </div>
      </div>

      {mode === "error" ? <ChainError /> : <MarketsTable markets={shown} loading={mode === "loading"} />}

      <p className="xs faint" style={{ marginTop: 14 }}>
        Liquidity is the pool's USDC plus its YES valued at the current price. Volume is the USDC traded since deployment. Both come from the
        chain's event logs, so they appear shortly after prices, which are read directly from each pool.
      </p>

      <section className="section" style={{ marginTop: 40 }}>
        <div className="section__head">
          <div>
            <p className="eyebrow">Roadmap</p>
            <h2>Proposed market types</h2>
            <p className="muted">These are research proposals. None is deployed, and none can be traded.</p>
          </div>
          <a className="btn btn--ghost" href="#/research">Read the research</a>
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Assumption family</th><th>What counts as a break</th><th>Status</th></tr></thead>
            <tbody>
              {PROPOSED.map(([a, b]) => (
                <tr key={a}><td className="cell-title">{a}</td><td className="muted">{b}</td><td><span className="tag">Proposed</span></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
