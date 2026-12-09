// Real curve math, run in the browser with @noble/curves.
// Mirrors the challenge derivation in the protocol (src/Curves.sol and its README).
import { secp256k1, secp256k1_hasher } from "@noble/curves/secp256k1";
import { p256, p256_hasher } from "@noble/curves/nist";
import { ed25519, ed25519_hasher } from "@noble/curves/ed25519";
import { bls12_381 } from "@noble/curves/bls12-381";
import { bn254, bn254_Fr } from "@noble/curves/bn254";
import { hash_to_field } from "@noble/curves/abstract/hash-to-curve";
import { Field } from "@noble/curves/abstract/modular";
import { keccak_256 } from "@noble/hashes/sha3";
import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils";

export type CurveId = 0 | 1 | 2 | 3 | 4 | 5;

export type Family = "ordinary" | "pairing";

export interface CurveInfo {
  id: CurveId;
  name: string;
  short: string;
  family: Family;
  /** Order of the prime-order group the challenge lives in, in bits. */
  orderBits: number;
  /** Commonly cited classical security level, in bits. Estimates, not guarantees. */
  security: string;
  usedBy: string;
  suite: string;
  map: string;
}

export const FAMILY_LABEL: Record<Family, string> = { ordinary: "Ordinary curves", pairing: "Pairing-friendly curves" };

export const CURVES: CurveInfo[] = [
  { id: 0, name: "secp256k1", short: "secp256k1", family: "ordinary", orderBits: 256, security: "≈128", usedBy: "Bitcoin and Ethereum account keys", suite: "secp256k1_XMD:SHA-256_SSWU_RO_", map: "Simplified SWU on a 3-isogenous curve, then the isogeny" },
  { id: 1, name: "NIST P-256", short: "P-256", family: "ordinary", orderBits: 256, security: "≈128", usedBy: "TLS, WebAuthn passkeys, secure elements", suite: "P256_XMD:SHA-256_SSWU_RO_", map: "Simplified SWU, Z = −10" },
  { id: 2, name: "BLS12-381 G1", short: "BLS12-381 G1", family: "pairing", orderBits: 255, security: "≈117–120", usedBy: "Ethereum validator public keys, Zcash", suite: "BLS12381G1_XMD:SHA-256_SSWU_RO_", map: "EIP-2537 MAP_FP_TO_G1 (SSWU, 11-isogeny, cofactor clearing)" },
  { id: 3, name: "BN254 G1", short: "BN254", family: "pairing", orderBits: 254, security: "≈100", usedBy: "Groth16 and PLONK verifiers on the EVM (alt_bn128)", suite: "BN254G1_XMD:SHA-256_SVDW_RO_", map: "Shallue–van de Woestijne, Z = 1" },
  { id: 4, name: "edwards25519", short: "Ed25519", family: "ordinary", orderBits: 253, security: "≈128", usedBy: "SSH, Signal, WireGuard, Tor, Solana", suite: "edwards25519_XMD:SHA-512_ELL2_RO_", map: "Elligator 2 on curve25519, the RFC 7748 map, then ×8" },
  { id: 5, name: "BLS12-381 G2", short: "BLS12-381 G2", family: "pairing", orderBits: 255, security: "≈117–120", usedBy: "Ethereum validator signatures", suite: "BLS12381G2_XMD:SHA-256_SSWU_RO_", map: "EIP-2537 MAP_FP2_TO_G2 (SSWU, 3-isogeny, cofactor clearing)" },
];

export const curveById = (id: CurveId) => CURVES[id];
export const dstFor = (id: CurveId) => "HARDNESSMARKET_" + CURVES[id].suite;

const strip0x = (h: string) => (h.startsWith("0x") ? h.slice(2) : h);
const word = (n: bigint) => n.toString(16).padStart(64, "0");

