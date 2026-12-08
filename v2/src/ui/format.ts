// Number, date and hex formatting shared across pages.

/** Implied probability, one decimal under 10% so small numbers stay readable. */
export const prob = (p: number | null | undefined) =>
  p === null || p === undefined ? "—" : `${(p * 100).toLocaleString("en-US", { maximumFractionDigits: p < 0.1 ? 1 : 0 })}%`;

export const usd = (n: number | null | undefined, compact = false) => {
  if (n === null || n === undefined) return "—";
  if (compact && n >= 1000) return "$" + n.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 });
  return n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n < 100 ? 2 : 0 });
};

export const num = (n: number, digits = 2) => n.toLocaleString("en-US", { maximumFractionDigits: digits });

export const shortHex = (h: string, n = 4) => (h.length <= n * 2 + 4 ? h : `${h.slice(0, n + 2)}…${h.slice(-n)}`);

export const date = (t: number) =>
  new Date(t * 1000).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });

/** ISO-style date, e.g. 2026-12-14. */
export const isoDate = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);

/** The deadline to the second, in UTC. */
export const exactUtc = (t: number) => new Date(t * 1000).toISOString().replace("T", " ").replace(/\.\d+Z$/, " UTC");

/** Time left, coarse: "6d 4h", "3h 12m", "closed". */
export function timeLeft(deadline: number, now = Date.now() / 1000) {
  let s = Math.floor(deadline - now);
  if (s <= 0) return "Closed";
  const d = Math.floor(s / 86400); s %= 86400;
  const h = Math.floor(s / 3600); s %= 3600;
  const m = Math.floor(s / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}
