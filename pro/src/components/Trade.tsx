import { useCallback, useEffect, useState, type ReactNode } from "react";
import { formatUnits, maxUint128, parseUnits, type Address } from "viem";
import { erc20Abi, hardnessMarketAbi } from "../chain/abi";
import { useApp, useReadyWallet } from "../chain/AppData";
import type { MarketView } from "../chain/market";
import { useTx, type TxState } from "../chain/tx";
import { useRestricted } from "../lib/geo";
import { shortHex } from "../lib/format";
import { useExplorer, useNow } from "./ui";

export type Side = "BuyYes" | "SellYes" | "BuyNo" | "SellNo";
type Token = "USDC" | "YES" | "NO";
// idx is the contract's Side enum value.
export const SIDES: { side: Side; idx: number; label: string; send: Token; outLabel: string }[] = [
  { side: "BuyYes", idx: 0, label: "Buy YES", send: "USDC", outLabel: "YES" },
  { side: "BuyNo", idx: 2, label: "Buy NO", send: "USDC", outLabel: "USDC rebate" },
  { side: "SellYes", idx: 1, label: "Sell YES", send: "YES", outLabel: "USDC" },
  { side: "SellNo", idx: 3, label: "Sell NO", send: "NO", outLabel: "USDC" },
];

export const fmt6 = (v: bigint) => Number(formatUnits(v, 6)).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const parse = (s: string) => {
  try { const v = parseUnits(s || "0", 6); return v > 0n ? v : null; } catch { return null; }
};

interface Balances { USDC: bigint; YES: bigint; NO: bigint; allowance: Record<Token, bigint> }

export function useBalances(m: MarketView) {
  const { publicClient } = useApp();
  const wallet = useReadyWallet();
  const [b, setB] = useState<Balances>();
  const load = useCallback(async () => {
    if (!wallet || !publicClient || !m.contracts || !m.live) return setB(undefined);
    const tokens: [Token, Address][] = [["USDC", m.contracts.usdc], ["YES", m.contracts.yes], ["NO", m.contracts.no]];
    const r = await publicClient.multicall({
      allowFailure: false,
      contracts: tokens.flatMap(([, address]) => [
        { address, abi: erc20Abi, functionName: "balanceOf", args: [wallet.address] } as const,
        { address, abi: erc20Abi, functionName: "allowance", args: [wallet.address, m.address as Address] } as const,
      ]),
    });
    setB({ USDC: r[0], YES: r[2], NO: r[4], allowance: { USDC: r[1], YES: r[3], NO: r[5] } });
  }, [wallet, publicClient, m.contracts, m.address, m.live]);
  useEffect(() => {
    load().catch(() => {});
    const t = setInterval(() => load().catch(() => {}), 15_000);
    return () => clearInterval(t);
  }, [load]);
  return { b, reload: load };
}

export function TxStatus({ s }: { s: TxState }) {
  const explorer = useExplorer();
  const link = s.hash && (explorer ? <a href={`${explorer}/tx/${s.hash}`} target="_blank" rel="noreferrer" className="mono">{shortHex(s.hash, 6)}</a> : <code>{shortHex(s.hash, 6)}</code>);
  if (s.busy) return <div className="notice txstatus" role="status">{s.busy} {link}</div>;
  if (s.error) return <div className="notice notice--bad txstatus" role="alert">{s.error}</div>;
  if (s.done) return <div className="notice notice--accent txstatus" role="status">{s.done} {link}</div>;
  return null;
}

/** Replaces a form's submit button when no wallet is ready on the deployment's chain. */
export function WalletGate({ children }: { children: ReactNode }) {
  const { mode, wallet, chain, connect, connectDev, devRoles, switchChain, walletError } = useApp();
  if (mode === "sample") return <button className="btn btn--block" disabled>Disabled with sample data</button>;
  if (!wallet) {
    return (
      <div style={{ display: "grid", gap: 8 }}>
        <button className="btn btn--block" onClick={connect}>Connect wallet</button>
        {connectDev && devRoles.map((r) => (
          <button key={r} className="btn btn--ghost btn--sm" onClick={() => connectDev(r)}>{r === "trader" ? "Use local test account" : "Use local LP account"}</button>
        ))}
        {walletError && <div className="notice notice--bad xs">{walletError}</div>}
      </div>
    );
  }
  if (chain && wallet.chainId !== chain.id) {
    return (
      <div style={{ display: "grid", gap: 8 }}>
        <button className="btn btn--block" onClick={switchChain}>Switch to {chain.name}</button>
        {walletError && <div className="notice notice--bad xs">{walletError}</div>}
      </div>
    );
  }
  return <>{children}</>;
}