/** keccak256(abi.encode("challenge", market, curve, blockhash)) */
export function challengeHash(market: string, curve: CurveId, blockhash: string): Uint8Array {
  const addr = strip0x(market).toLowerCase();
  const bh = strip0x(blockhash).toLowerCase();
  if (!/^[0-9a-f]{40}$/.test(addr)) throw new Error("Enter a 20-byte address starting with 0x.");
  if (!/^[0-9a-f]{64}$/.test(bh)) throw new Error("Enter a 32-byte seed starting with 0x.");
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

// ---- BN254 G1 hash-to-curve. @noble/curves has no Shallue-van de Woestijne map, so it's written out
// here as the contract does it (src/curves/Bn254.sol, Weierstrass.mapSvdw): RFC 9380 section 6.6.1 with
// Z = 1, as gnark-crypto defines BN254G1_XMD:SHA-256_SVDW_RO_. Checked against the contract's test vectors.
const BN_FP = Field(0x30644e72e131a029b85045b68181585d97816a916871ca8d3c208c16d87cfd47n);
const SVDW = {
  z: 1n,
  c1: 4n,
  c2: 0x183227397098d014dc2822db40c0ac2ecbc0b548b438e5469e10460b6c3e7ea3n,
  c3: 0x016789af3a83522eb353c98fc6b36d713d5d8d1cc5dffffffan,
  c4: 0x10216f7ba065e00de81ac1e7808072c9dd2b2385cd7b438469602eb24829a9bdn,
};

function bnSqrt(a: bigint): bigint | undefined {
  const r = BN_FP.pow(a, (BN_FP.ORDER + 1n) / 4n); // p ≡ 3 (mod 4)
  return BN_FP.sqr(r) === a ? r : undefined;
}

function bnMapSvdw(u: bigint): { x: bigint; y: bigint } {
  const F = BN_FP;
  const g = (x: bigint) => F.add(F.mul(F.sqr(x), x), 3n); // y² = x³ + 3
  let tv1 = F.mul(F.sqr(u), SVDW.c1);
  const tv2 = F.add(1n, tv1);
  tv1 = F.sub(1n, tv1);
  const tv3 = F.inv(F.mul(tv1, tv2));
  const tv4 = F.mul(F.mul(F.mul(u, tv1), tv3), SVDW.c3);
  let x = F.sub(SVDW.c2, tv4);
  let y = bnSqrt(g(x));
  if (y === undefined) {
    x = F.add(SVDW.c2, tv4);
    y = bnSqrt(g(x));
  }
  if (y === undefined) {
    const scaled = F.mul(F.sqr(tv2), tv3);
    x = F.add(SVDW.z, F.mul(SVDW.c4, F.sqr(scaled)));
    y = bnSqrt(g(x));
  }
  if (y === undefined) throw new Error("BN254 map failed"); // unreachable: one candidate is always square
  if (u % 2n !== y % 2n) y = F.neg(y);
  return { x, y };
}

export function bn254HashToCurve(msg: Uint8Array, DST: string): AnyPoint {
  const [[u0], [u1]] = hash_to_field(msg, 2, { DST, p: BN_FP.ORDER, m: 1, k: 128, expand: "xmd", hash: sha256 });
  const P = bn254.G1.ProjectivePoint;
  return P.fromAffine(bnMapSvdw(u0)).add(P.fromAffine(bnMapSvdw(u1))) as unknown as AnyPoint;
}

/** RFC 9380 hash_to_curve of `msg` under `DST` with the curve's suite. */
function hashToCurve(curve: CurveId, msg: Uint8Array, DST: string): AnyPoint {
  const opts = { DST };
  switch (curve) {
    case 0: return secp256k1_hasher.hashToCurve(msg, opts) as unknown as AnyPoint;
    case 1: return p256_hasher.hashToCurve(msg, opts) as unknown as AnyPoint;
    case 2: return bls12_381.G1.hashToCurve(msg, opts) as unknown as AnyPoint;
    case 3: return bn254HashToCurve(msg, DST);
    case 4: return ed25519_hasher.hashToCurve(msg, opts) as unknown as AnyPoint;
    case 5: return bls12_381.G2.hashToCurve(msg, opts) as unknown as AnyPoint;
  }
}

/** A market's challenge: hash_to_curve(hash || I2OSP(0, 32)) under the market DST. */
function hashPoint(curve: CurveId, hash: Uint8Array): AnyPoint {
  const msg = new Uint8Array(64);
  msg.set(hash, 0);
  return hashToCurve(curve, msg, dstFor(curve));
}

const hex = (v: bigint) => "0x" + v.toString(16);

function toChallengePoint(curve: CurveId, point: AnyPoint): ChallengePoint {
  const p = point.toAffine();
  if (curve === 5) {
    const x = p.x as { c0: bigint; c1: bigint };
    const y = p.y as { c0: bigint; c1: bigint };
    return { x: hex(x.c0), xIm: hex(x.c1), y: hex(y.c0), yIm: hex(y.c1) };
  }
  return { x: hex(p.x as bigint), y: hex(p.y as bigint) };
}

export function deriveChallenge(market: string, curve: CurveId, blockhash: string): ChallengePoint {
  return toChallengePoint(curve, hashPoint(curve, challengeHash(market, curve, blockhash)));
}

/** The DST suggested for public challenges; any non-empty tag is accepted. */
export const publicDstFor = (id: CurveId) => "ECDLP-PROOF-V01-with-" + CURVES[id].suite;

/** A public challenge: hash_to_curve of the message's UTF-8 bytes under `dst`, as the registry computes it. */
export function publicChallenge(curve: CurveId, message: string, dst: string): ChallengePoint {
  if (!dst) throw new Error("The domain separation tag (DST) can't be empty.");
  return toChallengePoint(curve, hashToCurve(curve, new TextEncoder().encode(message), dst));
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
  if (!s) throw new Error("Enter a scalar.");
  if (!/^(0x[0-9a-fA-F]+|[0-9]+)$/.test(s)) throw new Error("Enter the scalar as a decimal number, or as hex starting with 0x.");
  return BigInt(s);
}

/** Does scalar·G equal this point? */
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
