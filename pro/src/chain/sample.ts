// SAMPLE DATA. Used only with ?data=sample, to preview the interface where no Ethereum RPC is reachable.
// The market addresses and registry are the real Sepolia deployment's; every price, seed, volume, liquidity
// position and history point below is made up. Every page labels this mode.
import type { Address, Hex } from "viem";
import { deriveChallenge, type ChallengePoint, type CurveId } from "../lib/curves";
import type { Deployment } from "./config";
import type { MarketView } from "./market";
import { ticksForYes, type Position, type PricePoint } from "./pool";

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

const fakeHex = (seed: number, bytes: number) => {
  const r = rng(seed);
  let s = "0x";
  for (let i = 0; i < bytes; i++) s += Math.floor(r() * 256).toString(16).padStart(2, "0");
  return s;
};

/** Hourly prices over the last few weeks, ending at `end`. */
function history(seed: number, end: number, days = 24): PricePoint[] {
  const r = rng(seed);
  const now = Math.floor(Date.now() / 1000);
  const n = days * 6;
  const out: PricePoint[] = [];
  let v = end * (0.7 + r() * 0.8);
  for (let i = 0; i < n; i++) {
    // Trades are sparse: most 4-hour slots see none.
    if (r() < 0.55 && i < n - 1) continue;
    v = Math.min(0.6, Math.max(0.005, v + (r() - 0.5) * end * 0.22 + (end - v) * 0.1));
    out.push({ t: now - (n - i) * 4 * 3600, p: v });
  }
  out.push({ t: now - 1800, p: end });
  return out;
}

const PROFILE: Record<CurveId, { price: number; volume: number }> = {
  0: { price: 0.031, volume: 4_820 },
  1: { price: 0.024, volume: 2_310 },
  2: { price: 0.018, volume: 1_150 },
  3: { price: 0.064, volume: 3_940 },
  4: { price: 0.021, volume: 1_480 },
  5: { price: 0.016, volume: 620 },
};

const LP_A = "0x00000000000000000000000000000000000000a1" as Address;
const LP_B = "0x00000000000000000000000000000000000000b2" as Address;

function positions(price: number, volume: number): Position[] {
  const L = (x: number) => BigInt(Math.round(x * 1e6));
  const [bl, bu] = ticksForYes(0.005, 0.99, false);
  const [nl, nu] = ticksForYes(Math.max(0.005, price / 2), Math.min(0.99, price * 2), false);
  return [
    { owner: LP_A, lower: bl, upper: bu, liquidity: L(volume * 0.25) },
    { owner: LP_B, lower: nl, upper: nu, liquidity: L(volume * 0.6) },
  ];
}

/** Sample markets at the deployment's addresses, one per curve in deployment order. */
export function sampleViews(dep: Deployment): MarketView[] {
  const deadline = Math.floor(Date.UTC(2026, 11, 14, 0, 0, 0) / 1000);
  return dep.markets.map((address, i) => {
    const curve = (i % 6) as CurveId;
    const { price, volume } = PROFILE[curve];
    const seed = fakeHex(900 + i * 13, 32);
    let challenge: ChallengePoint | null = null;
    try { challenge = deriveChallenge(address, curve, seed); } catch { /* malformed sample data */ }
    return {
      key: address.toLowerCase(),
      live: false,
      address,
      curve,
      deadline,
      anchor: address,
      anchorKey: address.toLowerCase(),
      linked: false,
      seed,
      price,
      volume,
      trades: Math.round(volume / 60),
      history: history(42 + i, price),
      historyProgress: 1,
      status: "open",
      solvedAt: 0,
      publicBreakAt: 0,
      challenge,
      contracts: {
        usdc: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
        yes: fakeHex(300 + i, 20) as Address,
        no: fakeHex(400 + i, 20) as Address,
        manager: "0xE03A1074c86CFeDd5C142C4F04F1a1536e203543",
        registry: dep.registry,
      },
      pool: { id: fakeHex(500 + i, 32) as Hex, usdcIs0: false, positions: positions(price, volume) },
    };
  });
}
