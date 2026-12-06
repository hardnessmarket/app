import { useCallback, useEffect, useRef, useState } from "react";
import type { Address } from "viem";
import { erc20Abi } from "../chain/abi";
import { useApp, type Wallet } from "../chain/AppData";
import type { MarketView } from "../chain/market";
import { amountsForLiquidity, sqrtForYes } from "../chain/pool";
import { curveById } from "../curves";
import { CopyIcon, pct, shortHex, usd } from "./bits";

interface Holding { m: MarketView; yes: number; no: number; lpUsdc: number; lpYes: number; value: number }

const shortDate = (t: number) => new Date(t * 1000).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
const amount = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: n >= 1000 ? 0 : 2 });

/** What each share is worth now: the market price while open, 1 or 0 once resolved. */
function shareValues(m: MarketView) {
  if (m.status === "cracked") return { yes: 1, no: 0 };
  if (m.status === "held") return { yes: 0, no: 1 };
  const p = m.price ?? 0;
  return { yes: p, no: 1 - p };
}

/** USDC, plus YES, NO and provided liquidity in every live market, for one wallet. */
function useHoldings(wallet: Wallet | undefined, open: boolean) {
  const { publicClient, markets } = useApp();
  const [data, setData] = useState<{ usdc: number; holdings: Holding[] }>();
  const load = useCallback(async () => {
    const live = markets.filter((m) => m.live && m.contracts);
    if (!wallet || !publicClient || !live.length) return setData(undefined);
    const of = (token: Address) => ({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [wallet.address] }) as const;
    const r = await publicClient.multicall({
      allowFailure: false,
      contracts: [of(live[0].contracts!.usdc), ...live.flatMap((m) => [of(m.contracts!.yes), of(m.contracts!.no)])],
    });
    const holdings = live.flatMap((m, i) => {
      const yes = Number(r[1 + i * 2]) / 1e6, no = Number(r[2 + i * 2]) / 1e6;
      let lpUsdc = 0, lpYes = 0;
      const mine = m.pool?.positions.filter((p) => p.owner.toLowerCase() === wallet.address.toLowerCase()) ?? [];
      if (mine.length && m.price !== null) {
        for (const p of mine) {
          const a = amountsForLiquidity(p.liquidity, p.lower, p.upper, sqrtForYes(m.price, m.pool!.usdcIs0));
          lpUsdc += m.pool!.usdcIs0 ? a.amount0 : a.amount1;
          lpYes += m.pool!.usdcIs0 ? a.amount1 : a.amount0;
        }
      }
      if (yes < 0.005 && no < 0.005 && !mine.length) return [];
      const v = shareValues(m);
      return [{ m, yes, no, lpUsdc, lpYes, value: yes * v.yes + no * v.no + lpUsdc + lpYes * v.yes }];
    });
    holdings.sort((a, b) => a.m.curve - b.m.curve || a.m.deadline - b.m.deadline);
    setData({ usdc: Number(r[0]) / 1e6, holdings });
  }, [wallet, publicClient, markets]);
  // Markets refresh every 15s; reload alongside them, and right away when the menu opens.
  useEffect(() => { if (open) load(); }, [open, load]);
  return data;
}

export function WalletMenu({ wallet }: { wallet: Wallet }) {
  const { disconnect } = useApp();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const data = useHoldings(wallet, open);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);
  // Close after following a link to a market.
  useEffect(() => {
    const onHash = () => setOpen(false);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const total = data ? data.usdc + data.holdings.reduce((s, h) => s + h.value, 0) : null;
  return (
    <div className="wmenu" ref={box}>
      <button className="chip chip--wallet" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(!open)}>
        {wallet.kind === "dev" ? "🧪 " : "🟢 "}{shortHex(wallet.address, 4)} <span aria-hidden>▾</span>
      </button>
      {open && (
        <div className="wmenu__panel" role="dialog" aria-label="Your balances">
          <div className="wmenu__head">
            <span className="hexline"><code>{wallet.address}</code><CopyIcon text={wallet.address} what="address" /></span>
            {total !== null && <div className="wmenu__total"><span className="tiny muted">Total value</span><b>{usd(total)}</b></div>}
          </div>
          {!data ? (
            <p className="small muted">Reading balances…</p>
          ) : (
            <>
              <div className="wmenu__row wmenu__row--usdc"><span>💵 USDC</span><b>{amount(data.usdc)}</b></div>
              {data.holdings.length === 0 ? (
                <p className="small muted">No shares or liquidity in any market yet.</p>
              ) : (
                <ul className="wmenu__list">
                  {data.holdings.map((h) => {
                    const c = curveById(h.m.curve);
                    const done = h.m.status !== "open";
                    return (
                      <li key={h.m.key}>
                        <a className="wmenu__market" href={`#/market/${h.m.key}`}>
                          <span className="wmenu__name">
                            {c.emoji} {c.short} · {shortDate(h.m.deadline)}
                            {done ? <span className={`wmenu__tag wmenu__tag--${h.m.status}`}>{h.m.status === "cracked" ? "YES won" : "NO won"}</span>
                              : <span className="tiny muted"> {h.m.price === null ? "" : pct(h.m.price)}</span>}
                          </span>
                          <b>{usd(h.value)}</b>
                        </a>
                        <div className="wmenu__shares tiny">
                          {h.yes >= 0.005 && <span>💥 {amount(h.yes)} YES</span>}
                          {h.no >= 0.005 && <span>🛡️ {amount(h.no)} NO</span>}
                          {(h.lpUsdc > 0 || h.lpYes > 0) && <span>💧 liquidity: {amount(h.lpUsdc)} USDC + {amount(h.lpYes)} YES</span>}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="tiny muted">Open markets value shares at the current odds. Resolved ones value winning shares at 1 USDC.</p>
            </>
          )}
          <button className="chip wmenu__disconnect" onClick={() => { setOpen(false); disconnect(); }}>Disconnect</button>
        </div>
      )}
    </div>
  );
}
