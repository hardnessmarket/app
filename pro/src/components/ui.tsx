import { useEffect, useState, type ReactNode } from "react";
import { useApp } from "../chain/AppData";
import type { MarketView } from "../chain/market";
import { shortHex } from "../lib/format";

export function useNow(ms = 30_000) {
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() / 1000), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** The chain's block explorer, or undefined on a local test chain. */
export function useExplorer(): string | undefined {
  const { chain } = useApp();
  const local = /localhost|127\.0\.0\.1/.test(chain?.rpcUrls.default.http[0] ?? "");
  if (local) return undefined;
  return chain?.blockExplorers?.default.url ?? "https://sepolia.etherscan.io";
}

export function CopyButton({ text, what = "value" }: { text: string; what?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={`copy ${done ? "copy--done" : ""}`}
      aria-label={done ? "Copied" : `Copy ${what}`}
      title={done ? "Copied" : `Copy ${what}`}
      onClick={() => {
        navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        }, () => {});
      }}
    >
      {done ? (
        <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
      ) : (
        <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden>
          <rect x="5.5" y="5.5" width="8" height="8" fill="none" stroke="currentColor" strokeWidth="1.2" />
          <path d="M10.5 3.5v-1h-8v8h1" fill="none" stroke="currentColor" strokeWidth="1.2" />
        </svg>
      )}
    </button>
  );
}

/** A hex value in full (or shortened), with a copy button and an optional explorer link. */
export function Hex({ value, short, kind, what }: { value: string; short?: boolean; kind?: "address" | "block" | "tx"; what?: string }) {
  const explorer = useExplorer();
  const link = kind && explorer && /^0x[0-9a-f]+$/i.test(value) ? `${explorer}/${kind}/${value}` : undefined;
  return (
    <span className={`hex ${short ? "hex--short" : ""}`}>
      <code title={short ? value : undefined}>{short ? shortHex(value, 6) : value}</code>
      <CopyButton text={value} what={what ?? kind ?? "value"} />
      {link && <a className="ext" href={link} target="_blank" rel="noreferrer" aria-label="View on Etherscan">Etherscan ↗</a>}
    </span>
  );
}

export function StatusTag({ m }: { m: MarketView }) {
  const now = useNow();
  if (m.status === "broken") return <span className="tag tag--bad">Resolved YES</span>;
  if (m.status === "held") return <span className="tag">Resolved NO</span>;
  if (m.deadline <= now) return <span className="tag">Closed</span>;
  return <span className="tag tag--accent"><span className="dot" />Open</span>;
}

export function Figure({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div className="figure">
      <span className="label figure__label">{label}</span>
      <div className="figure__value">{value}</div>
      {note && <div className="figure__note">{note}</div>}
    </div>
  );
}

export const Skeleton = ({ w = "4em" }: { w?: string }) => <span className="skeleton" style={{ width: w }} aria-label="Loading" />;

/** Code with a small header bar (language and a copy button). Comments in `//` lines are dimmed. */
export function Code({ code, lang }: { code: string; lang?: string }) {
  const lines = code.split("\n");
  return (
    <div className="code-block">
      {lang && (
        <div className="code-block__bar">
          <span>{lang}</span>
          <CopyButton text={code} what="code" />
        </div>
      )}
      <pre className="code">
        {lines.map((l, i) => {
          const c = l.indexOf("//");
          const hash = lang === "bash" ? l.indexOf("#") : -1;
          const at = c >= 0 ? c : hash >= 0 && /^\s*#/.test(l) ? hash : -1;
          return (
            <span key={i}>
              {at >= 0 ? <>{l.slice(0, at)}<span className="c">{l.slice(at)}</span></> : l}
              {i < lines.length - 1 ? "\n" : ""}
            </span>
          );
        })}
      </pre>
    </div>
  );
}

/** Sortable column header. */
export function SortHeader<K extends string>({ k, label, sort, setSort, num }: { k: K; label: string; sort: { key: K; dir: 1 | -1 }; setSort: (s: { key: K; dir: 1 | -1 }) => void; num?: boolean }) {
  const on = sort.key === k;
  return (
    <th className={num ? "num" : undefined} aria-sort={on ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
      <button
        type="button"
        className="sort"
        aria-sort={on ? (sort.dir === 1 ? "ascending" : "descending") : undefined}
        onClick={() => setSort({ key: k, dir: on ? (-sort.dir as 1 | -1) : num ? -1 : 1 })}
      >
        {label}
        <span className="sort__arrow" aria-hidden>{on ? (sort.dir === 1 ? "↑" : "↓") : ""}</span>
      </button>
    </th>
  );
}

export function BrandMark({ className }: { className?: string }) {
  // A point on a curve, inside a square: the challenge, framed.
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <rect x="1" y="1" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M4 18 C 9 18, 9 6, 13 6 S 17 14, 20 14" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="13" cy="6" r="2.2" fill="currentColor" />
    </svg>
  );
}
