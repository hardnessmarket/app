// Real curve math, run in the browser with @noble/curves.
// Mirrors the challenge derivation described in the Hardnessmarket README.
import { secp256k1, secp256k1_hasher } from "@noble/curves/secp256k1";
import { p256, p256_hasher } from "@noble/curves/nist";
import { ed25519, ed25519_hasher } from "@noble/curves/ed25519";
import { bls12_381 } from "@noble/curves/bls12-381";
import { bn254, bn254_Fr } from "@noble/curves/bn254";
import { keccak_256 } from "@noble/hashes/sha3";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils";

export type CurveId = 0 | 1 | 2 | 3 | 4 | 5;

export interface CurveInfo {
  id: CurveId;
  name: string;
  short: string;
  nickname: string;
  usedBy: string;
  suite: string;
  color: string; // CSS variable name
  emoji: string;
  browser: boolean; // can we derive + check it in the browser?
}

export const CURVES: CurveInfo[] = [
  { id: 0, name: "secp256k1", short: "k1", nickname: "The Bitcoin one", usedBy: "Bitcoin & Ethereum wallets", suite: "secp256k1_XMD:SHA-256_SSWU_RO_", color: "--c-tangerine", emoji: "🪙", browser: true },
  { id: 1, name: "NIST P-256", short: "P-256", nickname: "The passkey one", usedBy: "TLS, passkeys, smart cards", suite: "P256_XMD:SHA-256_SSWU_RO_", color: "--c-sky", emoji: "🔑", browser: true },
  { id: 2, name: "BLS12-381 G1", short: "BLS G1", nickname: "The staking one", usedBy: "Ethereum validator signatures", suite: "BLS12381G1_XMD:SHA-256_SSWU_RO_", color: "--c-grape", emoji: "🥩", browser: true },
  { id: 3, name: "BN254 G1", short: "BN254", nickname: "The zk one", usedBy: "zk-SNARKs & Ethereum precompiles", suite: "BN254G1_XMD:SHA-256_SVDW_RO_", color: "--c-lime", emoji: "🧮", browser: false },
  { id: 4, name: "edwards25519", short: "Ed25519", nickname: "The SSH one", usedBy: "SSH keys, Signal, Solana", suite: "edwards25519_XMD:SHA-512_ELL2_RO_", color: "--c-bubblegum", emoji: "🐚", browser: true },
  { id: 5, name: "BLS12-381 G2", short: "BLS G2", nickname: "G1's big sibling", usedBy: "Ethereum validator keys", suite: "BLS12381G2_XMD:SHA-256_SSWU_RO_", color: "--c-lemon", emoji: "🫧", browser: true },
];

export const curveById = (id: CurveId) => CURVES[id];
export const dstFor = (id: CurveId) => "HARDNESSMARKET_" + CURVES[id].suite;

const strip0x = (h: string) => (h.startsWith("0x") ? h.slice(2) : h);
const word = (n: bigint) => n.toString(16).padStart(64, "0");

/** keccak256(abi.encode("challenge", market, curve, blockhash)) */
export function challengeHash(market: string, curve: CurveId, blockhash: string): Uint8Array {
  const addr = strip0x(market).toLowerCase();
  const bh = strip0x(blockhash).toLowerCase();
  if (!/^[0-9a-f]{40}$/.test(addr)) throw new Error("That address doesn't look right. It should be 0x followed by 40 letters and numbers.");
  if (!/^[0-9a-f]{64}$/.test(bh)) throw new Error("That seed doesn't look right. It should be 0x followed by 64 letters and numbers.");
  const tag = new TextEncoder().encode("challenge");
  const tagHex = bytesToHex(tag).padEnd(64, "0");
  const encoded =
    word(0x80n) + // offset of the dynamic string
    addr.padStart(64, "0") +
    word(BigInt(curve)) +
    bh +
    word(BigInt(tag.length)) +
    tagHex;
  return keccak_256(hexToBytes(encoded));
}

export interface ChallengePoint {
  x: string;
  y: string;
  xIm?: string;
  yIm?: string;
}

type AnyPoint = { equals(o: AnyPoint): boolean; toAffine(): { x: unknown; y: unknown } };

