// DEMO DATA. No Hardnessmarket markets are deployed yet; every address, block
// hash and price below is made up so the interface has something to show.
import type { CurveId } from "./curves";

export interface Market {
  id: string;
  address: string;
  curve: CurveId;
  deadline: number; // unix seconds
  blockhash: string; // seed block hash used for the challenge
  anchor?: string; // id of the market whose challenge this one reuses
  yesPrice: number; // USDC per YES, 0..1
  volume: number; // USDC
  history: number[];
}

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

function history(seed: number, end: number, n = 40): number[] {
  const r = rng(seed);
  const out: number[] = [];
  let v = end * (0.6 + r() * 0.8);
  for (let i = 0; i < n; i++) {
    v = Math.min(0.97, Math.max(0.01, v + (r() - 0.5) * end * 0.25 + (end - v) * 0.08));
    out.push(v);
  }
  out[n - 1] = end;
  return out;
}

const fakeHex = (seed: number, bytes: number) => {
  const r = rng(seed);
  let s = "0x";
  for (let i = 0; i < bytes; i++) s += Math.floor(r() * 256).toString(16).padStart(2, "0");
  return s;
};

// Hook addresses must end in ...2a80 (uint160(address) & 0x3fff == 0x2a80).
const hookAddr = (seed: number) => fakeHex(seed, 18) + "2a80";

// Quarterly expiries: the last day of each quarter, starting with the current one.
function quarterEnds(count: number): number[] {
  const now = new Date();
  const y = now.getUTCFullYear(), q = Math.floor(now.getUTCMonth() / 3);
  // Day 0 of a month is the last day of the month before; Date.UTC rolls months past 11 into later years.
  return Array.from({ length: count }, (_, i) => Math.floor(Date.UTC(y, (q + 1 + i) * 3, 0, 23, 59, 59) / 1000));
}

// Per curve: odds for the nearest quarter, how fast they rise with time, and traded volume.
const PROFILE: { curve: CurveId; slug: string; base: number; growth: number; volume: number }[] = [
  { curve: 0, slug: "k1", base: 0.02, growth: 0.012, volume: 180_000 },
  { curve: 1, slug: "p256", base: 0.025, growth: 0.014, volume: 60_000 },
  { curve: 2, slug: "bls1", base: 0.02, growth: 0.011, volume: 32_000 },
  { curve: 3, slug: "bn254", base: 0.06, growth: 0.03, volume: 41_000 },
  { curve: 4, slug: "ed", base: 0.022, growth: 0.013, volume: 38_000 },
  { curve: 5, slug: "bls2", base: 0.018, growth: 0.011, volume: 9_000 },
];

const QUARTERS = quarterEnds(8);
const quarterId = (slug: string, t: number) => {
  const d = new Date(t * 1000);
  return `${slug}-${d.getUTCFullYear()}q${Math.floor(d.getUTCMonth() / 3) + 1}`;
};

const raw: Omit<Market, "history" | "address" | "blockhash">[] = PROFILE.flatMap((c) =>
  QUARTERS.map((deadline, i) => {
    return {
      id: quarterId(c.slug, deadline),
      curve: c.curve,
      deadline,
      yesPrice: Math.min(0.9, Math.round((c.base + c.growth * i) * 100) / 100),
      volume: Math.round(c.volume / (1 + i * 0.6)),
      // Every later quarter reuses the first quarter's challenge, like linked markets would.
      anchor: i === 0 ? undefined : quarterId(c.slug, QUARTERS[0]),
    };
  }),
);

export const MARKETS: Market[] = raw.map((m, i) => ({
  ...m,
  address: hookAddr(100 + i * 7),
  blockhash: fakeHex(900 + i * 13, 32),
  history: history(42 + i, m.yesPrice),
}));

// Linked markets share their anchor's challenge seed.
for (const m of MARKETS) {
  if (m.anchor) {
    const a = MARKETS.find((x) => x.id === m.anchor)!;
    m.blockhash = a.blockhash;
  }
}

export const marketById = (id: string) => MARKETS.find((m) => m.id === id);

/** The market whose challenge this one uses (itself unless linked). */
export const anchorOf = (m: Market) => (m.anchor ? marketById(m.anchor)! : m);
