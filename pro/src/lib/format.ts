/** Number and date formatting. Dates are UTC throughout: block timestamps are UTC. */

export const pct = (p: number, digits?: number) => {
  const v = p * 100;
  const d = digits ?? (v < 10 ? 1 : 0);
  return `${v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}%`;
};

export const usdc = (n: number, digits = 2) => n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

export const usd = (n: number) => {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toLocaleString("en-US", { maximumFractionDigits: 2 })}M`;
  if (n >= 10_000) return `$${(n / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })}k`;
  return `$${n.toLocaleString("en-US", { maximumFractionDigits: n < 100 ? 2 : 0 })}`;
};

export const shortHex = (h: string, n = 4) => (h.length <= n * 2 + 4 ? h : `${h.slice(0, n + 2)}…${h.slice(-n)}`);

export const dateUtc = (t: number) =>
  new Date(t * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export const dateTimeUtc = (t: number) => {
  const d = new Date(t * 1000);
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", timeZone: "UTC" });
  return `${dateUtc(t)}, ${time} UTC`;
};

/** "6d 4h", "3h 12m", "closed" */
export function timeLeft(deadline: number, now = Date.now() / 1000) {
  let s = Math.floor(deadline - now);
  if (s <= 0) return "closed";
  const d = Math.floor(s / 86400); s %= 86400;
  const h = Math.floor(s / 3600); s %= 3600;
  const m = Math.floor(s / 60);
  if (d >= 60) return `${Math.round(d / 30.4)}mo`;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}
