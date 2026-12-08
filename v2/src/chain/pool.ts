// Pool state the contracts don't expose directly: trade volume (from the market's Trade
// events), every provider's liquidity positions (from the PoolManager's ModifyLiquidity
// events) and price history (from its Initialize and Swap events), plus the Uniswap v3/v4
// range math to turn positions into reserves and depth.
//
// Reading events has to scale to markets that run for years on public nodes, so:
// - Logs are read in block windows that shrink when the node refuses a range and grow back
//   when it accepts, several at a time. A long first scan runs in the background while the
//   page shows what has loaded so far; `progress` says how far along it is.
// - Volume and liquidity need every event (the contracts keep no totals), but price history
//   is thinned as it ages: every trading block for 2 days, hourly for 30 days, daily after.
// - Block times come from a few sampled blocks per window, interpolated, instead of one
//   request per block.
// - History older than CONFIRMATIONS blocks is "settled" and saved in localStorage, so
//   returning visitors only read new blocks. Newer blocks are re-read every refresh, so a
//   chain reorganization can't leave stale events behind.
import { getAddress, parseAbiItem, type Address, type Hex, type PublicClient } from "viem";

const tradeEvent = parseAbiItem("event Trade(address indexed trader, uint8 side, address indexed recipient, uint256 input, uint256 output)");
const initEvent = parseAbiItem(
  "event Initialize(bytes32 indexed id, address indexed currency0, address indexed currency1, uint24 fee, int24 tickSpacing, address hooks, uint160 sqrtPriceX96, int24 tick)",
);
const swapEvent = parseAbiItem(
  "event Swap(bytes32 indexed id, address indexed sender, int128 amount0, int128 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick, uint24 fee)",
);
const modifyEvent = parseAbiItem(
  "event ModifyLiquidity(bytes32 indexed id, address indexed sender, int24 tickLower, int24 tickUpper, int256 liquidityDelta, bytes32 salt)",
);

/** One provider's liquidity in one tick range. The market owns every position in the PoolManager's eyes;
 * it sets each position's salt to the provider's address to keep them apart. */
export interface Position { owner: Address; lower: number; upper: number; liquidity: bigint }

/** The YES price (USDC per YES) at some time. */
export interface PricePoint { t: number; p: number } // unix seconds, 0..1

export interface Activity {
  volume: number; // USDC that changed hands in trades
  trades: number;
  positions: Position[]; // every provider's open ranges
  history: PricePoint[]; // opening price, then prices after trades, thinned as they age
  progress: number; // share of the deployment's blocks read so far, 0..1
}

// ---- Tuning ----
export const SCAN = {
  confirmations: 64n, // blocks newer than this are re-read every refresh
  window: { start: 10_000n, min: 50n, max: 100_000n },
  budgetMs: 1500, // how long a refresh waits for a catch-up scan before showing what it has
  parallel: 4, // windows read at once
  timeSamples: 24, // blocks fetched per window to estimate the others' times
  timeRefine: 1000, // most extra blocks per window where the clock doesn't keep the usual pace
  timeTolerance: 60, // seconds of drift from the usual pace before refining
};

/** Running totals over a range of blocks. */
export interface Tally { volume: bigint; trades: number; ranges: Map<string, bigint>; history: PricePoint[] }
interface Settled extends Tally { scanned: bigint; scannedHash?: Hex }

export const emptyTally = (): Tally => ({ volume: 0n, trades: 0, ranges: new Map(), history: [] });
const cloneTally = (t: Tally): Tally => ({ volume: t.volume, trades: t.trades, ranges: new Map(t.ranges), history: [...t.history] });

const settledState = new Map<string, Settled>();
const restoring = new Map<string, Promise<void>>();
const blockTimes = new Map<string, number>(); // `${chainId}:${block}`

/** YES price from the pool's sqrtPriceX96. Both tokens have 6 decimals. */
export function yesFromSqrtX96(sqrtX96: bigint, usdcIs0: boolean) {
  const sqrt = Number(sqrtX96) / 2 ** 96;
  const token1PerToken0 = sqrt * sqrt;
  return usdcIs0 ? 1 / token1PerToken0 : token1PerToken0;
}

// ---- Thinning ----

const HOUR = 3600, DAY = 86400;

