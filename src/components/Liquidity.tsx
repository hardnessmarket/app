import { useState } from "react";
import { formatUnits } from "viem";
import { erc20Abi, hardnessMarketAbi } from "../chain/abi";
import { useReadyWallet } from "../chain/AppData";
import type { MarketView } from "../chain/market";
import { amountsForLiquidity, reserves, sqrtForYes, ticksForYes, usdcToMove, yesAtTick, yesBetween, type Position } from "../chain/pool";
import { useTx } from "../chain/tx";
import { RESTRICTED_NOTE, useRestricted } from "../geo";
import { TxStatus, WalletGate, useBalances } from "./LiveTrade";
import { pct, usd } from "./bits";

const compact = (n: number) =>
  n >= 1000 ? `$${(n / 1000).toLocaleString("en-US", { maximumFractionDigits: n >= 100_000 ? 0 : 1 })}k` : usd(n);

/** Total value sitting in the pool, in USDC, valuing YES at the current price. */
export function poolValue(m: MarketView, price: number | null) {
  if (!m.pool || price === null || !m.pool.positions.length) return null;
  const r = reserves(m.pool.positions, m.pool.usdcIs0, price);
  return { ...r, value: r.usdc + r.yes * price };
}

/** Volume and liquidity, in one row under the odds. */
export function MarketStats({ m, price }: { m: MarketView; price: number | null }) {
  const pool = poolValue(m, price);
  return (
    <dl className="stats">
      <div>
        <dt>Volume</dt>
        <dd>
          {m.volume === undefined ? "–" : compact(m.volume)}
          {m.historyProgress !== undefined && m.historyProgress < 1 && <span className="stats__sync" title="Still reading past trades"> so far</span>}
        </dd>
      </div>
      <div><dt>Liquidity</dt><dd>{pool ? compact(pool.value) : "–"}</dd></div>
    </dl>
  );
}

const LEVELS = 6; // price levels shown on each side
const cents = (p: number) => `${(p * 100).toLocaleString("en-US", { maximumFractionDigits: 1 })}¢`;
const shares = (n: number) => Math.round(n).toLocaleString("en-US");

interface Level { price: number; yes: number; usdc: number; total: number }

/**
 * The pool's liquidity shown like an order book. The pool has no individual orders: each row is
 * the YES it would sell (asks) or buy (bids) as the price moves through one cent, and the price
 * is that cent's far edge, the worst price a trade reaching that row pays.
 */
function OrderBook({ positions, usdcIs0, price }: { positions: Position[]; usdcIs0: boolean; price: number }) {
  const step = 0.01;
  const side = (dir: 1 | -1): Level[] => {
    const out: Level[] = [];
    let from = price, total = 0;
    // First edge: the next whole cent beyond the current price.
    let to = dir > 0 ? Math.floor(price / step + 1e-9) * step + step : Math.ceil(price / step - 1e-9) * step - step;
    while (out.length < LEVELS && to > 0.0099 && to < 0.9901) {
      const yes = yesBetween(positions, usdcIs0, from, to), usdc = usdcToMove(positions, usdcIs0, from, to);
      total += usdc;
      if (yes > 0.005) out.push({ price: to, yes, usdc, total });
      from = to;
      to += dir * step;
    }
    return out;
  };
  const asks = side(1), bids = side(-1);
  const max = Math.max(...asks.map((l) => l.usdc), ...bids.map((l) => l.usdc), 1);
  const row = (l: Level, kind: "ask" | "bid") => (
    <tr key={`${kind}${l.price}`} className={`book__row book__row--${kind}`} style={{ ["--depth" as string]: `${(l.usdc / max) * 100}%` }}>
      <td className="book__price">{cents(l.price)}</td>
      <td>{shares(l.yes)}</td>
      <td>{usd(l.total)}</td>
    </tr>
  );
  return (
    <table className="book">
      <thead>
        <tr><th>Price</th><th>YES shares</th><th>Total (USDC)</th></tr>
      </thead>
      <tbody>
        {asks.length ? [...asks].reverse().map((l) => row(l, "ask")) : <tr><td colSpan={3} className="book__empty">No YES for sale above {cents(price)}</td></tr>}
        <tr className="book__mid">
          <td colSpan={3}><b>{cents(price)}</b> current price · {pct(price)} chance of YES</td>
        </tr>
        {bids.length ? bids.map((l) => row(l, "bid")) : <tr><td colSpan={3} className="book__empty">No bids below {cents(price)}</td></tr>}
      </tbody>
    </table>
  );
}

