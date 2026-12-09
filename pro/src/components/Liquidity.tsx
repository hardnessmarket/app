import { useState } from "react";
import { formatUnits } from "viem";
import { erc20Abi, hardnessMarketAbi } from "../chain/abi";
import { useReadyWallet } from "../chain/AppData";
import type { MarketView } from "../chain/market";
import { amountsForLiquidity, reserves, sqrtForYes, ticksForYes, usdcToMove, yesAtTick, yesBetween, type Position } from "../chain/pool";
import { useTx } from "../chain/tx";
import { useRestricted } from "../lib/geo";
import { pct, usdc } from "../lib/format";
import { TxStatus, WalletGate, useBalances } from "./Trade";
import { useNow } from "./ui";

/** Total value in the pool in USDC, valuing YES at the current price. */
export function poolValue(m: MarketView) {
  if (!m.pool || m.price === null || !m.pool.positions.length) return null;
  const r = reserves(m.pool.positions, m.pool.usdcIs0, m.price);
  return { ...r, value: r.usdc + r.yes * m.price };
}

const LEVELS = 6;
const cents = (p: number) => `${(p * 100).toFixed(1)}¢`;
const shares = (n: number) => Math.round(n).toLocaleString("en-US");
interface Level { price: number; yes: number; usdc: number; total: number }

/**
 * The pool's liquidity as a depth table. A concentrated-liquidity pool has no individual orders: each row is
 * the YES it would sell (asks) or buy (bids) as the price moves through one cent, priced at that cent's far
 * edge, the worst price a trade reaching that row pays.
 */
export function DepthTable({ m }: { m: MarketView }) {
  const now = useNow();
  if (!m.pool) return null;
  const { positions, usdcIs0 } = m.pool;
  const price = m.price;
  const loading = m.historyProgress !== undefined && m.historyProgress < 1;
  if (price === null || !positions.length) {
    return (
      <p className="small muted">
        {loading ? "Reading liquidity positions from the chain…" : m.status !== "open" || m.deadline <= now ? "This market has closed, so its pool no longer trades." : "The pool has no liquidity, so trades can't go through right now."}
      </p>
    );
  }
  const step = 0.01;
  const side = (dir: 1 | -1): Level[] => {
    const out: Level[] = [];
    let from = price, total = 0;
    let to = dir > 0 ? Math.floor(price / step + 1e-9) * step + step : Math.ceil(price / step - 1e-9) * step - step;
    while (out.length < LEVELS && to > 0.0099 && to < 0.9901) {
      const yes = yesBetween(positions, usdcIs0, from, to), usdcAmt = usdcToMove(positions, usdcIs0, from, to);
      total += usdcAmt;
      if (yes > 0.005) out.push({ price: to, yes, usdc: usdcAmt, total });
      from = to;
      to += dir * step;
    }
    return out;
  };
  const asks = side(1), bids = side(-1);
  const max = Math.max(...asks.map((l) => l.usdc), ...bids.map((l) => l.usdc), 1);
  const row = (l: Level, kind: "ask" | "bid") => (
    <tr key={`${kind}${l.price}`} className={`lvl ${kind}`} style={{ ["--depth" as string]: `${(l.usdc / max) * 100}%` }}>
      <td>{cents(l.price)}</td>
      <td>{shares(l.yes)}</td>
      <td>{usdc(l.total)}</td>
    </tr>
  );
  return (
    <div className="table-wrap">
      <table className="book">
        <thead><tr><th>YES price</th><th>YES shares</th><th>Total USDC</th></tr></thead>
        <tbody>
          {asks.length ? [...asks].reverse().map((l) => row(l, "ask")) : <tr><td colSpan={3} className="faint">No YES for sale above {cents(price)}</td></tr>}
          <tr className="mid"><td colSpan={3}><b className="mono">{cents(price)}</b> spot · implied probability {pct(price, 2)}</td></tr>
          {bids.length ? bids.map((l) => row(l, "bid")) : <tr><td colSpan={3} className="faint">No bids below {cents(price)}</td></tr>}
        </tbody>
      </table>
      {loading && <p className="xs faint" style={{ marginTop: 8 }}>Still reading liquidity history ({Math.floor((m.historyProgress ?? 0) * 100)}%). The depth shown may be incomplete.</p>}
    </div>
  );
}

const SLIPPAGE = 0.01;
const toRaw = (x: number) => BigInt(Math.ceil(x * 1e6));
const num = (v: bigint) => Number(formatUnits(v, 6));
const f2 = (x: number) => x.toLocaleString("en-US", { maximumFractionDigits: 2 });