/** Keep the last price in each bucket: every point for 2 days, hourly to 30 days, daily beyond. */
export function thin(history: PricePoint[], now: number): PricePoint[] {
  const out: PricePoint[] = [];
  let lastBucket = "";
  for (const h of history) {
    const age = now - h.t;
    const bucket = age <= 2 * DAY ? `t${h.t}` : age <= 30 * DAY ? `h${Math.floor(h.t / HOUR)}` : `d${Math.floor(h.t / DAY)}`;
    // Points arrive oldest first, so a repeated bucket means a later price in the same bucket.
    if (bucket === lastBucket) out[out.length - 1] = h;
    else out.push(h);
    lastBucket = bucket;
  }
  // The very first point is the opening price; keep it even if its bucket was overwritten.
  if (history.length && out[0] !== history[0] && out[0].t !== history[0].t) out.unshift(history[0]);
  return out;
}

// ---- Block times ----

async function mapLimit<T, R>(items: T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i]); }
  }));
  return out;
}

/**
 * Times for the given blocks, without fetching every one. Fetches up to SCAN.timeSamples blocks
 * spread across them (plus the window's ends) and interpolates the rest. Where two neighbouring
 * samples don't fit the usual block rate (the clock jumped, as on a local test chain, or the
 * chain stalled), it fetches a block between them and checks again, up to SCAN.timeRefine extra
 * blocks per window. On Ethereum, with a block every 12 seconds, that refinement rarely runs and
 * estimates are off by seconds.
 */
async function timesFor(client: PublicClient, blocks: bigint[], from: bigint, to: bigint) {
  const chain = client.chain?.id ?? 0;
  const k = (b: bigint) => `${chain}:${b}`;
  const fetch = (bs: bigint[]) =>
    mapLimit(bs.filter((b) => !blockTimes.has(k(b))), 6, async (b) => blockTimes.set(k(b), Number((await client.getBlock({ blockNumber: b })).timestamp)));
  const sort = (xs: bigint[]) => [...new Set(xs)].sort((x, y) => (x < y ? -1 : 1));
  const unique = sort(blocks);
  let anchors: bigint[];
  if (unique.length <= SCAN.timeSamples) anchors = unique;
  else {
    const step = Math.ceil(unique.length / SCAN.timeSamples);
    anchors = sort([from, ...unique.filter((_, i) => i % step === 0), unique[unique.length - 1], to]);
  }
  await fetch(anchors);

  // Refine where the samples disagree with the typical rate.
  for (let extra = 0; extra < SCAN.timeRefine;) {
    const rates = anchors.slice(1).map((b, i) => (blockTimes.get(k(b))! - blockTimes.get(k(anchors[i]))!) / Number(b - anchors[i]));
    const typical = [...rates].sort((x, y) => x - y)[rates.length >> 1] ?? 12;
    const splits: bigint[] = [];
    for (let i = 1; i < anchors.length && extra + splits.length < SCAN.timeRefine; i++) {
      const b0 = anchors[i - 1], b1 = anchors[i];
      const off = Math.abs(blockTimes.get(k(b1))! - blockTimes.get(k(b0))! - typical * Number(b1 - b0));
      if (off <= SCAN.timeTolerance) continue;
      const inside = unique.filter((b) => b > b0 && b < b1 && !blockTimes.has(k(b)));
      if (inside.length) splits.push(inside[inside.length >> 1]);
    }
    if (!splits.length) break;
    await fetch(splits);
    extra += splits.length;
    anchors = sort([...anchors, ...splits]);
  }

  const known = anchors.map((b) => [b, blockTimes.get(k(b))!] as const);
  return (b: bigint) => {
    const exact = blockTimes.get(k(b));
    if (exact !== undefined) return exact;
    // Binary search for the samples on either side, then interpolate.
    let lo = 0, hi = known.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (known[mid][0] <= b) lo = mid; else hi = mid; }
    const [b0, t0] = known[lo], [b1, t1] = known[hi];
    if (b1 === b0) return t0;
    return Math.round(t0 + ((t1 - t0) * Number(b - b0)) / Number(b1 - b0));
  };
}

// ---- Scanning ----

