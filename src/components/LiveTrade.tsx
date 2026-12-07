import { useCallback, useEffect, useRef, useState } from "react";
import { formatUnits, maxUint128, parseUnits, type Address } from "viem";
import { erc20Abi, hardnessMarketAbi } from "../chain/abi";
import { useApp, useReadyWallet } from "../chain/AppData";
import type { MarketView } from "../chain/market";
import { useTx, type TxState } from "../chain/tx";
import { curveById } from "../curves";
import { dateStr, pct, shortHex } from "./bits";

export type Side = "BuyYes" | "SellYes" | "BuyNo" | "SellNo";
export const SIDES: { side: Side; idx: number; label: string; send: Token; outLabel: string }[] = [
  { side: "BuyYes", idx: 0, label: "Buy YES", send: "USDC", outLabel: "YES" },
  { side: "BuyNo", idx: 2, label: "Buy NO", send: "USDC", outLabel: "USDC rebate" },
  { side: "SellYes", idx: 1, label: "Sell YES", send: "YES", outLabel: "USDC" },
  { side: "SellNo", idx: 3, label: "Sell NO", send: "NO", outLabel: "USDC" },
];
type Token = "USDC" | "YES" | "NO";
const TOKEN_NAME: Record<Token, string> = { USDC: "USDC", YES: "YES", NO: "NO" };

const fmt = (v: bigint) => Number(formatUnits(v, 6)).toLocaleString("en-US", { maximumFractionDigits: 2 });
const raw = (v: bigint) => formatUnits(v, 6); // exact, for filling the amount field
const parse = (s: string) => {
  try { const v = parseUnits(s || "0", 6); return v > 0n ? v : null; } catch { return null; }
};

interface Balances { USDC: bigint; YES: bigint; NO: bigint; allowance: Record<Token, bigint> }

export function useBalances(m: MarketView) {
  const { publicClient } = useApp();
  const wallet = useReadyWallet();
  const [b, setB] = useState<Balances>();
  const load = useCallback(async () => {
    if (!wallet || !publicClient || !m.contracts) return setB(undefined);
    const tokens: [Token, Address][] = [["USDC", m.contracts.usdc], ["YES", m.contracts.yes], ["NO", m.contracts.no]];
    const r = await publicClient.multicall({
      allowFailure: false,
      contracts: tokens.flatMap(([, address]) => [
        { address, abi: erc20Abi, functionName: "balanceOf", args: [wallet.address] } as const,
        { address, abi: erc20Abi, functionName: "allowance", args: [wallet.address, m.address as Address] } as const,
      ]),
    });
    setB({ USDC: r[0], YES: r[2], NO: r[4], allowance: { USDC: r[1], YES: r[3], NO: r[5] } });
  }, [wallet, publicClient, m.contracts, m.address]);
  useEffect(() => {
    load();
    const t = setInterval(load, 15_000);
    return () => clearInterval(t);
  }, [load]);
  return { b, reload: load };
}

/** The chain's block explorer (Etherscan), or undefined on a local test chain. */
export function useExplorer(): string | undefined {
  const { chain } = useApp();
  const local = /localhost|127\.0\.0\.1/.test(chain?.rpcUrls.default.http[0] ?? "");
  return (!local && chain?.blockExplorers?.default.url) || undefined;
}

/** "block", linked to the block with this hash on the explorer when there is one. */
export function BlockLink({ hash, live = true }: { hash: string; live?: boolean }) {
  const explorer = useExplorer();
  return live && explorer && /^0x[0-9a-f]{64}$/i.test(hash)
    ? <a href={`${explorer}/block/${hash}`} target="_blank" rel="noreferrer">block</a>
    : <>block</>;
}

