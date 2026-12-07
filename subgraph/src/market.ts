import { ChallengeSolved, Trade as TradeEvent } from "../generated/Market0/HardnessMarket";
import { ChallengeSolution, Market, Trade } from "../generated/schema";
import { MARKETS } from "./deployment";
import { eventId, recordVolume } from "./common";

const BUY_YES = 0;
const BUY_NO = 2;

export function handleTrade(event: TradeEvent): void {
  const m = Market.load(event.address);
  if (m == null) return;
  const side = event.params.side;
  const input = event.params.input;
  const output = event.params.output;
  // USDC that changed hands. BuyNo sends `input` USDC and gets `output` back as a rebate.
  const usdc = side == BUY_YES ? input : side == BUY_NO ? input.minus(output) : output;

  const t = new Trade(eventId(event));
  t.market = m.id;
  t.trader = event.params.trader;
  t.side = side;
  t.recipient = event.params.recipient;
  t.input = input;
  t.output = output;
  t.usdc = usdc;
  t.price = m.price; // the Swap event came first, so this is the price after the trade
  t.timestamp = event.block.timestamp;
  t.blockNumber = event.block.number;
  t.transaction = event.transaction.hash;
  t.save();

  m.volume = m.volume.plus(usdc);
  m.trades = m.trades + 1;
  m.lastTradeAt = event.block.timestamp;
  m.save();
  recordVolume(m, usdc, event.block.timestamp);
}

/** Only an anchor emits this; every market sharing the challenge resolves by it. */
export function handleChallengeSolved(event: ChallengeSolved): void {
  const s = new ChallengeSolution(event.address);
  s.anchor = event.address;
  s.timestamp = event.params.timestamp;
  s.scalar = event.params.scalar;
  s.transaction = event.transaction.hash;
  s.save();

  const anchor = event.address.toHexString();
  for (let i = 0; i < MARKETS.length; i++) {
    if (MARKETS[i].anchor != anchor) continue;
    const m = Market.load(MARKETS[i].id);
    if (m == null) continue;
    m.challengeSolvedAt = event.params.timestamp;
    m.save();
  }
}