/** Reads and folds one block range into a tally. */
async function scanRange(
  client: PublicClient, t: Tally, market: Address, manager: Address, poolId: Hex, usdcIs0: boolean, from: bigint, to: bigint,
) {
  const [trades, mods, inits, swaps] = await Promise.all([
    client.getLogs({ address: market, event: tradeEvent, fromBlock: from, toBlock: to }),
    client.getLogs({ address: manager, event: modifyEvent, args: { id: poolId }, fromBlock: from, toBlock: to }),
    client.getLogs({ address: manager, event: initEvent, args: { id: poolId }, fromBlock: from, toBlock: to }),
    client.getLogs({ address: manager, event: swapEvent, args: { id: poolId }, fromBlock: from, toBlock: to }),
  ]);
  // Price: the opening price, then the last price in each block that had a swap.
  const priced = [...inits, ...swaps].sort((a, b) => Number(a.blockNumber - b.blockNumber) || a.logIndex - b.logIndex);
  if (priced.length) {
    const timeOf = await timesFor(client, priced.map((l) => l.blockNumber), from, to);
    let lastBlock = -1n;
    for (const l of priced) {
      const p = yesFromSqrtX96((l.args as { sqrtPriceX96: bigint }).sqrtPriceX96, usdcIs0);
      if (l.blockNumber === lastBlock) t.history[t.history.length - 1].p = p;
      else t.history.push({ t: timeOf(l.blockNumber), p });
      lastBlock = l.blockNumber;
    }
  }
  for (const x of trades) {
    const { side, input, output } = x.args as { side: number; input: bigint; output: bigint };
    // USDC side of each trade. BuyNo pays `input` USDC and gets `output` back as a rebate.
    t.volume += side === 0 ? input : side === 2 ? input - output : output;
    t.trades++;
  }
  for (const m of mods) {
    const { tickLower, tickUpper, liquidityDelta, salt } = m.args as { tickLower: number; tickUpper: number; liquidityDelta: bigint; salt: Hex };
    const k = rangeKey(salt, tickLower, tickUpper);
    t.ranges.set(k, (t.ranges.get(k) ?? 0n) + liquidityDelta);
  }
}

/** What each node accepts: the window size to use, whether the node has accepted it yet, and the smallest size it has refused. */
interface NodeLimits { size: bigint; proven: boolean; ceiling: bigint }
const limitsFor = new Map<string, NodeLimits>();

function limits(client: PublicClient): NodeLimits {
  const node = (client.transport as { url?: string }).url ?? String(client.chain?.id);
  let l = limitsFor.get(node);
  if (!l) limitsFor.set(node, (l = { size: SCAN.window.start, proven: false, ceiling: SCAN.window.max + 1n }));
  return l;
}

/**
 * Scans [from, to] in windows the node accepts, `SCAN.parallel` windows at a time, folding
 * them into `t` in block order. A refused window halves the size and caps future growth
 * below it; accepted rounds double it up to that cap. Calls `onProgress` after each round.
 * Throws only if the node refuses even the smallest window.
 */
export async function scanWindows(
  client: PublicClient, t: Tally, args: [Address, Address, Hex, boolean], from: bigint, to: bigint,
  onProgress?: (done: bigint) => void | Promise<void>,
) {
  const l = limits(client);
  let done = from - 1n;
  while (done < to) {
    const size = l.size;
    // Try an untested size on one window first: a refusal costs a few requests, not a round of them.
    // (viem also retries each failed request, which multiplies the cost of a refused round.)
    const parallel = l.proven ? SCAN.parallel : 1;
    const ranges: [bigint, bigint][] = [];
    for (let s = done + 1n; s <= to && ranges.length < parallel; s += size) ranges.push([s, s + size - 1n < to ? s + size - 1n : to]);
    const results = await Promise.allSettled(ranges.map(async ([a, b]) => {
      const scratch = emptyTally();
      await scanRange(client, scratch, ...args, a, b);
      return scratch;
    }));
    // Fold the windows that succeeded, in order, up to the first failure.
    let failed = false;
    for (let i = 0; i < results.length; i++) {
      const r = results[i];
      if (r.status === "rejected") { failed = true; break; }
      addTally(t, r.value);
      done = ranges[i][1];
    }
    if (failed) {
      if (size <= SCAN.window.min) throw new Error("The node refused even small log queries.");
      l.ceiling = size < l.ceiling ? size : l.ceiling;
      const half = size / 2n;
      l.size = half > SCAN.window.min ? half : SCAN.window.min;
      l.proven = false;
    } else if (size * 2n < l.ceiling && size * 2n <= SCAN.window.max) {
      l.size = size * 2n;
      l.proven = false;
    } else {
      l.proven = true;
    }
    await onProgress?.(done);
  }
}

/** Adds `b`'s events (which come after `a`'s) into `a`. */
export function addTally(a: Tally, b: Tally) {
  a.volume += b.volume;
  a.trades += b.trades;
  for (const [k, v] of b.ranges) a.ranges.set(k, (a.ranges.get(k) ?? 0n) + v);
  for (const h of b.history) {
    // A block's last price wins, even across a window edge.
    const last = a.history[a.history.length - 1];
    if (last && last.t === h.t) last.p = h.p;
    else a.history.push(h);
  }
}

// ---- Saving settled history ----

const storageKey = (chain: number | undefined, market: Address, poolId: Hex, fromBlock: bigint) =>
  `hardnessmarket:activity:v1:${chain}:${market.toLowerCase()}:${poolId}:${fromBlock}`;