export function TxStatus({ s }: { s: TxState }) {
  const explorer = useExplorer();
  const link = s.hash && (explorer ? <a href={`${explorer}/tx/${s.hash}`} target="_blank" rel="noreferrer">{shortHex(s.hash)}</a> : <code>{shortHex(s.hash)}</code>);
  if (s.busy) return <p className="verdict verdict--wait" role="status">⏳ {s.busy} {link}</p>;
  if (s.error) return <p className="verdict verdict--miss" role="alert">{s.error}</p>;
  if (s.done) return <p className="verdict verdict--hit" role="status">✅ {s.done} {link}</p>;
  return null;
}

/** Shown in place of a form when no wallet is ready for this chain. */
export function WalletGate({ children }: { children: React.ReactNode }) {
  const { wallet, chain, connect, connectDev, devRoles, switchChain, walletError } = useApp();
  if (!wallet) {
    return (
      <div className="gate">
        <button className="btn btn--ink btn--block" onClick={connect}>Connect wallet</button>
        {connectDev && devRoles.map((r) => (
          <button key={r} className="chip" onClick={() => connectDev(r)}>{r === "trader" ? "use local test account" : "use local LP account"}</button>
        ))}
        {walletError && <p className="small verdict verdict--miss">{walletError}</p>}
      </div>
    );
  }
  if (chain && wallet.chainId !== chain.id) {
    return (
      <div className="gate">
        <button className="btn btn--ink btn--block" onClick={switchChain}>Switch to {chain.name}</button>
        {walletError && <p className="small verdict verdict--miss">{walletError}</p>}
      </div>
    );
  }
  return <>{children}</>;
}

/** Rough output from the spot price, used until the wallet has approved the input token. */
function estimate(side: Side, p: number, amt: number) {
  switch (side) {
    case "BuyYes": return amt / p;
    case "SellYes": return amt * p;
    case "BuyNo": return amt * p; // USDC rebate; NO received equals amt
    case "SellNo": return amt * (1 - p);
  }
}