export function LiquidityCard({ m, price }: { m: MarketView; price: number | null }) {
  const pool = poolValue(m, price);
  if (!m.pool) return null;
  const { positions, usdcIs0 } = m.pool;
  return (
    <div className="card liquidity">
      <h3>Liquidity</h3>
      {m.historyProgress !== undefined && m.historyProgress < 1 && (
        <p className="tiny muted">Reading past liquidity changes from the chain… {Math.floor(m.historyProgress * 100)}%. Totals may be incomplete until then.</p>
      )}
      {!pool || price === null ? (
        <p className="small muted">{m.status !== "open" ? "This market has closed, so its pool no longer trades." : "There's no liquidity in this market's pool right now, so trades can't go through."}</p>
      ) : (
        <>
          <OrderBook positions={positions} usdcIs0={usdcIs0} price={price} />
        </>
      )}
    </div>
  );
}

const SLIPPAGE = 0.01;
const toRaw = (x: number) => BigInt(Math.ceil(x * 1e6));
const num = (v: bigint) => Number(formatUnits(v, 6));
const fmt = (x: number) => x.toLocaleString("en-US", { maximumFractionDigits: 2 });

/** Add and withdraw liquidity. Open to anyone with a wallet on a live market. */
export function LiquidityPanel({ m }: { m: MarketView }) {
  if (!m.live || !m.pool || !m.contracts) return null;
  return <LiquidityPanelInner m={m} />;
}

