import { useApp, useMarket } from "../chain/AppData";
import type { MarketView } from "../chain/market";
import { ChallengeSpec, ContractsTable, SubmitProof } from "../components/Challenge";
import { DepthTable, LiquidityPanel, poolValue } from "../components/Liquidity";
import { PriceChart } from "../components/PriceChart";
import { ChainError } from "../components/States";
import { RedeemPanel, TradePanel } from "../components/Trade";
import { Figure, Hex, Skeleton, StatusTag, useNow } from "../components/ui";
import { curveById } from "../lib/curves";
import { dateTimeUtc, dateUtc, pct, timeLeft, usd } from "../lib/format";

function Block({ id, title, aside, children }: { id?: string; title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={id ? `${id}-h` : undefined}>
      <div className="block__head">
        <h2 id={id ? `${id}-h` : undefined}>{title}</h2>
        {aside && <span className="xs faint">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

function Resolution({ m }: { m: MarketView }) {
  const c = curveById(m.curve);
  if (m.status === "broken") {
    const byChallenge = m.solvedAt > 0 && m.solvedAt <= m.deadline;
    return (
      <div className="notice notice--bad">
        <b>Resolved YES.</b> {byChallenge ? `The challenge was solved on ${dateTimeUtc(m.solvedAt)}.` : `A public break on ${c.name} was recorded on ${dateTimeUtc(m.publicBreakAt)}.`} Each YES share redeems for 1 USDC.
      </div>
    );
  }
  if (m.status === "held") return <div className="notice"><b>Resolved NO.</b> The deadline passed without a valid proof. Each NO share redeems for 1 USDC.</div>;
  return null;
}

function Siblings({ m }: { m: MarketView }) {
  const { markets } = useApp();
  const sib = markets.filter((x) => x.curve === m.curve).sort((a, b) => a.deadline - b.deadline);
  if (sib.length < 2) return null;
  return (
    <nav className="siblings" aria-label="Other deadlines on this assumption">
      {sib.map((x) => (
        <a key={x.key} href={`#/market/${x.key}`} className="chip" aria-current={x.key === m.key ? "page" : undefined}>
          {dateUtc(x.deadline)}{x.price !== null && x.status === "open" ? ` · ${pct(x.price)}` : ""}
        </a>
      ))}
    </nav>
  );
}

export function MarketDetail({ id }: { id: string }) {
  const { mode } = useApp();
  const m = useMarket(id);
  const now = useNow();
  if (mode === "loading") {
    return <div className="wrap page"><p className="muted"><Skeleton w="12em" /></p><h1><Skeleton w="14em" /></h1></div>;
  }
  if (mode === "error" && !m) return <div className="wrap page"><ChainError /></div>;
  if (!m) {
    return (
      <div className="wrap page">
        <p className="eyebrow">Not found</p>
        <h1>No market at {id}</h1>
        <p className="lede">This deployment has no market at that address.</p>
        <p><a className="btn btn--ghost" href="#/markets">All markets</a></p>
      </div>
    );
  }
  const c = curveById(m.curve);
  const pool = poolValue(m);
  const open = m.status === "open" && m.deadline > now;
  const historyPending = m.live && m.historyProgress === undefined;

  return (
    <div className="wrap page" style={{ paddingTop: 32 }}>
      <nav className="crumbs" aria-label="Breadcrumb">
        <a href="#/markets">Markets</a><span>/</span><span>{c.name}</span><span>/</span><span>{dateUtc(m.deadline)}</span>
      </nav>
      <div className="market-head">
        <div>
          <p className="eyebrow">{c.name} · Discrete log · {c.family === "pairing" ? "Pairing-friendly curve" : "Ordinary curve"}</p>
          <h1>Will the {c.name} discrete log be broken by {dateUtc(m.deadline)}?</h1>
          <div className="market-head__meta">
            <StatusTag m={m} />
            <span>Deadline {dateTimeUtc(m.deadline)}{open ? ` · ${timeLeft(m.deadline, now)} left` : ""}</span>
            <Hex value={m.address} short kind={m.live ? "address" : undefined} what="market address" />
          </div>
          <Siblings m={m} />
        </div>
        <div className="market-head__price">
          <span className="label">Implied probability</span>
          <b>{m.price === null ? "—" : pct(m.price)}</b>
          <span className="xs faint">YES {m.price === null ? "—" : `${(m.price * 100).toFixed(2)}¢`} · NO {m.price === null ? "—" : `${((1 - m.price) * 100).toFixed(2)}¢`}</span>
        </div>
      </div>

      <div className="figures">
        <Figure label="Liquidity" value={pool ? usd(pool.value) : historyPending ? <Skeleton /> : "—"} note={pool ? `${Math.round(pool.usdc).toLocaleString("en-US")} USDC + ${Math.round(pool.yes).toLocaleString("en-US")} YES` : "Pool reserves"} />
        <Figure label="Volume" value={m.volume !== undefined ? usd(m.volume) : historyPending ? <Skeleton /> : "—"} note={m.trades !== undefined ? `${m.trades.toLocaleString("en-US")} trades` : "All time"} />
        <Figure label="Time to deadline" value={open ? timeLeft(m.deadline, now) : "—"} note={dateUtc(m.deadline)} />
        <Figure label="Curve security" value={<>{c.security}<small>bits</small></>} note="Commonly cited estimate, not a guarantee" />
      </div>

      {m.status !== "open" && <div style={{ marginTop: 20 }}><Resolution m={m} /></div>}

      <div className="market-layout">
        <div className="market-main">
          <Block title="Price history" aside="YES price, USDC">
            {m.history && m.history.length > 0 && m.price !== null ? (
              <PriceChart history={m.history} price={m.price} progress={m.historyProgress} />
            ) : (
              <div className="chart__empty">{historyPending ? "Reading trade history from the chain…" : "No price history yet."}</div>
            )}
          </Block>

          <Block title="Order book depth" aside="Computed from the pool's liquidity">
            <DepthTable m={m} />
          </Block>

          <Block id="rules" title="Resolution rules">
            <ol className="steps">
              <li><div><b>YES</b> if, by {dateTimeUtc(m.deadline)}, the {m.linked ? "anchor market" : "market"} accepts a proof for the challenge below: a number <i>k</i> with <i>k</i>·G equal to the challenge point (<code>submitProof</code>).</div></li>
              <li><div><b>YES</b> if, by the same deadline, anyone records a public break on {c.name}: the discrete log of any {c.name} hash_to_curve point, for any message and any non-empty DST (<code>firstBreakAt({m.curve})</code>).</div></li>
              <li><div><b>NO</b> if the deadline passes with neither. Only the block timestamp of an accepted proof counts, not when the break was discovered.</div></li>
              <li><div><code>resolved()</code> says whether the market has settled and <code>yesWins()</code> gives the result. Winning shares redeem for 1 USDC each. At any time, 1 YES and 1 NO can be merged back into 1 USDC.</div></li>
            </ol>
          </Block>

          <Block id="challenge" title="Challenge specification" aside="RFC 9380 hash_to_curve">
            <ChallengeSpec m={m} />
          </Block>

          <Block id="proof" title="Submit a proof">
            <SubmitProof m={m} />
          </Block>

          <Block id="contracts" title="Contracts" aside={m.live ? "Sepolia · Etherscan links" : "Sample data: token and pool ids are made up"}>
            <ContractsTable m={m} />
          </Block>
        </div>

        <aside className="market-side" aria-label="Trade and liquidity">
          {mode === "sample" && <div className="notice notice--warn xs">Sample data. Prices, depth and history on this page are made up, and transactions are disabled.</div>}
          <RedeemPanel m={m} />
          {m.status === "open" && <TradePanel m={m} />}
          <LiquidityPanel m={m} />
          <p className="xs faint">The contracts are unaudited and run on the Sepolia testnet. Every transaction is simulated before your wallet asks you to sign it.</p>
        </aside>
      </div>
    </div>
  );
}