/** Rough output from the spot price, used until an exact simulation is possible. */
function estimate(side: Side, p: number, amt: number) {
  switch (side) {
    case "BuyYes": return amt / p;
    case "SellYes": return amt * p;
    case "BuyNo": return amt * p; // USDC rebate; NO received equals amt
    case "SellNo": return amt * (1 - p);
  }
}

/** The pool can't fill the whole amount: the contract reverts with PriceLimit even with no minimum output. */
const THIN = "The pool doesn't have enough liquidity to fill this amount. Try a smaller amount.";
const tooThin = (e: unknown) => /PriceLimit/.test(String((e as { shortMessage?: string })?.shortMessage ?? "") + String((e as Error)?.message ?? ""));

export function TradePanel({ m }: { m: MarketView }) {
  const wallet = useReadyWallet();
  const { publicClient, chain } = useApp();
  const { b, reload } = useBalances(m);
  const { state, run } = useTx();
  const [side, setSide] = useState<Side>("BuyYes");
  const [amount, setAmount] = useState("100");
  const [slip, setSlip] = useState(1);
  const [quote, setQuote] = useState<{ out: bigint; exact: boolean; unfillable?: boolean } | null>(null);
  const now = useNow(5000);
  const meta = SIDES.find((s) => s.side === side)!;
  const amt = parse(amount);
  const balance = b?.[meta.send] ?? 0n;
  const approved = !!b && !!amt && b.allowance[meta.send] >= amt;
  const short = !!b && !!amt && amt > balance;
  const open = m.status === "open" && m.deadline > now;
  const restricted = useRestricted();

  // Exact quote by simulating the swap when the market can already pull the input; else a spot estimate.
  useEffect(() => {
    setQuote(null);
    if (!amt || m.price === null) return;
    const est = estimate(side, m.price, Number(formatUnits(amt, 6)));
    const fallback = { out: parseUnits(est.toFixed(6), 6), exact: false };
    if (!wallet || !publicClient || !approved || short || !open || !m.live) { setQuote(fallback); return; }
    let stale = false;
    const t = setTimeout(() => {
      publicClient
        .simulateContract({ address: m.address as Address, abi: hardnessMarketAbi, functionName: "swap", args: [meta.idx, amt, 0n, wallet.address], account: wallet.address })
        .then((r) => !stale && setQuote({ out: r.result, exact: true }), (e) => !stale && setQuote(tooThin(e) ? { out: 0n, exact: true, unfillable: true } : fallback));
    }, 300);
    return () => { stale = true; clearTimeout(t); };
  }, [amt, side, approved, short, open, wallet, publicClient, m.address, m.price, m.live, meta.idx]);

  async function submit() {
    if (!amt || !wallet || !publicClient || !m.contracts) return;
    const token = { USDC: m.contracts.usdc, YES: m.contracts.yes, NO: m.contracts.no }[meta.send];
    const ok = await run(`${meta.label} filled.`, async (write, _w, settled) => {
      if (!b || b.allowance[meta.send] < amt) {
        await write({ label: `Approve ${meta.send}`, address: token, abi: erc20Abi, functionName: "approve", args: [m.address as Address, amt] });
      }
      // Fresh exact quote right before sending, then apply the slippage limit.
      const sim = await settled(() =>
        publicClient.simulateContract({ address: m.address as Address, abi: hardnessMarketAbi, functionName: "swap", args: [meta.idx, amt, 0n, wallet.address], account: wallet.address }),
      ).catch((e) => { throw tooThin(e) ? new Error(THIN) : e; });
      const minOutput = (sim.result * BigInt(Math.round((100 - slip) * 100))) / 10000n;
      if (minOutput > maxUint128) throw new Error("Output too large");
      await write({ label: meta.label, address: m.address as Address, abi: hardnessMarketAbi, functionName: "swap", args: [meta.idx, amt, minOutput, wallet.address] });
    });
    if (ok) reload();
  }

  const outNum = quote && Number(formatUnits(quote.out, 6));
  const inNum = amt ? Number(formatUnits(amt, 6)) : 0;
  const avg = quote && !quote.unfillable && outNum && inNum
    ? side === "BuyYes" ? inNum / outNum : side === "SellYes" ? outNum / inNum : side === "BuyNo" ? 1 - outNum / inNum : outNum / inNum
    : null;

  return (
    <section className="panel" aria-labelledby="trade-h">
      <div className="panel__head">
        <h3 id="trade-h">Trade</h3>
        <span className="xs faint">YES pays 1 USDC on a break</span>
      </div>
      <div className="panel__body">
        {b && (
          <div className="balances">
            <div><span className="label">USDC</span><b>{fmt6(b.USDC)}</b></div>
            <div><span className="label">YES</span><b>{fmt6(b.YES)}</b></div>
            <div><span className="label">NO</span><b>{fmt6(b.NO)}</b></div>
          </div>
        )}
        {!open && <div className="notice" style={{ marginBottom: 14 }}>Trading is closed for this market.</div>}
        <div className="seg" role="tablist" aria-label="Side">
          {SIDES.map((s) => (
            <button key={s.side} role="tab" aria-selected={side === s.side} onClick={() => setSide(s.side)}>{s.label}</button>
          ))}
        </div>
        <label className="field">
          <span>
            <span>Amount</span>
            {b && <button type="button" className="chip" style={{ padding: "0 6px" }} onClick={() => setAmount(formatUnits(balance, 6))}>Max {fmt6(balance)}</button>}
          </span>
          <div className="input-suffix">
            <input className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} aria-label={`Amount in ${meta.send}`} />
            <span>{meta.send}</span>
          </div>
        </label>
        <div className="quote-rows">
          {side === "BuyNo" && !!amt && <div><span>NO received</span><b>{fmt6(amt)} NO</b></div>}
          <div><span>{quote?.exact ? "You receive" : "You receive (estimate)"}</span><b>{quote?.unfillable ? "—" : quote ? `${fmt6(quote.out)} ${meta.outLabel}` : "—"}</b></div>
          <div><span>Average {side.endsWith("No") ? "NO" : "YES"} price</span><b>{avg !== null && avg > 0 && avg < 1 ? `${(avg * 100).toFixed(2)}¢` : "—"}</b></div>
          <div><span>Current YES price</span><b>{m.price === null ? "—" : `${(m.price * 100).toFixed(2)}¢`}</b></div>
          <div>
            <span>Slippage limit</span>
            <span className="chips">
              {[0.5, 1, 3].map((s) => <button key={s} type="button" className="chip" aria-pressed={slip === s} onClick={() => setSlip(s)}>{s}%</button>)}
            </span>
          </div>
        </div>
        {quote?.unfillable && <div className="notice notice--warn" style={{ marginBottom: 12 }} role="status">{THIN}</div>}
        {b && open && b.USDC === 0n && b.YES === 0n && b.NO === 0n && (
          <p className="xs muted">This wallet has no USDC, YES or NO on {chain?.name ?? "this network"}. Add USDC to start trading.</p>
        )}
        <WalletGate>
          <button className="btn btn--accent btn--block" disabled={!amt || short || !open || restricted || !!state.busy || !!quote?.unfillable} onClick={submit}>
            {restricted ? "Not available in your region" : short ? `Not enough ${meta.send}` : !approved && amt ? `Approve and ${meta.label[0].toLowerCase()}${meta.label.slice(1)}` : meta.label}
          </button>
        </WalletGate>
        <TxStatus s={state} />
        {!quote?.exact && !!amt && m.live && open && <p className="xs faint" style={{ marginTop: 10 }}>Estimated from the current price. The exact amount is simulated before you sign.</p>}
      </div>
    </section>
  );
}