export function LiveTradePanel({ m }: { m: MarketView }) {
  const wallet = useReadyWallet();
  const { publicClient } = useApp();
  const { b, reload } = useBalances(m);
  const { state, run } = useTx();
  const [side, setSide] = useState<Side>("BuyYes");
  const [amount, setAmount] = useState("10");
  const [slip, setSlip] = useState(1);
  const [quote, setQuote] = useState<{ out: bigint; exact: boolean } | null>(null);
  // Selling only makes sense for shares you hold.
  const sides = SIDES.filter((s) => s.send === "USDC" || (b !== undefined && b[s.send] > 0n));
  useEffect(() => {
    if (!sides.some((s) => s.side === side)) setSide("BuyYes");
  }, [sides, side]);
  const meta = SIDES.find((s) => s.side === side)!;
  const amt = parse(amount);
  const balance = b?.[meta.send] ?? 0n;
  const approved = !!b && !!amt && b.allowance[meta.send] >= amt;
  const short = !!b && !!amt && amt > balance;
  const open = m.status === "open" && m.deadline > Date.now() / 1000;
  const { chain } = useApp();
  const c = curveById(m.curve);
  const [converting, setConverting] = useState(false);
  const closeConvert = useCallback(() => setConverting(false), []);
  // After resolution: one button redeems every winning share.
  const winner: Token | null = m.status === "broken" ? "YES" : m.status === "held" ? "NO" : null;
  const won = winner && b ? b[winner] : 0n;
  const { state: redeemState, run: runRedeem } = useTx();
  const redeem = () => runRedeem(`Redeemed ${fmt(won)} ${winner} for ${fmt(won)} USDC.`, (write) => write({ label: `Redeem ${winner}`, address: m.address as Address, abi: hardnessMarketAbi, functionName: "redeem", args: [won] }).then(() => {})).then(reload);

  // Exact quote by simulating the swap when the market can already pull the input; else a spot estimate.
  useEffect(() => {
    setQuote(null);
    if (!amt || m.price === null) return;
    const est = estimate(side, m.price, Number(formatUnits(amt, 6)));
    const fallback = { out: parseUnits(est.toFixed(6), 6), exact: false };
    if (!wallet || !publicClient || !approved || short || !open) { setQuote(fallback); return; }
    let stale = false;
    const t = setTimeout(() => {
      publicClient
        .simulateContract({ address: m.address as Address, abi: hardnessMarketAbi, functionName: "swap", args: [meta.idx, amt, 0n, wallet.address], account: wallet.address })
        .then((r) => !stale && setQuote({ out: r.result, exact: true }), () => !stale && setQuote(fallback));
    }, 300);
    return () => { stale = true; clearTimeout(t); };
  }, [amt, side, approved, short, open, wallet, publicClient, m.address, m.price, meta.idx]);

  async function submit() {
    if (!amt || !wallet || !publicClient || !m.contracts) return;
    const token = { USDC: m.contracts.usdc, YES: m.contracts.yes, NO: m.contracts.no }[meta.send];
    const ok = await run(`${meta.label} done.`, async (write) => {
      if (!b || b.allowance[meta.send] < amt) {
        await write({ label: `Approve ${TOKEN_NAME[meta.send]}`, address: token, abi: erc20Abi, functionName: "approve", args: [m.address as Address, amt] });
      }
      // Fresh exact quote right before sending, then apply the slippage limit.
      const sim = await publicClient.simulateContract({ address: m.address as Address, abi: hardnessMarketAbi, functionName: "swap", args: [meta.idx, amt, 0n, wallet.address], account: wallet.address });
      const minOutput = (sim.result * BigInt(Math.round((100 - slip) * 100))) / 10000n;
      if (minOutput > maxUint128) throw new Error("Output too large");
      await write({ label: meta.label, address: m.address as Address, abi: hardnessMarketAbi, functionName: "swap", args: [meta.idx, amt, minOutput, wallet.address] });
    });
    if (ok) reload();
  }

  return (
    <div className="card trade">
      <div className="trade__head">
        <h3>Make a prediction</h3>
        {b && (
          <div className="trade__balances">
            <span title="USDC: digital dollars, used to buy shares">💵 {fmt(b.USDC)}</span>
            <span title={`YES shares: each pays 1 USDC if ${c.name} breaks by ${dateStr(m.deadline)}`}>💥 {fmt(b.YES)} YES</span>
            <span title="NO shares: each pays 1 USDC if it doesn't">🛡️ {fmt(b.NO)} NO</span>
            <button type="button" className="chip trade__convert" aria-expanded={converting} onClick={() => setConverting((v) => !v)}>Convert</button>
          </div>
        )}
        {b && converting && <ConvertPopout m={m} b={b} reload={reload} onClose={closeConvert} />}
      </div>
      {!open && (
        <div className="verdict verdict--miss">
          Trading is closed. {winner} won: each {winner} share redeems for 1 USDC.
          {won > 0n && (
            <button className="btn btn--ink btn--block trade__redeem" disabled={!!redeemState.busy} onClick={redeem}>
              Redeem {fmt(won)} {winner} for {fmt(won)} USDC
            </button>
          )}
        </div>
      )}
      <TxStatus s={redeemState} />
      {b && open && b.USDC === 0n && b.YES === 0n && b.NO === 0n && (
        <p className="small trade__start">
          <b>To get started,</b> send USDC on {chain?.name ?? "Ethereum"} to this wallet, for example by withdrawing it from a crypto exchange.
        </p>
      )}
      <div className="seg" role="tablist" aria-label="Trade side">
        {sides.map((s) => (
          <button key={s.side} role="tab" aria-selected={side === s.side} className={`seg__btn ${s.side.endsWith("Yes") ? "is-yes" : "is-no"} ${side === s.side ? "is-on" : ""}`} onClick={() => setSide(s.side)}>
            {s.label}
          </button>
        ))}
      </div>
      <label className="field">
        <span>You send ({TOKEN_NAME[meta.send]}){b && <span className="muted"> · you have {fmt(balance)}</span>}</span>
        <div className="field__row">
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} />
          {b && <button className="chip" onClick={() => setAmount(formatUnits(balance, 6))}>max</button>}
        </div>
      </label>
      <div className="trade__quote">
        {side === "BuyNo" && !!amt && <div><span>NO shares</span><b>{fmt(amt)}</b></div>}
        <div><span>{quote?.exact ? "You get" : "You get about"}</span><b>{quote ? `${fmt(quote.out)} ${meta.outLabel}` : "–"}</b></div>
        <div>
          <span>Slippage limit</span>
          <span className="slip">
            {[0.5, 1, 3].map((s) => <button key={s} className={`chip ${slip === s ? "chip--on" : ""}`} onClick={() => setSlip(s)}>{s}%</button>)}
          </span>
        </div>
        <div><span>Current odds</span><b>{m.price === null ? "–" : pct(m.price)}</b></div>
      </div>
      <WalletGate>
        <button className={`btn btn--block ${side.endsWith("Yes") ? "btn--tomato" : "btn--mint"}`} disabled={!amt || short || !open || !!state.busy} onClick={submit}>
          {short ? `Not enough ${TOKEN_NAME[meta.send]}` : !approved && amt ? `Approve & ${meta.label}` : meta.label}
        </button>
      </WalletGate>
      <TxStatus s={state} />
    </div>
  );
}

