import { useMemo, useState } from "react";
import type { MarketView } from "../chain/market";
import { curveById, FAMILY_LABEL } from "../lib/curves";
import { dateUtc, pct, timeLeft, usd } from "../lib/format";
import { poolValue } from "./Liquidity";
import { Skeleton, SortHeader, StatusTag, useNow } from "./ui";

export type SortKey = "assumption" | "deadline" | "p" | "liquidity" | "volume" | "status";

const statusRank = (m: MarketView) => (m.status === "open" ? 0 : m.status === "broken" ? 1 : 2);

export function sortMarkets(ms: MarketView[], key: SortKey, dir: 1 | -1) {
  const val = (m: MarketView): number | string => {
    switch (key) {
      case "assumption": return curveById(m.curve).name;
      case "deadline": return m.deadline;
      case "p": return m.price ?? -1;
      case "liquidity": return poolValue(m)?.value ?? -1;
      case "volume": return m.volume ?? -1;
      case "status": return statusRank(m);
    }
  };
  return [...ms].sort((a, b) => {
    const x = val(a), y = val(b);
    const c = typeof x === "string" ? x.localeCompare(y as string) : x - (y as number);
    return c * dir || a.curve - b.curve || a.deadline - b.deadline;
  });
}

export function MarketsTable({ markets, compact, loading }: { markets: MarketView[]; compact?: boolean; loading?: boolean }) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "assumption", dir: 1 });
  const now = useNow();
  const rows = useMemo(() => (compact ? markets : sortMarkets(markets, sort.key, sort.dir)), [markets, sort, compact]);
  const go = (m: MarketView) => { location.hash = `#/market/${m.key}`; };
  const th = (k: SortKey, label: string, num?: boolean) =>
    compact ? <th className={num ? "num" : undefined}>{label}</th> : <SortHeader k={k} label={label} sort={sort} setSort={setSort} num={num} />;

  if (loading) {
    return (
      <table className="data markets" aria-busy="true">
        <tbody>
          {Array.from({ length: 6 }, (_, i) => (
            <tr key={i}><td><Skeleton w="9em" /></td><td className="num"><Skeleton w="3em" /></td><td className="num"><Skeleton w="5em" /></td></tr>
          ))}
        </tbody>
      </table>
    );
  }
  if (!markets.length) return <p className="empty">No markets match.</p>;

  return (
    <div className="table-wrap">
      <table className="data markets">
        <thead>
          <tr>
            {th("assumption", "Assumption")}
            {!compact && <th>Challenge</th>}
            {th("deadline", "Deadline")}
            {th("p", "P(break)", true)}
            {th("liquidity", "Liquidity", true)}
            {!compact && th("volume", "Volume", true)}
            {!compact && th("status", "Status")}
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => {
            const c = curveById(m.curve);
            const pool = poolValue(m);
            const historyPending = m.historyProgress === undefined && m.live;
            return (
              <tr key={m.key} className="is-link" onClick={() => go(m)}>
                <td data-col="assumption">
                  <a className="cell-title" href={`#/market/${m.key}`} onClick={(e) => e.stopPropagation()}>{compact ? c.name : `${c.name} discrete log`}</a>
                  <span className="cell-sub">{compact ? c.usedBy : `${FAMILY_LABEL[c.family]} · ${c.usedBy}`}</span>
                </td>
                {!compact && (
                  <td data-col="challenge" className="small muted">
                    ECDLP · RFC 9380 point{m.linked && <span className="cell-sub">Linked to anchor</span>}
                  </td>
                )}
                <td data-col="deadline" className="nowrap">
                  {dateUtc(m.deadline)}
                  {!compact && <span className="cell-sub">{m.deadline > now ? `in ${timeLeft(m.deadline, now)}` : "passed"}</span>}
                </td>
                <td data-col="p" className="num">
                  <span className="pbar">
                    <span className="pbar__track" aria-hidden><span className="pbar__fill" style={{ width: `${Math.min(100, (m.price ?? 0) * 100)}%` }} /></span>
                    <b style={{ fontWeight: 500 }}>{m.price === null ? "—" : pct(m.price)}</b>
                  </span>
                </td>
                <td data-col="liquidity" className="num">{pool ? usd(pool.value) : historyPending ? <Skeleton w="3.5em" /> : "—"}</td>
                {!compact && <td data-col="volume" className="num">{m.volume !== undefined ? usd(m.volume) : historyPending ? <Skeleton w="3.5em" /> : "—"}</td>}
                {!compact && <td data-col="status"><StatusTag m={m} /></td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Totals across markets for the summary figures. */
export function totals(ms: MarketView[]) {
  let liquidity = 0, volume = 0, haveLiq = false, haveVol = false;
  for (const m of ms) {
    const p = poolValue(m);
    if (p) { liquidity += p.value; haveLiq = true; }
    if (m.volume !== undefined) { volume += m.volume; haveVol = true; }
  }
  const open = ms.filter((m) => m.status === "open" && m.deadline > Date.now() / 1000).length;
  const curves = new Set(ms.map((m) => m.curve)).size;
  return { liquidity: haveLiq ? liquidity : null, volume: haveVol ? volume : null, open, curves };
}
