import {
  BaseError,
  ContractFunctionRevertedError,
  UserRejectedRequestError,
  encodeAbiParameters,
  keccak256,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { pointFromWords, type ChallengePoint, type CurveId } from "../lib/curves";
import { hardnessMarketAbi, poolManagerAbi, publicBreakRegistryAbi } from "./abi";
import { loadActivity, type Position, type PricePoint } from "./pool";
import { loadActivityFromSubgraph } from "./subgraph";

export type Status = "open" | "broken" | "held";

/** One market as the UI sees it, whether it comes from the chain or from sample data. */
export interface MarketView {
  key: string; // route id: lowercase address
  live: boolean;
  address: string;
  curve: CurveId;
  deadline: number;
  anchor: string; // address whose challenge (and submitProof) this market uses
  anchorKey?: string; // route id of the anchor, when it's in the list
  linked: boolean;
  seed: string; // blockhash the challenge was derived from
  price: number | null; // USDC per YES
  volume?: number; // USDC traded, all time
  trades?: number;
  history?: PricePoint[]; // price over time, oldest first
  historyProgress?: number; // 0..1 while past events are still being read
  status: Status;
  solvedAt: number;
  publicBreakAt: number;
  challenge: ChallengePoint | null;
  contracts?: { usdc: Address; yes: Address; no: Address; manager: Address; registry: Address };
  pool?: { id: Hex; usdcIs0: boolean; positions: Position[] };
}

/** Spot price of YES in USDC, read from the PoolManager's slot0 (StateLibrary layout, pools at slot 6). */
const poolIdOf = (key: readonly [Address, Address, number, number, Address]) =>
  keccak256(encodeAbiParameters([{ type: "address" }, { type: "address" }, { type: "uint24" }, { type: "int24" }, { type: "address" }], key));

async function readPrice(client: PublicClient, manager: Address, poolId: Hex, usdcIs0: boolean) {
  const slot = keccak256(encodeAbiParameters([{ type: "bytes32" }, { type: "uint256" }], [poolId, 6n]));
  const word = await client.readContract({ address: manager, abi: poolManagerAbi, functionName: "extsload", args: [slot] });
  const sqrtPriceX96 = BigInt(word) & ((1n << 160n) - 1n);
  if (sqrtPriceX96 === 0n) return null;
  const sqrt = Number(sqrtPriceX96) / 2 ** 96;
  const token1PerToken0 = sqrt * sqrt; // YES and USDC both have 6 decimals
  return usdcIs0 ? 1 / token1PerToken0 : token1PerToken0;
}

/** With `withActivity` false, skips trade history (volume, chart, LP positions) so the market can show right away. */
export async function loadLiveMarket(client: PublicClient, address: Address, fromBlock = 0n, subgraphUrl?: string, withActivity = true): Promise<MarketView> {
  const c = { address, abi: hardnessMarketAbi } as const;
  const [curve, deadline, anchor, seed, point, yes, no, usdc, manager, registry, solvedAt, yesWins, resolved, poolKey] =
    await client.multicall({
      allowFailure: false,
      contracts: [
        { ...c, functionName: "curve" },
        { ...c, functionName: "deadline" },
        { ...c, functionName: "anchor" },
        { ...c, functionName: "seed" },
        { ...c, functionName: "challengePoint" },
        { ...c, functionName: "yes" },
        { ...c, functionName: "no" },
        { ...c, functionName: "USDC" },
        { ...c, functionName: "MANAGER" },
        { ...c, functionName: "publicBreakRegistry" },
        { ...c, functionName: "challengeSolvedAt" },
        { ...c, functionName: "yesWins" },
        { ...c, functionName: "resolved" },
        { ...c, functionName: "poolKey" },
      ],
    });
  const curveId = Number(curve) as CurveId;
  const poolId = poolIdOf([poolKey.currency0, poolKey.currency1, poolKey.fee, poolKey.tickSpacing, poolKey.hooks]);
  const usdcIs0 = poolKey.currency0.toLowerCase() === usdc.toLowerCase();
  const [publicBreakAt, price, activity] = await Promise.all([
    client.readContract({ address: registry, abi: publicBreakRegistryAbi, functionName: "firstBreakAt", args: [curveId] }),
    readPrice(client, manager, poolId, usdcIs0),
    // The subgraph first, if there is one; the chain's own logs if it's missing, stale or wrong.
    // Either way this is a nice-to-have: if neither answers, the market still loads.
    !withActivity ? undefined : (subgraphUrl
      ? loadActivityFromSubgraph(client, subgraphUrl, address, manager, poolId, usdcIs0).catch((e) => {
          console.warn(`Subgraph skipped for ${address}: ${(e as Error).message}`);
          return loadActivity(client, address, manager, poolId, usdcIs0, fromBlock);
        })
      : loadActivity(client, address, manager, poolId, usdcIs0, fromBlock)
    ).catch(() => undefined),
  ]);
  return {
    key: address.toLowerCase(),
    live: true,
    address,
    curve: curveId,
    deadline: Number(deadline),
    anchor,
    anchorKey: anchor.toLowerCase(),
    linked: anchor.toLowerCase() !== address.toLowerCase(),
    seed,
    price,
    volume: activity?.volume,
    history: activity?.history,
    historyProgress: activity?.progress,
    trades: activity?.trades,
    status: yesWins ? "broken" : resolved ? "held" : "open",
    solvedAt: Number(solvedAt),
    publicBreakAt: Number(publicBreakAt),
    challenge: pointFromWords(curveId, point),
    contracts: { usdc, yes, no, manager, registry },
    pool: { id: poolId, usdcIs0, positions: activity?.positions ?? [] },
  };
}

const FRIENDLY: Record<string, string> = {
  Closed: "Trading is closed for this market.",
  PriceLimit: "The price moved past your slippage limit, or the pool can't fill this size. Try a smaller amount or a higher slippage limit.",
  InvalidOpening: "The contract rejected the proof: that scalar doesn't match the challenge.",
  ChallengeAlreadySolved: "Someone already solved this challenge.",
  OnlyAnchor: "Proofs go to the anchor market, not a linked one.",
  ProtocolFeeEnabled: "Uniswap has turned on a protocol fee for this trade direction, so the market blocks it. The opposite side may still work.",
  BreakAlreadyRecorded: "A public break is already recorded for this curve.",
  InvalidPublicBreak: "The registry rejected the proof: that scalar doesn't match the message and DST.",
  ERC20InsufficientBalance: "Your wallet doesn't hold enough of that token.",
  ERC20InsufficientAllowance: "The market isn't approved to spend that token yet.",
};

// Errors raised by other contracts mid-call (the YES/NO and USDC tokens), which the market's ABI can't decode.
const SELECTORS: Record<string, string> = {
  "0xe450d38c": "ERC20InsufficientBalance",
  "0xfb8f41b2": "ERC20InsufficientAllowance",
};

// Failures inside the network node itself (rate limits, missing history, outages), not the transaction.
const NODE_TROUBLE = /HTTP error|HTTP request failed|database error|failed to get storage|Archive requests|missing trie node|header not found|rate limit|too many requests|fetch failed|Failed to fetch/i;

/** Turn a viem error into one readable sentence. */
export function explain(err: unknown): string {
  const text = err instanceof Error ? `${err.message} ${(err as BaseError).details ?? ""}` : String(err);
  if (NODE_TROUBLE.test(text)) {
    return "The RPC node couldn't process this request. That's a problem with the node, not your transaction. Check your wallet's activity, then try again shortly.";
  }
  if (err instanceof BaseError) {
    if (err.walk((e) => e instanceof UserRejectedRequestError)) return "You cancelled the request in your wallet.";
    const revert = err.walk((e) => e instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null;
    const name = revert?.data?.errorName ?? (revert?.signature && SELECTORS[revert.signature]);
    if (name) return FRIENDLY[name] ?? `The contract reverted with ${name}.`;
    return err.shortMessage;
  }
  return err instanceof Error ? err.message : String(err);
}
