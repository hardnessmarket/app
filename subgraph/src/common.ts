import { BigDecimal, BigInt, Bytes, ethereum } from "@graphprotocol/graph-ts";
import { Market, PriceDay, PriceHour, PricePoint } from "../generated/schema";
import { MARKETS } from "./deployment";
import { MarketInfo } from "./info";

export const ZERO = BigInt.zero();
const HOUR = 3600;
const DAY = 86400;
const Q192 = BigInt.fromI32(2).pow(192).toBigDecimal();

export function infoForPool(poolId: Bytes): MarketInfo | null {
  const id = poolId.toHexString();
  for (let i = 0; i < MARKETS.length; i++) {
    if (MARKETS[i].poolId == id) return MARKETS[i];
  }
  return null;
}

export function infoForMarket(address: Bytes): MarketInfo | null {
  const id = address.toHexString();
  for (let i = 0; i < MARKETS.length; i++) {
    if (MARKETS[i].address == id) return MARKETS[i];
  }
  return null;
}

/**
 * YES price from the pool's sqrtPriceX96. Both tokens have six decimals, so the pool price
 * (token1 per token0) needs no scaling. With USDC as token0 the pool quotes YES in NO terms
 * the other way round, so YES = 1 / price.
 */
export function yesPrice(sqrtPriceX96: BigInt, usdcIs0: boolean): BigDecimal {
  const s = sqrtPriceX96.toBigDecimal();
  const squared = s.times(s);
  if (squared.equals(BigDecimal.zero())) return BigDecimal.zero();
  return usdcIs0 ? Q192.div(squared) : squared.div(Q192);
}

export function eventId(event: ethereum.Event): Bytes {
  return event.transaction.hash.concatI32(event.logIndex.toI32());
}

function bucketId(market: Bytes, index: i32): Bytes {
  return market.concatI32(index);
}

function hourFor(market: Market, timestamp: BigInt, opening: BigDecimal): PriceHour {
  const index = timestamp.toI64() / HOUR;
  const id = bucketId(market.id, <i32>index);
  let h = PriceHour.load(id);
  if (h == null) {
    h = new PriceHour(id);
    h.market = market.id;
    h.start = BigInt.fromI64(index * HOUR);
    h.open = opening;
    h.high = opening;
    h.low = opening;
    h.close = opening;
    h.closeAt = timestamp;
    h.volume = ZERO;
    h.trades = 0;
  }
  return h;
}

function dayFor(market: Market, timestamp: BigInt, opening: BigDecimal): PriceDay {
  const index = timestamp.toI64() / DAY;
  const id = bucketId(market.id, <i32>index);
  let d = PriceDay.load(id);
  if (d == null) {
    d = new PriceDay(id);
    d.market = market.id;
    d.start = BigInt.fromI64(index * DAY);
    d.open = opening;
    d.high = opening;
    d.low = opening;
    d.close = opening;
    d.closeAt = timestamp;
    d.volume = ZERO;
    d.trades = 0;
  }
  return d;
}

/**
 * Records the market's new price: one PricePoint per event, and the hour and day it falls in.
 * `previous` is the price before this event, which opens a new bucket.
 */
export function recordPrice(market: Market, previous: BigDecimal, event: ethereum.Event): void {
  const t = event.block.timestamp;
  const p = market.price;

  const point = new PricePoint(eventId(event));
  point.market = market.id;
  point.price = p;
  point.sqrtPriceX96 = market.sqrtPriceX96;
  point.timestamp = t;
  point.blockNumber = event.block.number;
  point.logIndex = event.logIndex;
  point.save();

  const h = hourFor(market, t, previous);
  if (p.gt(h.high)) h.high = p;
  if (p.lt(h.low)) h.low = p;
  h.close = p;
  h.closeAt = t;
  h.save();

  const d = dayFor(market, t, previous);
  if (p.gt(d.high)) d.high = p;
  if (p.lt(d.low)) d.low = p;
  d.close = p;
  d.closeAt = t;
  d.save();
}

/** Adds one trade's USDC to the hour and day it falls in. */
export function recordVolume(market: Market, usdc: BigInt, timestamp: BigInt): void {
  const h = hourFor(market, timestamp, market.price);
  h.volume = h.volume.plus(usdc);
  h.trades = h.trades + 1;
  h.save();

  const d = dayFor(market, timestamp, market.price);
  d.volume = d.volume.plus(usdc);
  d.trades = d.trades + 1;
  d.save();
}