function save(key: string, s: Settled) {
  try {
    localStorage.setItem(key, JSON.stringify({
      scanned: String(s.scanned), scannedHash: s.scannedHash, volume: String(s.volume), trades: s.trades,
      ranges: [...s.ranges].map(([k, v]) => [k, String(v)]), history: s.history,
    }));
  } catch { /* storage full or blocked: we just rescan next time */ }
}

/** Loads saved history if the chain still has the same block where it stopped (catches resets and deep reorgs). */
async function restore(client: PublicClient, key: string): Promise<Settled | null> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const j = JSON.parse(raw);
    const s: Settled = {
      scanned: BigInt(j.scanned), scannedHash: j.scannedHash, volume: BigInt(j.volume), trades: j.trades,
      ranges: new Map((j.ranges as [string, string][]).map(([k, v]) => [k, BigInt(v)])), history: j.history,
    };
    if (s.scannedHash) {
      const b = await client.getBlock({ blockNumber: s.scanned });
      if (b.hash !== s.scannedHash) { localStorage.removeItem(key); return null; }
    }
    return s;
  } catch {
    return null;
  }
}

// ---- Entry point ----

interface Market { client: PublicClient; key: string; args: [Address, Address, Hex, boolean]; fromBlock: bigint }

const syncs = new Map<string, Promise<void>>();
const syncTarget = new Map<string, bigint>();

/** Restores saved history once per market, then returns the in-memory settled tally. */
async function settledFor(mk: Market) {
  if (!settledState.has(mk.key)) {
    if (!restoring.has(mk.key)) {
      restoring.set(mk.key, restore(mk.client, mk.key).then((s) => {
        settledState.set(mk.key, s ?? { ...emptyTally(), scanned: mk.fromBlock - 1n });
      }));
    }
    await restoring.get(mk.key);
  }
  return settledState.get(mk.key)!;
}

/**
 * Background catch-up: reads from where the settled tally stopped up to `safe`, saving progress
 * every couple of seconds. Only one runs per market, so no block is ever counted twice.
 */
function sync(mk: Market, settled: Settled, safe: bigint) {
  syncTarget.set(mk.key, safe);
  const running = syncs.get(mk.key);
  if (running || settled.scanned >= safe) return running;
  const persist = async () => {
    if (settled.scanned < mk.fromBlock) return;
    // Age is measured from the wall clock, or the newest trade if the chain runs ahead of it (a local test chain can).
    const now = Math.max(Math.floor(Date.now() / 1000), settled.history[settled.history.length - 1]?.t ?? 0);
    settled.history = thin(settled.history, now);
    try { settled.scannedHash = (await mk.client.getBlock({ blockNumber: settled.scanned })).hash ?? undefined; } catch { /* keep the old hash */ }
    save(mk.key, settled);
  };
  const run = (async () => {
    let lastSave = Date.now();
    // The target moves as new blocks settle; keep going until we reach it.
    while (settled.scanned < syncTarget.get(mk.key)!) {
      const target = syncTarget.get(mk.key)!;
      await scanWindows(mk.client, settled, mk.args, settled.scanned + 1n, target, async (done) => {
        settled.scanned = done;
        if (Date.now() - lastSave > 2000) { lastSave = Date.now(); await persist(); }
      });
    }
    await persist();
  })()
    .catch(() => { /* the node refused even small windows; we'll try again on the next refresh */ })
    .finally(() => syncs.delete(mk.key));
  syncs.set(mk.key, run);
  return run;
}

/**
 * Volume, liquidity positions and price history for one market, read from event logs.
 * `fromBlock` is the deployment's first block, so scans don't walk the whole chain.
 *
 * Returns within about `SCAN.budgetMs`: a long first scan keeps running in the background,
 * and `progress` says how far it has got. Later calls see the results as they land.
 */
export async function loadActivity(
  client: PublicClient, market: Address, manager: Address, poolId: Hex, usdcIs0: boolean, fromBlock: bigint,
): Promise<Activity> {
  const mk: Market = { client, key: storageKey(client.chain?.id, market, poolId, fromBlock), args: [market, manager, poolId, usdcIs0], fromBlock };
  const settled = await settledFor(mk);
  const head = await client.getBlockNumber();
  const safe = head - SCAN.confirmations;

  // 1. Catch the settled part up to `safe` in the background; wait briefly in case it's quick.
  const running = sync(mk, settled, safe);
  if (running) await Promise.race([running, new Promise((r) => setTimeout(r, SCAN.budgetMs))]);

  // 2. Once caught up, add the newest blocks fresh. They're never saved, so a reorg can't stick.
  const view: Tally = cloneTally(settled);
  const caughtUp = settled.scanned >= safe;
  if (caughtUp && head > settled.scanned) {
    const recent = emptyTally();
    await scanWindows(client, recent, mk.args, settled.scanned + 1n, head).catch(() => {});
    addTally(view, recent);
  }

  const span = safe - (fromBlock - 1n);
  const progress = caughtUp || span <= 0n ? 1 : Math.max(0, Number(settled.scanned - (fromBlock - 1n)) / Number(span));
  return toActivity(view, progress);
}

