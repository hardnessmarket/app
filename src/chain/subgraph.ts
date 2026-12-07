// Market activity from the Hardnessmarket subgraph (see /subgraph), topped up from the chain.
//
// The subgraph is a shortcut, not a source of truth. Its answer is used only when:
//  - it reports no indexing errors and is within SUBGRAPH.maxLagBlocks of the chain head;
//  - after adding the blocks it hasn't indexed yet (read from the chain), its latest price
//    matches the pool's price on-chain at that same block.
// Anything else throws, and the caller falls back to reading the chain directly.
import { encodeAbiParameters, keccak256, parseAbi, type Address, type Hex, type PublicClient } from "viem";
import {
  addTally, emptyTally, rangeKey, scanWindows, thin, toActivity, yesFromSqrtX96,
  type Activity, type PricePoint, type Tally,
} from "./pool";

export const SUBGRAPH = {
  maxLagBlocks: 300n, // about an hour on Ethereum; more than that and the chain scan is the better source
  reuseMs: 5 * 60_000, // query the subgraph at most this often per market; newer blocks come from the chain
  timeoutMs: 8_000,
  pageSize: 1000,
  maxPages: 20,
};

const managerAbi = parseAbi(["function extsload(bytes32 slot) view returns (bytes32)"]);

interface Base { block: bigint; at: number; tally: Tally }
const bases = new Map<string, Base>();
const failedAt = new Map<string, number>(); // after a failure, use the chain for a while before asking again

async function query<T>(url: string, text: string, variables: Record<string, unknown>): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), SUBGRAPH.timeoutMs);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: text, variables }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`Subgraph HTTP ${res.status}`);
    const body = (await res.json()) as { data?: T; errors?: { message: string }[] };
    if (body.errors?.length) throw new Error(`Subgraph: ${body.errors[0].message}`);
    if (!body.data) throw new Error("Subgraph returned no data");
    return body.data;
  } finally {
    clearTimeout(timer);
  }
}

interface MarketRow { volume: string; trades: number; openingPrice: string; createdAt: string }
interface PointRow { price: string; timestamp: string; blockNumber: string; logIndex: string }
interface BucketRow { start: string; close: string; closeAt: string }
interface PositionRow { id: string; owner: string; lower: number; upper: number; liquidity: string }

const FIRST = `
query First($m: String!, $since2d: BigInt!, $since30d: BigInt!, $n: Int!) {
  _meta { block { number } hasIndexingErrors }
  market(id: $m) { volume trades openingPrice createdAt }
  points: pricePoints(first: $n, orderBy: timestamp, orderDirection: desc, where: { market: $m, timestamp_gte: $since2d }) { price timestamp blockNumber logIndex }
  hours: priceHours(first: $n, orderBy: start, orderDirection: desc, where: { market: $m, start_gte: $since30d }) { start close closeAt }
}`;

const DAYS = `
query Days($m: String!, $before: BigInt!, $n: Int!, $block: Int!) {
  days: priceDays(first: $n, orderBy: start, orderDirection: desc, where: { market: $m, start_lt: $before }, block: { number: $block }) { start close closeAt }
}`;

const POSITIONS = `
query Positions($m: String!, $after: Bytes!, $n: Int!, $block: Int!) {
  positions(first: $n, orderBy: id, orderDirection: asc, where: { market: $m, id_gt: $after, liquidity_gt: "0" }, block: { number: $block }) { id owner lower upper liquidity }
}`;