function hashPoint(curve: CurveId, hash: Uint8Array): AnyPoint {
  const msg = new Uint8Array(64);
  msg.set(hash, 0);
  const opts = { DST: dstFor(curve) };
  switch (curve) {
    case 0: return secp256k1_hasher.hashToCurve(msg, opts) as unknown as AnyPoint;
    case 1: return p256_hasher.hashToCurve(msg, opts) as unknown as AnyPoint;
    case 2: return bls12_381.G1.hashToCurve(msg, opts) as unknown as AnyPoint;
    case 4: return ed25519_hasher.hashToCurve(msg, opts) as unknown as AnyPoint;
    case 5: return bls12_381.G2.hashToCurve(msg, opts) as unknown as AnyPoint;
    default: throw new Error("This curve can't be derived in the browser yet. Use gnark-crypto's bn254.HashToG1.");
  }
}

const hex = (v: bigint) => "0x" + v.toString(16);

export function deriveChallenge(market: string, curve: CurveId, blockhash: string): ChallengePoint {
  const p = hashPoint(curve, challengeHash(market, curve, blockhash)).toAffine();
  if (curve === 5) {
    const x = p.x as { c0: bigint; c1: bigint };
    const y = p.y as { c0: bigint; c1: bigint };
    return { x: hex(x.c0), xIm: hex(x.c1), y: hex(y.c0), yIm: hex(y.c1) };
  }
  return { x: hex(p.x as bigint), y: hex(p.y as bigint) };
}

function order(curve: CurveId): bigint {
  switch (curve) {
    case 0: return secp256k1.CURVE.n;
    case 1: return p256.CURVE.n;
    case 3: return bn254_Fr.ORDER;
    case 4: return ed25519.CURVE.n;
    default: return bls12_381.fields.Fr.ORDER;
  }
}

function base(curve: CurveId): { multiply(k: bigint): AnyPoint } {
  switch (curve) {
    case 0: return secp256k1.ProjectivePoint.BASE as never;
    case 1: return p256.ProjectivePoint.BASE as never;
    case 2: return bls12_381.G1.ProjectivePoint.BASE as never;
    case 3: return bn254.G1.ProjectivePoint.BASE as never;
    case 4: return ed25519.ExtendedPoint.BASE as never;
    case 5: return bls12_381.G2.ProjectivePoint.BASE as never;
  }
}

export function parseScalar(input: string): bigint {
  const s = input.trim();
  if (!s) throw new Error("Type a scalar first");
  if (!/^(0x[0-9a-fA-F]+|[0-9]+)$/.test(s)) throw new Error("Scalars are decimal or 0x-hex numbers");
  return BigInt(s);
}

/** Does scalar·G equal this point? Works for every curve, BN254 included. */
export function scalarMatches(curve: CurveId, scalar: bigint, point: ChallengePoint): boolean {
  if (scalar <= 0n || scalar >= order(curve)) return false;
  const a = base(curve).multiply(scalar).toAffine();
  if (curve === 5) {
    const x = a.x as { c0: bigint; c1: bigint };
    const y = a.y as { c0: bigint; c1: bigint };
    return x.c0 === BigInt(point.x) && x.c1 === BigInt(point.xIm ?? 0) && y.c0 === BigInt(point.y) && y.c1 === BigInt(point.yIm ?? 0);
  }
  return (a.x as bigint) === BigInt(point.x) && (a.y as bigint) === BigInt(point.y);
}

/** Combine the contract's split words (hi << 256 | lo) into a ChallengePoint. */
export function pointFromWords(curve: CurveId, w: { xHi: bigint; xLo: bigint; yHi: bigint; yLo: bigint; xImHi: bigint; xImLo: bigint; yImHi: bigint; yImLo: bigint }): ChallengePoint {
  const join = (hi: bigint, lo: bigint) => hex((hi << 256n) | lo);
  const p: ChallengePoint = { x: join(w.xHi, w.xLo), y: join(w.yHi, w.yLo) };
  if (curve === 5) { p.xIm = join(w.xImHi, w.xImLo); p.yIm = join(w.yImHi, w.yImLo); }
  return p;
}

export const samePoint = (a: ChallengePoint, b: ChallengePoint) =>
  BigInt(a.x) === BigInt(b.x) && BigInt(a.y) === BigInt(b.y) && BigInt(a.xIm ?? 0) === BigInt(b.xIm ?? 0) && BigInt(a.yIm ?? 0) === BigInt(b.yIm ?? 0);
