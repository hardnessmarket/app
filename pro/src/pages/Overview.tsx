import { useApp } from "../chain/AppData";
import { MarketsTable, totals } from "../components/MarketsTable";
import { ChainError } from "../components/States";
import { Figure, Skeleton } from "../components/ui";
import { usd } from "../lib/format";

const USES = [
  {
    n: "01",
    title: "Bounties",
    href: "#/integrations/bounties",
    body: "Post YES liquidity on an assumption you depend on. Whoever breaks it can buy that YES before revealing the proof, so your liquidity sets the reward.",
  },
  {
    n: "02",
    title: "Hedging",
    href: "#/integrations/hedging",
    body: "Buy YES on the assumption your treasury, bridge or custody depends on. Each share pays 1 USDC in the block the break is proven.",
  },
  {
    n: "03",
    title: "Kill switches",
    href: "#/integrations/kill-switches",
    body: "Other contracts can read the outcome directly. A rollup can halt withdrawals when its verifier's curve is broken. A wallet can switch to post-quantum keys when secp256k1 is.",
  },
  {
    n: "04",
    title: "Migration timing",
    href: "#/integrations/migration",
    body: "Prices at different deadlines show when the market expects an assumption to fail. Use them to schedule a migration ahead of that.",
  },
];

export function Overview() {
  const { mode, markets } = useApp();
  const t = totals(markets);
  const loading = mode === "loading";
  return (
    <div className="wrap">
      <section className="hero">
        <div>
          <p className="eyebrow">Onchain pricing for cryptographic assumptions</p>
          <h1>Every protocol's security rests on assumptions nobody prices. <em>Hardnessmarket prices them.</em></h1>
          <p className="lede">
            Each market asks one question: will this assumption be broken before the deadline? Markets settle by verifying proofs, not by trusting
            an oracle. YES wins in the block a valid proof lands. NO wins if the deadline passes without one.
          </p>
          <div className="hero__ctas">
            <a className="btn btn--accent" href="#/markets">View markets</a>
            <a className="btn btn--ghost" href="#/spec">Read the specification</a>
          </div>
        </div>
        <aside className="hero__aside" aria-label="Live markets">
          <div className="section__head" style={{ marginBottom: 6 }}>
            <span className="label">{mode === "sample" ? "Markets · sample data" : "Live markets · Sepolia"}</span>
            <a className="xs" href="#/markets">All markets →</a>
          </div>
          {mode === "error" ? <ChainError compact /> : <MarketsTable markets={markets} compact loading={loading} />}
        </aside>
      </section>

      <div className="figures" style={{ marginBottom: 16 }}>
        <Figure label="Open markets" value={loading ? <Skeleton /> : mode === "error" ? "—" : t.open} />
        <Figure label="Assumptions priced" value={loading ? <Skeleton /> : mode === "error" ? "—" : t.curves} note="All elliptic-curve discrete log" />
        <Figure label="Liquidity" value={t.liquidity === null ? (loading || mode === "live" ? <Skeleton /> : "—") : usd(t.liquidity)} note="USDC, with YES at the current price" />
        <Figure label="Volume" value={t.volume === null ? (loading || mode === "live" ? <Skeleton /> : "—") : usd(t.volume)} note="USDC traded, all time" />
        <Figure label="Network" value="Sepolia" note="Testnet only · unaudited" />
      </div>

      <section className="section">
        <div className="section__head">
          <div>
            <p className="eyebrow">Settlement</p>
            <h2>The proof is the oracle.</h2>
            <p className="muted">The contract checks the math, not someone's report. Anyone can check every step.</p>
          </div>
        </div>
        <div className="cells cells--4">
          <div className="cell">
            <span className="cell__num">01</span>
            <h3>Challenge from public entropy</h3>
            <p>When a market is deployed, it hashes a recent Ethereum block hash with its own address and curve id, then maps the result to a point on the curve (RFC 9380 hash_to_curve). Nobody chose the point, so nobody knows its discrete log.</p>
          </div>
          <div className="cell">
            <span className="cell__num">02</span>
            <h3>Proof verified onchain</h3>
            <p>A break is a number <i>k</i> with <i>k</i>·G equal to the challenge point. The discrete log of any other hash-to-curve point on the same curve also counts, as a public break. The contract checks the proof itself.</p>
          </div>
          <div className="cell">
            <span className="cell__num">03</span>
            <h3>YES settles in the proof's block</h3>
            <p>The first valid proof at or before the deadline resolves the market YES. Trading stops and redemption opens in that same block. Nobody has to trigger settlement.</p>
          </div>
          <div className="cell">
            <span className="cell__num">04</span>
            <h3>NO wins at the deadline</h3>
            <p>If the deadline passes with no valid proof, NO wins and the result is final. A later proof can't reverse it, but it still settles markets with later deadlines.</p>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="section__head">
          <div>
            <p className="eyebrow">Uses</p>
            <h2>One primitive, four jobs.</h2>
            <p className="muted">A market on an assumption works as a bounty, a hedge, an onchain alarm and a forecast, all at once.</p>
          </div>
          <a className="btn btn--ghost" href="#/integrations">Integration guide</a>
        </div>
        <div className="cells cells--4">
          {USES.map((u) => (
            <div className="cell" key={u.n}>
              <span className="cell__num">{u.n}</span>
              <h3>{u.title}</h3>
              <p>{u.body}</p>
              <p><a className="xs" href={u.href}>Details →</a></p>
            </div>
          ))}
        </div>
      </section>

      <section className="section">
        <div className="quote-row">
          <div>
            <p className="eyebrow">Why a market</p>
            <p className="quote">Ladders record what's been broken. Hardnessmarket prices what will be, and pays out trustlessly when it happens.</p>
          </div>
          <div>
            <p className="muted">
              Challenge ladders, such as the ECDLP ladder in arXiv 2508.14011, track which problem sizes have already been broken. A market adds
              a forward-looking price, money at stake behind it, and a payout the moment a proof appears.
            </p>
            <p className="muted">
              Today's markets cover one assumption, elliptic-curve discrete log, on six groups. Markets on proof-system soundness, hash
              collisions, RSA-2048, lattices and post-quantum signatures are <a href="#/research">proposed</a>, not live.
            </p>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="notice notice--warn">
          <b>Status.</b> Hardnessmarket runs only on the Sepolia testnet, and its contracts have not been independently audited. Testnet
          prices say nothing about real-world break risk. The market types on the Research page are proposals.
        </div>
      </section>
    </div>
  );
}