/** Everything the subgraph knows about one market, as of one block. */
async function fetchBase(url: string, market: Address, now: number): Promise<Base> {
  const m = market.toLowerCase();
  const n = SUBGRAPH.pageSize;
  const since2d = now - 2 * 86400, since30d = now - 30 * 86400;
  const first = await query<{
    _meta: { block: { number: number }; hasIndexingErrors: boolean };
    market: MarketRow | null;
    points: PointRow[];
    hours: BucketRow[];
  }>(url, FIRST, { m, since2d: String(since2d), since30d: String(since30d), n });
  if (first._meta.hasIndexingErrors) throw new Error("Subgraph has indexing errors");
  if (!first.market) throw new Error("Market not in the subgraph");
  const block = first._meta.block.number;

  // Older days and every open position, pinned to the same block so the pages agree.
  const days: BucketRow[] = [];
  for (let page = 0, before = String(since30d + 86400); page < SUBGRAPH.maxPages; page++) {
    const r = await query<{ days: BucketRow[] }>(url, DAYS, { m, before, n, block });
    days.push(...r.days);
    if (r.days.length < n) break;
    before = r.days[r.days.length - 1].start;
  }
  const positions: PositionRow[] = [];
  for (let page = 0, after = "0x"; page < SUBGRAPH.maxPages; page++) {
    const r = await query<{ positions: PositionRow[] }>(url, POSITIONS, { m, after, n, block });
    positions.push(...r.positions);
    if (r.positions.length < n) break;
    after = r.positions[r.positions.length - 1].id;
  }

  // History: every trade in the last two days, hourly closes before that, daily closes before
  // that, each layer only where the finer one doesn't reach. The opening price goes first.
  const asc = <T,>(rows: T[], t: (r: T) => number) => [...rows].sort((a, b) => t(a) - t(b));
  // Several trades can share a block; order by block and log index so the block's last price wins.
  const points = [...first.points]
    .sort((a, b) => Number(BigInt(a.blockNumber) - BigInt(b.blockNumber)) || Number(BigInt(a.logIndex) - BigInt(b.logIndex)))
    .map((r) => ({ t: Number(r.timestamp), p: Number(r.price) }));
  const finest = points[0]?.t ?? Infinity;
  const hours = asc(first.hours, (r) => Number(r.closeAt))
    .map((r) => ({ t: Number(r.closeAt), p: Number(r.close) }))
    .filter((h) => h.t < finest);
  const finer = hours[0]?.t ?? finest;
  const older = asc(days, (r) => Number(r.closeAt))
    .map((r) => ({ t: Number(r.closeAt), p: Number(r.close) }))
    .filter((d) => d.t < finer);
  const history: PricePoint[] = [];
  const opening = { t: Number(first.market.createdAt), p: Number(first.market.openingPrice) };
  for (const h of [opening, ...older, ...hours, ...points]) {
    const last = history[history.length - 1];
    if (last && h.t < last.t) continue;
    if (last && last.t === h.t) last.p = h.p;
    else history.push(h);
  }

  const tally = emptyTally();
  tally.volume = BigInt(first.market.volume);
  tally.trades = first.market.trades;
  tally.history = history;
  for (const p of positions) {
    const salt = `0x${p.owner.slice(2).toLowerCase().padStart(64, "0")}` as Hex;
    tally.ranges.set(rangeKey(salt, p.lower, p.upper), BigInt(p.liquidity));
  }
  return { block: BigInt(block), at: Date.now(), tally };
}

async function sqrtPriceAt(client: PublicClient, manager: Address, poolId: Hex, block: bigint) {
  const slot = keccak256(encodeAbiParameters([{ type: "bytes32" }, { type: "uint256" }], [poolId, 6n]));
  const word = await client.readContract({ address: manager, abi: managerAbi, functionName: "extsload", args: [slot], blockNumber: block });
  return BigInt(word) & ((1n << 160n) - 1n);
}

/**
 * Volume, positions and price history for one market from the subgraph, with the blocks it
 * hasn't indexed yet read from the chain. Throws if the subgraph is stale, broken, or
 * disagrees with the chain, so the caller can fall back to its own scan.
 */
export async function loadActivityFromSubgraph(
  client: PublicClient, url: string, market: Address, manager: Address, poolId: Hex, usdcIs0: boolean,
): Promise<Activity> {
  const key = `${client.chain?.id}:${url}:${market.toLowerCase()}`;
  const failed = failedAt.get(key);
  if (failed !== undefined && Date.now() - failed < SUBGRAPH.reuseMs) throw new Error("Subgraph failed recently");
  try {
    return await fromSubgraph(client, key, url, market, manager, poolId, usdcIs0);
  } catch (e) {
    bases.delete(key);
    failedAt.set(key, Date.now());
    throw e;
  }
}

async function fromSubgraph(
  client: PublicClient, key: string, url: string, market: Address, manager: Address, poolId: Hex, usdcIs0: boolean,
): Promise<Activity> {
  const head = await client.getBlockNumber();
  let base = bases.get(key);
  if (!base || Date.now() - base.at > SUBGRAPH.reuseMs || base.block > head) {
    const now = Math.floor(Date.now() / 1000);
    base = await fetchBase(url, market, now);
    if (head > base.block && head - base.block > SUBGRAPH.maxLagBlocks) throw new Error(`Subgraph is ${head - base.block} blocks behind`);
    bases.set(key, base);
  }

  // The newest blocks, straight from the chain.
  const view: Tally = { ...base.tally, ranges: new Map(base.tally.ranges), history: [...base.tally.history] };
  const tail = emptyTally();
  if (head > base.block) {
    await scanWindows(client, tail, [market, manager, poolId, usdcIs0], base.block + 1n, head);
    addTally(view, tail);
  }

  // Cross-check: the last known price must be the pool's price at `head`.
  const sqrt = await sqrtPriceAt(client, manager, poolId, head);
  const onChain = yesFromSqrtX96(sqrt, usdcIs0);
  const last = view.history[view.history.length - 1]?.p;
  if (last === undefined || Math.abs(last - onChain) > 1e-9 * Math.max(1, onChain)) {
    throw new Error("Subgraph price disagrees with the chain");
  }

  const now = Math.max(Math.floor(Date.now() / 1000), view.history[view.history.length - 1]?.t ?? 0);
  view.history = thin(view.history, now);
  return toActivity(view, 1);
}
