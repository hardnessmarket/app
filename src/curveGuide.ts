// Plain-language explainers for each supported curve, shown on market pages.
import type { CurveId } from "./curves";

export interface CurveGuide {
  tagline: string;
  what: string; // what it is, in one or two sentences
  protects: string[]; // everyday things that rely on it
  ifCracked: string; // what a break would mean, concretely
}

export const CURVE_GUIDE: Record<CurveId, CurveGuide> = {
  0: {
    tagline: "The curve guarding most of the world's crypto.",
    what:
      "secp256k1 is the curve Bitcoin uses to turn a secret private key into a public address. Ethereum adopted it too. Your wallet's private key is just a huge random number, and the curve makes it easy to go from that number to your public key, but (as far as anyone knows) impossible to go back.",
    protects: ["Bitcoin wallets", "Ethereum accounts", "Many other blockchains' signatures"],
    ifCracked:
      "Anyone could compute the private key for any wallet whose public key is visible, which includes every address that has ever sent a transaction, and move its funds.",
  },
  1: {
    tagline: "The quiet workhorse of the web.",
    what:
      "NIST P-256 is the elliptic curve standardised by the US National Institute of Standards and Technology. It's the default choice in a huge amount of everyday security, from the padlock in your browser to the chip in your phone that holds your passkeys.",
    protects: ["HTTPS connections", "Passkeys and Face ID / Touch ID sign-ins", "Secure chips in phones and many ID cards"],
    ifCracked:
      "Attackers could forge the signatures that prove a website or passkey is genuine, letting them impersonate sites and sign in as other people.",
  },
  2: {
    tagline: "The curve that lets thousands of signatures squash into one.",
    what:
      "BLS12-381 is a “pairing-friendly” curve designed in 2017 for the privacy coin Zcash. Pairings let many signatures be merged into one tiny one, which is why Ethereum chose it for proof-of-stake. G1 is the smaller of its two groups of points, and Ethereum validators' public keys live there.",
    protects: ["Ethereum proof-of-stake validators", "Zcash", "Filecoin and other proof systems"],
    ifCracked:
      "An attacker could recover a validator's secret key from its public key, then sign anything as that validator. That would threaten how Ethereum agrees on its history.",
  },
  3: {
    tagline: "The engine behind Ethereum's zero-knowledge proofs.",
    what:
      "BN254 (also called alt_bn128) is a pairing-friendly curve that Ethereum built directly into its virtual machine in 2017. That made it the cheapest way to check zero-knowledge proofs on-chain, so a whole generation of privacy apps and rollups is built on it. It's also showing its age: in December 2026, Vitalik Buterin estimated its security has fallen to about 78 bits, far below the 128 bits it was designed for.",
    protects: ["zk-SNARK verifiers on Ethereum", "Many zk-rollups", "Privacy apps and on-chain games"],
    ifCracked:
      "Many proof systems publish secret-derived points from a one-time “trusted setup”. Cracking BN254 would reveal that secret, letting someone forge proofs that the chain would accept as valid.",
  },
  4: {
    tagline: "The curve designed to be hard to get wrong.",
    what:
      "edwards25519 is the curve behind Ed25519 signatures, designed by cryptographer Daniel J. Bernstein and colleagues. Every constant has a simple, explainable origin, and it's built to be fast and to avoid common implementation mistakes.",
    protects: ["SSH keys for logging into servers", "Signal and WhatsApp encryption keys", "Tor, WireGuard VPNs and Solana"],
    ifCracked:
      "Attackers could log into servers as their administrators, forge software-update signatures, and drain Solana wallets.",
  },
  5: {
    tagline: "G1's bigger sibling, where Ethereum's signatures live.",
    what:
      "BLS12-381 has two groups of points. G2 is the bigger one: its coordinates are pairs of numbers (complex-number style), so points are twice the size and maths there is slower. Ethereum puts validator signatures in G2 so public keys in G1 can stay small.",
    protects: ["Ethereum validator signatures", "Signature aggregation in light clients", "Zcash and other BLS systems"],
    ifCracked:
      "A BLS signature is the secret key times a hash of the message. Anyone who can solve discrete logs in G2 could pull a validator's secret key straight out of any signature it has ever published.",
  },
};
