import { Bytes } from "@graphprotocol/graph-ts";
import { PublicBreakRecorded } from "../generated/PublicBreakRegistry/PublicBreakRegistry";
import { Market, PublicBreak } from "../generated/schema";
import { MARKETS } from "./deployment";

/** The first proof for a curve's public challenge. Every market on that curve resolves by it. */
export function handlePublicBreak(event: PublicBreakRecorded): void {
  const curve = event.params.curve;
  const b = new PublicBreak(Bytes.fromI32(curve));
  b.curve = curve;
  b.timestamp = event.params.timestamp;
  b.message = event.params.message;
  b.dst = event.params.dst;
  b.scalar = event.params.scalar;
  b.transaction = event.transaction.hash;
  b.save();

  for (let i = 0; i < MARKETS.length; i++) {
    if (MARKETS[i].curve != curve) continue;
    const m = Market.load(MARKETS[i].id);
    if (m == null) continue;
    m.publicBreakAt = event.params.timestamp;
    m.save();
  }
}
