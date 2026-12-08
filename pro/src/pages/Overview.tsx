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
    body: "Fund YES-side liquidity on an assumption you rely on. A breaker buys YES before revealing the proof, so the liquidity you post is what a break can earn.",
  },
  {
    n: "02",
    title: "Hedging",
    href: "#/integrations/hedging",
    body: "Hold YES against the assumption your treasury, bridge or custody stack depends on. It pays 1 USDC per share in the block the break is proven.",
  },
  {
    n: "03",
    title: "Kill switches",
    href: "#/integrations/kill-switches",
    body: "Contracts read the outcome directly. A rollup halts withdrawals when its verifier's curve falls; a wallet rotates to post-quantum keys when secp256k1 does.",
  },
  {
    n: "04",
    title: "Migration timing",
    href: "#/integrations/migration",
    body: "Prices across deadlines form a term structure of break risk. Read it to schedule migrations before the market expects the assumption to fail.",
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
            Each market asks whether an assumption will be broken before a deadline. It settles onchain by verifying a proof of the break: no oracle,
            no committee, no vote. YES settles in the block the proof lands. NO wins when the deadline passes.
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
        <Figure label="Assumptions priced" value={loading ? <Skeleton /> : mode === "error" ? "—" : t.curves} note="Elliptic-curve discrete log" />
        <Figure label="Liquidity" value={t.liquidity === null ? (loading || mode === "live" ? <Skeleton /> : "—") : usd(t.liquidity)} note="USDC, YES at spot" />
        <Figure label="Volume" value={t.volume === null ? (loading || mode === "live" ? <Skeleton /> : "—") : usd(t.volume)} note="All time, USDC" />
        <Figure label="Network" value="Sepolia" note="Testnet only · unaudited" />
      </div>

      <section className="section">
        <div className="section__head">
          <div>
            <p className="eyebrow">Settlement</p>
            <h2>The proof is the oracle.</h2>
            <p className="muted">Resolution is a computation the contract performs, not a report it trusts. Anyone can check every step.</p>
          </div>
        </div>
        <div className="cells cells--4">
          <div className="cell">
            <span className="cell__num">01</span>
            <h3>Challenge from public entropy</h3>
            <p>At deployment the market hashes an Ethereum block hash, its own address and the curve id, then maps the result to a curve point with RFC 9380 hash_to_curve. Nobody knows its discrete log.</p>
          </div>
          <div className="cell">
            <span className="cell__num">02</span>
            <h3>Proof verified onchain</h3>
            <p>A break is a scalar <i>k</i> with <i>k</i>·G equal to the challenge point, or to any hash-to-curve point registered as a public break. The contract checks it itself.</p>
          </div>
          <div className="cell">
            <span className="cell__num">03</span>
            <h3>YES settles in the proof's block</h3>
            <p>The first accepted proof at or before the deadline resolves YES. Trading closes and redemption opens in that block, with no settlement call.</p>
          </div>
          <div className="cell">
            <span className="cell__num">04</span>
            <h3>NO wins at the deadline</h3>
            <p>Once the block timestamp passes the deadline with no accepted proof, NO is final. A later proof cannot change it, though it settles markets with later deadlines.</p>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="section__head">
          <div>
            <p className="eyebrow">Uses</p>
            <h2>One primitive, four jobs.</h2>
            <p className="muted">A market on an assumption is at once a bounty, an insurance contract, a machine-readable alarm and a forecast.</p>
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
              Challenge ladders such as the ECDLP ladder of arXiv 2508.14011 measure progress after the fact: which instance sizes have fallen.
              A market adds a forward-looking price, capital at risk behind it, and a settlement rule that pays the moment a proof appears.
            </p>
            <p className="muted">
              Today's markets cover elliptic-curve discrete log on six groups. Proof-system soundness, hash collisions, RSA-2048, lattices and
              post-quantum signatures are <a href="#/research">proposed</a>, not live.
            </p>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="notice notice--warn">
          <b>Status.</b> Hardnessmarket runs on the Sepolia testnet only. The contracts have not been independently audited. Prices on a testnet
          carry no information about real-world break risk. Market types described under Research are proposals.
        </div>
      </section>
    </div>
  );
}