/** Popout for converting USDC to and from YES + NO pairs: the non-trading way in and out of shares. */
function ConvertPopout({ m, b, reload, onClose }: { m: MarketView; b: Balances; reload: () => void; onClose: () => void }) {
  const { state, run } = useTx();
  const [amount, setAmount] = useState("10");
  const amt = parse(amount);
  const open = m.status === "open" && m.deadline > Date.now() / 1000;
  const market = m.address as Address;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node) && !(e.target as Element).closest?.(".trade__convert")) onClose(); };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [onClose]);
  const pairs = b.YES < b.NO ? b.YES : b.NO;
  const splitShort = !!amt && amt > b.USDC;
  const mergeShort = !!amt && amt > pairs;

  const split = () => run(`Converted ${amount} USDC into ${amount} YES + ${amount} NO.`, async (write) => {
    if (!amt || !m.contracts) return;
    if (b.allowance.USDC < amt) await write({ label: "Approve USDC", address: m.contracts.usdc, abi: erc20Abi, functionName: "approve", args: [market, amt] });
    await write({ label: "Convert USDC to YES + NO", address: market, abi: hardnessMarketAbi, functionName: "split", args: [amt] });
  }).then(reload);
  const merge = () => run(`Converted ${amount} YES + NO pairs into ${amount} USDC.`, (write) => write({ label: "Convert YES + NO to USDC", address: market, abi: hardnessMarketAbi, functionName: "merge", args: [amt!] }).then(() => {})).then(reload);

  return (
    <div className="popout" ref={ref} role="dialog" aria-label="Convert">
      <div className="popout__head">
        <b>Convert</b>
        <button type="button" className="linkish" onClick={onClose} aria-label="Close">✕</button>
      </div>
      <p className="tiny muted">
        1 USDC converts into 1 YES + 1 NO{open ? "" : " only while trading is open"}, and a YES + NO pair converts back into 1 USDC
        at any time. A pair is always worth 1 USDC, since exactly one side pays out.
      </p>
      <label className="field">
        <span>Amount</span>
        <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} />
      </label>
      <div className="shares__max tiny">
        Max: <button type="button" className="linkish" onClick={() => setAmount(raw(b.USDC))}>{fmt(b.USDC)} USDC</button>
        {pairs > 0n && <> · <button type="button" className="linkish" onClick={() => setAmount(raw(pairs))}>{fmt(pairs)} pairs</button></>}
      </div>
      <div className="shares__actions">
        <button className="chip" disabled={!amt || !open || splitShort || !!state.busy} onClick={split} title={splitShort ? "Not enough USDC" : undefined}>USDC → YES + NO</button>
        <button className="chip" disabled={!amt || mergeShort || !!state.busy} onClick={merge} title={mergeShort ? "Not enough YES + NO pairs" : undefined}>YES + NO → USDC</button>
      </div>
      <TxStatus s={state} />
    </div>
  );
}