/** The key a liquidity range is tallied under: the position salt (the provider) and its ticks. */
export const rangeKey = (salt: Hex, lower: number, upper: number) => `${salt.toLowerCase()}:${lower}:${upper}`;

export function toActivity(view: Tally, progress: number): Activity {
  const positions = [...view.ranges].flatMap(([k, liquidity]) => {
    if (liquidity <= 0n) return [];
    const [salt, lower, upper] = k.split(":");
    return [{ owner: getAddress(`0x${salt.slice(-40)}`), lower: Number(lower), upper: Number(upper), liquidity }];
  });
  return { volume: Number(view.volume) / 1e6, trades: view.trades, positions, history: view.history, progress };
}

// ---- Range math. Both tokens have 6 decimals, so raw pool prices are real prices. ----

const sqrtAtTick = (t: number) => Math.pow(1.0001, t / 2);

/** sqrt of the pool price (token1 per token0) at a YES price in USDC. */
export const sqrtForYes = (yes: number, usdcIs0: boolean) => Math.sqrt(usdcIs0 ? 1 / yes : yes);

/** Tick range covering YES prices [lo, hi], rounded inward to whole ticks (tick spacing is 1). */
export function ticksForYes(lo: number, hi: number, usdcIs0: boolean): [number, number] {
  const t = (yes: number) => Math.log(usdcIs0 ? 1 / yes : yes) / Math.log(1.0001);
  const [a, b] = usdcIs0 ? [t(hi), t(lo)] : [t(lo), t(hi)];
  return [Math.ceil(a), Math.floor(b)];
}

/** YES price at a tick. */
export const yesAtTick = (tick: number, usdcIs0: boolean) => (usdcIs0 ? 1 / Math.pow(1.0001, tick) : Math.pow(1.0001, tick));

/** Token amounts (in whole tokens) that liquidity in `positions` covers between two sqrt prices. */
function between(positions: Position[], sA: number, sB: number) {
  const [lo, hi] = sA < sB ? [sA, sB] : [sB, sA];
  let amount0 = 0, amount1 = 0;
  for (const p of positions) {
    const a = Math.max(lo, sqrtAtTick(p.lower)), b = Math.min(hi, sqrtAtTick(p.upper));
    if (b <= a) continue;
    const L = Number(p.liquidity) / 1e6;
    amount0 += L * (1 / a - 1 / b);
    amount1 += L * (b - a);
  }
  return { amount0, amount1 };
}

/** USDC that has to cross the pool to move the YES price from `from` to `to`. */
export function usdcToMove(positions: Position[], usdcIs0: boolean, from: number, to: number) {
  const r = between(positions, sqrtForYes(from, usdcIs0), sqrtForYes(to, usdcIs0));
  return usdcIs0 ? r.amount0 : r.amount1;
}

/** What the pool holds right now: USDC (bids for YES) and YES (offered for sale). */
export function reserves(positions: Position[], usdcIs0: boolean, yesPrice: number) {
  const s = sqrtForYes(yesPrice, usdcIs0);
  const above = between(positions, s, Infinity), below = between(positions, 0, s);
  // token0 sits above the current price, token1 below.
  return usdcIs0 ? { usdc: above.amount0, yes: below.amount1 } : { usdc: below.amount1, yes: above.amount0 };
}

/** Tokens a new position of liquidity L (raw units) needs at the current price. */
export function amountsForLiquidity(L: bigint, lower: number, upper: number, sqrtNow: number) {
  const pos = [{ owner: "0x" as Address, lower, upper, liquidity: L }];
  const above = between(pos, sqrtNow, Infinity), below = between(pos, 0, sqrtNow);
  return { amount0: above.amount0, amount1: below.amount1 };
}

/** YES shares the pool holds (or would take in) between two YES prices. */
export function yesBetween(positions: Position[], usdcIs0: boolean, from: number, to: number) {
  const r = between(positions, sqrtForYes(from, usdcIs0), sqrtForYes(to, usdcIs0));
  return usdcIs0 ? r.amount1 : r.amount0;
}
