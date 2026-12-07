import { Bytes } from "@graphprotocol/graph-ts";
import { Initialize, ModifyLiquidity, Swap } from "../generated/PoolManager/PoolManager";
import { Market, Position } from "../generated/schema";
import { infoForPool, recordPrice, yesPrice, ZERO } from "./common";

/** The market's constructor opens its pool; that's when the subgraph learns about it. */
export function handleInitialize(event: Initialize): void {
  const info = infoForPool(event.params.id);
  if (info == null) return; // not a listed market (the manifest's filter should prevent this)
  // The hook is the market itself; anything else isn't one of ours.
  if (event.params.hooks.toHexString() != info.address) return;

  const m = new Market(info.id);
  m.poolId = event.params.id;
  m.usdcIs0 = info.usdcIs0;
  m.curve = info.curve;
  m.deadline = info.deadlineValue;
  m.anchor = info.anchorId;
  m.sqrtPriceX96 = event.params.sqrtPriceX96;
  m.tick = event.params.tick;
  m.price = yesPrice(event.params.sqrtPriceX96, info.usdcIs0);
  m.openingPrice = m.price;
  m.volume = ZERO;
  m.trades = 0;
  m.createdAt = event.block.timestamp;
  // No solved-at or public-break times yet: the constructor requires an unsolved anchor and
  // no public break for the curve.
  m.save();
  recordPrice(m, m.price, event);
}

/** Every trade moves the pool price; the market's Trade event follows in the same transaction. */
export function handleSwap(event: Swap): void {
  const info = infoForPool(event.params.id);
  if (info == null) return;
  const m = Market.load(info.id);
  if (m == null) return;
  const previous = m.price;
  m.sqrtPriceX96 = event.params.sqrtPriceX96;
  m.tick = event.params.tick;
  m.price = yesPrice(event.params.sqrtPriceX96, m.usdcIs0);
  m.save();
  recordPrice(m, previous, event);
}

/**
 * Liquidity added or withdrawn through the market. The pool sees the market as the owner;
 * the salt holds the provider's address, so each provider's ranges are separate.
 */
export function handleModifyLiquidity(event: ModifyLiquidity): void {
  const info = infoForPool(event.params.id);
  if (info == null) return;
  const m = Market.load(info.id);
  if (m == null) return;
  const salt = event.params.salt;
  const id = m.id.concat(salt).concatI32(event.params.tickLower).concatI32(event.params.tickUpper);
  let p = Position.load(id);
  if (p == null) {
    p = new Position(id);
    p.market = m.id;
    p.owner = Bytes.fromUint8Array(salt.subarray(12, 32));
    p.lower = event.params.tickLower;
    p.upper = event.params.tickUpper;
    p.liquidity = ZERO;
  }
  p.liquidity = p.liquidity.plus(event.params.liquidityDelta);
  p.updatedAt = event.block.timestamp;
  p.save();
}