/** Add and withdraw liquidity. Open to anyone while trading is open; withdrawal is always possible. */
export function LiquidityPanel({ m }: { m: MarketView }) {
  if (!m.pool || !m.contracts) return null;
  return <LiquidityPanelInner m={m} />;
}

function LiquidityPanelInner({ m }: { m: MarketView }) {
  const wallet = useReadyWallet();
  const { b } = useBalances(m);
  const { state, run } = useTx();
  const [tab, setTab] = useState<"add" | "positions">("add");
  const [lo, setLo] = useState("1");
  const [hi, setHi] = useState("50");
  const [budget, setBudget] = useState("1000");
  const now = useNow(5000);
  const pool = m.pool!;
  const c = m.contracts!;
  const market = m.address as `0x${string}`;
  const price = m.price;
  const open = m.status === "open" && m.deadline > now;
  const restricted = useRestricted();
  const mine = wallet ? pool.positions.filter((p) => p.owner.toLowerCase() === wallet.address.toLowerCase()) : [];

  const holdings = (p: Position) => {
    if (price === null) return null;
    const a = amountsForLiquidity(p.liquidity, p.lower, p.upper, sqrtForYes(price, pool.usdcIs0));
    return { ...a, usdc: pool.usdcIs0 ? a.amount0 : a.amount1, yes: pool.usdcIs0 ? a.amount1 : a.amount0 };
  };

  // Plan a new position from a budget in USDC.
  const loP = Number(lo) / 100, hiP = Number(hi) / 100, spend = Number(budget);
  let plan: null | { lower: number; upper: number; L: bigint; usdc: number; yes: number; split: number; error?: string } = null;
  if (price !== null && loP > 0 && hiP < 1 && loP < hiP && spend > 0) {
    const [lower, upper] = ticksForYes(loP, hiP, pool.usdcIs0);
    const per = amountsForLiquidity(1_000_000n, lower, upper, sqrtForYes(price, pool.usdcIs0));
    const usdcPer = pool.usdcIs0 ? per.amount0 : per.amount1;
    const yesPer = pool.usdcIs0 ? per.amount1 : per.amount0;
    // Each YES costs 1 USDC to mint with split (which also mints a NO the provider keeps).
    const L = spend / (usdcPer + yesPer);
    const u = usdcPer * L * (1 + SLIPPAGE), y = yesPer * L * (1 + SLIPPAGE);
    const split = b ? Math.max(0, y - num(b.YES)) : y;
    const error = b && split + u > num(b.USDC) ? `This needs about ${f2(split + u)} USDC. The wallet has ${f2(num(b.USDC))}.` : undefined;
    plan = { lower, upper, L: BigInt(Math.floor(L * 1e6)), usdc: u, yes: y, split, error };
  }

  const add = () => plan && run("Liquidity added.", async (write) => {
    const usdcMax = toRaw(plan.usdc), yesMax = toRaw(plan.yes), split = plan.split > 0 ? toRaw(plan.split) : 0n;
    const usdcTotal = usdcMax + split;
    if (!b || b.allowance.USDC < usdcTotal) await write({ label: "Approve USDC", address: c.usdc, abi: erc20Abi, functionName: "approve", args: [market, usdcTotal] });
    if (split > 0n) await write({ label: "Split USDC into YES + NO", address: market, abi: hardnessMarketAbi, functionName: "split", args: [split] });
    if (yesMax > 0n && (!b || b.allowance.YES < yesMax)) await write({ label: "Approve YES", address: c.yes, abi: erc20Abi, functionName: "approve", args: [market, yesMax] });
    // Negative deltas are what the provider pays; each is capped at the estimate plus slippage.
    const [min0, min1] = pool.usdcIs0 ? [-usdcMax, -yesMax] : [-yesMax, -usdcMax];
    await write({ label: "Add liquidity", address: market, abi: hardnessMarketAbi, functionName: "liquidity", args: [plan.lower, plan.upper, plan.L, min0, min1] });
  });

  const withdraw = (ps: Position[]) => run(ps.length > 1 ? "All positions withdrawn." : "Position withdrawn.", async (write) => {
    for (const p of ps) {
      // While trading is open the price could move just before this lands: insist on nearly what the
      // position holds now. After the market closes the price cannot move.
      const h = holdings(p);
      const floor = (x: number) => (open && x > 0 ? BigInt(Math.floor(x * (1 - SLIPPAGE) * 1e6)) : 0n);
      const [min0, min1] = h ? [floor(h.amount0), floor(h.amount1)] : [0n, 0n];
      await write({ label: `Withdraw ${rangeLabel(p)}`, address: market, abi: hardnessMarketAbi, functionName: "liquidity", args: [p.lower, p.upper, -p.liquidity, min0, min1] });
    }
  });

  const rangeLabel = (p: Position) => {
    const [a, z] = [yesAtTick(p.lower, pool.usdcIs0), yesAtTick(p.upper, pool.usdcIs0)].sort((x, y) => x - y);
    return `${pct(a)}–${pct(z)}`;
  };

  return (
    <section className="panel" aria-labelledby="lp-h">
      <div className="panel__head">
        <h3 id="lp-h">Liquidity</h3>
        <div className="seg seg--sm" role="tablist" aria-label="Liquidity action" style={{ marginBottom: 0 }}>
          <button role="tab" aria-selected={tab === "add"} onClick={() => setTab("add")}>Add</button>
          <button role="tab" aria-selected={tab === "positions"} onClick={() => setTab("positions")}>Withdraw{mine.length ? ` (${mine.length})` : ""}</button>
        </div>
      </div>
      <div className="panel__body">
        {tab === "add" ? (
          open ? (
            <>
              <div className="input-row">
                <label className="field" style={{ flex: 1 }}><span>Low end of range</span><div className="input-suffix"><input className="input" inputMode="decimal" value={lo} onChange={(e) => setLo(e.target.value.replace(/[^0-9.]/g, ""))} /><span>%</span></div></label>
                <label className="field" style={{ flex: 1 }}><span>High end of range</span><div className="input-suffix"><input className="input" inputMode="decimal" value={hi} onChange={(e) => setHi(e.target.value.replace(/[^0-9.]/g, ""))} /><span>%</span></div></label>
              </div>
              <label className="field"><span>Budget</span><div className="input-suffix"><input className="input" inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value.replace(/[^0-9.]/g, ""))} /><span>USDC</span></div></label>
              {plan ? (
                <div className="quote-rows">
                  <div><span>You deposit (estimate)</span><b>{f2(plan.usdc / (1 + SLIPPAGE))} USDC + {f2(plan.yes / (1 + SLIPPAGE))} YES</b></div>
                  {plan.split > 0 && <div><span>Converted first</span><b>{f2(plan.split)} USDC → YES + NO</b></div>}
                  <div><span>Price protection</span><b>{pct(SLIPPAGE)}</b></div>
                </div>
              ) : (
                <div className="notice notice--warn" style={{ marginBottom: 12 }}>Enter a range between 0% and 100%, low end first, and a budget above zero.</div>
              )}
              {plan?.error && <div className="notice notice--warn" style={{ marginBottom: 12 }}>{plan.error}</div>}
              <WalletGate>
                <button className="btn btn--block" disabled={restricted || !plan || !!plan.error || plan.L === 0n || !!state.busy} onClick={add}>
                  {restricted ? "Not available in your region" : "Add liquidity"}
                </button>
              </WalletGate>
              <p className="xs faint" style={{ marginTop: 12 }}>
                <b>Know the risk:</b> the pool charges no fee, so providers earn nothing from trades. As the price moves, your position fills up with
                whatever traders are selling. Converting USDC into YES also leaves you holding NO. Liquidity above the current price is how a project
                posts a bounty.
              </p>
            </>
          ) : (
            <p className="small muted">This market is closed, so no liquidity can be added. Existing positions can still be withdrawn.</p>
          )
        ) : (
          <WalletGate>
            {mine.length === 0 ? (
              <p className="small muted">This wallet has no positions in this pool.</p>
            ) : (
              <>
                <table className="data">
                  <thead><tr><th>Range</th><th className="num">Holds</th><th /></tr></thead>
                  <tbody>
                    {mine.map((p) => {
                      const h = holdings(p);
                      return (
                        <tr key={`${p.lower}:${p.upper}`}>
                          <td className="mono">{rangeLabel(p)}</td>
                          <td className="num xs">{h ? <>{f2(h.usdc)} USDC<br />{f2(h.yes)} YES</> : "—"}</td>
                          <td className="num"><button className="btn btn--ghost btn--sm" disabled={!!state.busy} onClick={() => withdraw([p])}>Withdraw</button></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {mine.length > 1 && <button className="btn btn--ghost btn--block" style={{ marginTop: 12 }} disabled={!!state.busy} onClick={() => withdraw(mine)}>Withdraw all</button>}
                <p className="xs faint" style={{ marginTop: 12 }}>Withdrawing sends the position's USDC and YES to your wallet. While trading is open, a withdrawal must return at least 99% of what the position holds now, which protects you if the price moves first.</p>
              </>
            )}
          </WalletGate>
        )}
        <TxStatus s={state} />
      </div>
    </section>
  );
}
