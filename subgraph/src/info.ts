import { BigInt, Bytes } from "@graphprotocol/graph-ts";

/** Static facts about one listed market, written by scripts/generate.mjs. */
export class MarketInfo {
  address: string;
  poolId: string;
  usdcIs0: boolean;
  curve: i32;
  deadline: string;
  anchor: string;

  constructor(address: string, poolId: string, usdcIs0: boolean, curve: i32, deadline: string, anchor: string) {
    this.address = address;
    this.poolId = poolId;
    this.usdcIs0 = usdcIs0;
    this.curve = curve;
    this.deadline = deadline;
    this.anchor = anchor;
  }

  get id(): Bytes {
    return Bytes.fromHexString(this.address);
  }

  get anchorId(): Bytes {
    return Bytes.fromHexString(this.anchor);
  }

  get deadlineValue(): BigInt {
    return BigInt.fromString(this.deadline);
  }
}