function LiquidityPanelInner({ m }: { m: MarketView }) {
  const wallet = useReadyWallet();
  const { b } = useBalances(m);
  const { state, run } = useTx();
  const [lo, setLo] = useState("1");
  const [hi, setHi] = useState("99");
  const [budget, setBudget] = useState("1000");
  const pool = m.pool!;
  const c = m.contracts!;
  const market = m.address as `0x${string}`;
  const price = m.price;
  const open = m.status === "open" && m.deadline > Date.now() / 1000;
  const restricted = useRestricted();
  const mine = wallet ? pool.positions.filter((p) => p.owner.toLowerCase() === wallet.address.toLowerCase()) : [];

  /** What a position would pay out right now, in pool token order and by name. */
  const holdings = (p: Position) => {
    if (price === null) return null;
    const a = amountsForLiquidity(p.liquidity, p.lower, p.upper, sqrtForYes(price, pool.usdcIs0));
    return { ...a, usdc: pool.usdcIs0 ? a.amount0 : a.amount1, yes: pool.usdcIs0 ? a.amount1 : a.amount0 };
  };

  // ---- Plan a new position from a budget in USDC. ----
  const loP = Number(lo) / 100, hiP = Number(hi) / 100, spend = Number(budget);
  let plan: null | { lower: number; upper: number; L: bigint; usdc: number; yes: number; split: number; error?: string } = null;
  if (price !== null && loP > 0 && hiP < 1 && loP < hiP && spend > 0) {
    const [lower, upper] = ticksForYes(loP, hiP, pool.usdcIs0);
    const per = amountsForLiquidity(1_000_000n, lower, upper, sqrtForYes(price, pool.usdcIs0));
    const usdcPer = pool.usdcIs0 ? per.amount0 : per.amount1;
    const yesPer = pool.usdcIs0 ? per.amount1 : per.amount0;
    // Each YES costs 1 USDC to mint (converting also gives you a NO, which you keep).
    const L = spend / (usdcPer + yesPer);
    const usdc = usdcPer * L * (1 + SLIPPAGE), yes = yesPer * L * (1 + SLIPPAGE);
    const split = b ? Math.max(0, yes - num(b.YES)) : yes;
    const error = b && split + usdc > num(b.USDC) ? `That needs about ${fmt(split + usdc)} USDC; you have ${fmt(num(b.USDC))}.` : undefined;
    plan = { lower, upper, L: BigInt(Math.floor(L * 1e6)), usdc, yes, split, error };
  }

  const add = () => plan && run("Liquidity added.", async (write) => {
    const usdcMax = toRaw(plan.usdc), yesMax = toRaw(plan.yes), split = plan.split > 0 ? toRaw(plan.split) : 0n;
    const usdcTotal = usdcMax + split;
    if (!b || b.allowance.USDC < usdcTotal) await write({ label: "Approve USDC", address: c.usdc, abi: erc20Abi, functionName: "approve", args: [market, usdcTotal] });
    if (split > 0n) await write({ label: "Convert USDC to YES + NO", address: market, abi: hardnessMarketAbi, functionName: "split", args: [split] });
    if (yesMax > 0n && (!b || b.allowance.YES < yesMax)) await write({ label: "Approve YES", address: c.yes, abi: erc20Abi, functionName: "approve", args: [market, yesMax] });
    // Negative deltas are what you pay; the bounds cap each at our estimate plus slippage.
    const [min0, min1] = pool.usdcIs0 ? [-usdcMax, -yesMax] : [-yesMax, -usdcMax];
    await write({ label: "Add liquidity", address: market, abi: hardnessMarketAbi, functionName: "liquidity", args: [plan.lower, plan.upper, plan.L, min0, min1] });
  });

  const withdraw = (ps: Position[]) => run(ps.length > 1 ? "All your liquidity withdrawn." : "Liquidity withdrawn.", async (write) => {
    for (const p of ps) {
      // While trading is open, someone could move the price just before this lands. Insist on
      // nearly what the position holds now. After the market closes the price can't move.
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
    <div className="card lp">
      <h3>Provide liquidity</h3>
      <WalletGate>
        {mine.length === 0 ? (
          <p className="small muted">You have no liquidity in this market's pool.</p>
        ) : (
          <ul className="positions">
            {mine.map((p) => {
              const h = holdings(p);
              return (
                <li key={`${p.lower}:${p.upper}`} className="position">
                  <div>
                    <b>Odds {rangeLabel(p)}</b>
                    {h && <span className="tiny muted">holds {fmt(h.usdc)} USDC + {fmt(h.yes)} YES</span>}
                  </div>
                  <button className="chip" disabled={!!state.busy} onClick={() => withdraw([p])}>Withdraw</button>
                </li>
              );
            })}
          </ul>
        )}
        {mine.length > 1 && (
          <button className="btn btn--paper btn--block" disabled={!!state.busy} onClick={() => withdraw(mine)}>Withdraw everything</button>
        )}
        {mine.length > 0 && (
          <p className="tiny muted">Withdrawals send the position's USDC and YES straight to your wallet. Once the market resolves, redeem winning shares under “Make a prediction”.</p>
        )}

        {open ? (
          <div className="lp__add">
            <h4>Add liquidity</h4>
            <div className="lp__range">
              <label className="field"><span>From odds (%)</span><input inputMode="decimal" value={lo} onChange={(e) => setLo(e.target.value.replace(/[^0-9.]/g, ""))} /></label>
              <label className="field"><span>To odds (%)</span><input inputMode="decimal" value={hi} onChange={(e) => setHi(e.target.value.replace(/[^0-9.]/g, ""))} /></label>
            </div>
            <label className="field"><span>Budget (USDC)</span><input inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value.replace(/[^0-9.]/g, ""))} /></label>
            {plan ? (
              <div className="trade__quote">
                <div><span>Deposits about</span><b>{fmt(plan.usdc / (1 + SLIPPAGE))} USDC + {fmt(plan.yes / (1 + SLIPPAGE))} YES</b></div>
                {plan.split > 0 && <div><span>Converts first</span><b>{fmt(plan.split)} USDC → YES + NO</b></div>}
                <div><span>Price protection</span><b>{pct(SLIPPAGE)}</b></div>
              </div>
            ) : (
              <p className="small warn">Pick a range between 0% and 100% with “from” below “to”, and a budget above zero.</p>
            )}
            {plan?.error && <p className="small warn">{plan.error}</p>}
            {restricted && <p className="small warn" role="status">{RESTRICTED_NOTE}</p>}
            <button className="btn btn--tomato btn--block" disabled={restricted || !plan || !!plan.error || plan.L === 0n || !!state.busy} onClick={add}>{restricted ? "Not available in your region" : "Add liquidity"}</button>
            <p className="tiny muted">
              A wide range (like 1–99%) works at any price. A narrow one around the current odds makes trades move the price less, but only while the odds stay inside it.
              Adding liquidity also gives you NO shares; keep them or sell them.
            </p>
            <p className="tiny muted">
              <b>Know the risk:</b> the pool charges no fee, so providers earn nothing from trades. As the odds move, your position fills up with
              whichever side traders are selling, so you can end up holding mostly the losing share.
            </p>
          </div>
        ) : (
          <p className="small muted">This market is closed, so no new liquidity can be added. You can still withdraw.</p>
        )}
      </WalletGate>
      <TxStatus s={state} />
    </div>
  );
}