/** After resolution: one action redeems every winning share. Shown only when resolved. */
export function RedeemPanel({ m }: { m: MarketView }) {
  const { b, reload } = useBalances(m);
  const { state, run } = useTx();
  const winner: Token | null = m.status === "broken" ? "YES" : m.status === "held" ? "NO" : null;
  if (!winner) return null;
  const won = b ? b[winner] : 0n;
  const redeem = () =>
    run(`Redeemed ${fmt6(won)} ${winner} for ${fmt6(won)} USDC.`, (write) =>
      write({ label: `Redeem ${winner}`, address: m.address as Address, abi: hardnessMarketAbi, functionName: "redeem", args: [won] }).then(() => {}),
    ).then(reload);
  return (
    <section className="panel" aria-labelledby="redeem-h">
      <div className="panel__head"><h3 id="redeem-h">Redeem</h3><span className={`tag ${winner === "YES" ? "tag--bad" : ""}`}>{winner} won</span></div>
      <div className="panel__body">
        <p className="small muted">Each {winner} share redeems for 1 USDC, with no time limit.</p>
        <WalletGate>
          <button className="btn btn--accent btn--block" disabled={won === 0n || !!state.busy} onClick={redeem}>
            {won === 0n ? `No ${winner} to redeem` : `Redeem ${fmt6(won)} ${winner}`}
          </button>
        </WalletGate>
        <TxStatus s={state} />
      </div>
    </section>
  );
}
