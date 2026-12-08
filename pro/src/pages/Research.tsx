import type { ReactNode } from "react";

interface Proposal {
  id: string;
  title: string;
  family: string;
  body: ReactNode;
  evidence: ReactNode;
  verification: ReactNode;
  open: ReactNode;
}

const PROPOSALS: Proposal[] = [
  {
    id: "soundness",
    title: "Proof-system soundness",
    family: "Verifier stacks",
    body: (
      <p>
        Price the probability that a deployed proof system accepts a false proof. Fix a verifier contract (a specific Groth16, PLONK or STARK verifier
        at a specific address) and a statement that is false by construction. Any proof that verifier accepts for that statement is, by
        definition, a soundness failure, whatever its cause: broken cryptography, a circuit bug or a verifier bug.
      </p>
    ),
    evidence: "A proof π such that verify(vk, x_false, π) returns true",
    verification: "Call the fixed verifier. Cost is one verification, the same as the rollup pays.",
    open: "Choosing statements that are provably false yet exercise the same circuit paths as production; verifier upgrades; markets per circuit vs per verifier.",
  },
  {
    id: "umbrella",
    title: "Umbrella and component markets",
    family: "Market structure",
    body: (
      <p>
        An umbrella market resolves YES if any failure breaks a verifier stack. Component markets each isolate one cause: the discrete log on the
        pairing curve, a leak of the trusted-setup secret τ, the q-SDH assumption the scheme relies on. Because the umbrella pays whenever any
        component does, its price should be at least the highest component's. The spread between the two prices is the market's estimate of
        risk that no component captures, such as implementation bugs.
      </p>
    ),
    evidence: "Umbrella: any component's evidence, or a soundness failure. Components: their own evidence.",
    verification: "The umbrella reads the component markets' outcomes plus its own soundness check.",
    open: "Arbitrage bounds between umbrella and components; how to keep component definitions precise enough to settle.",
  },
  {
    id: "tau",
    title: "Ceremony secret (τ) leak",
    family: "Trusted setup",
    body: (
      <p>
        A KZG or Groth16 setup publishes powers of a secret τ hidden in the exponent, such as [τ]₁ = τ·G₁. Anyone who knows τ can forge proofs.
        A market resolves YES on submission of τ itself.
      </p>
    ),
    evidence: "A scalar τ with τ·G₁ equal to the published [τ]₁",
    verification: "One scalar multiplication on the setup's curve, as today's markets already do (BN254, BLS12-381 G1).",
    open: "Which ceremony transcript and which element to fix; a leak is not a discrete-log break, so it needs its own market.",
  },
  {
    id: "qsdh",
    title: "q-SDH",
    family: "Pairing assumptions",
    body: (
      <p>
        Given [τ]₁ … [τ^q]₁ and [τ]₂, the q-Strong Diffie–Hellman assumption says no one can output a pair (c, [1/(τ+c)]₁). Many SNARKs and KZG
        commitments rest on it. A solution is checkable with one pairing equation.
      </p>
    ),
    evidence: "A pair (c, P) with e(P, [τ]₂ + c·G₂) = e(G₁, G₂)",
    verification: "Two pairings via the EIP-197 (BN254) or EIP-2537 (BLS12-381) precompiles.",
    open: "Fixing the instance (an existing ceremony's powers); relation to the τ-leak market.",
  },
  {
    id: "hashes",
    title: "Hash collisions",
    family: "Hash functions",
    body: (
      <p>
        Markets on collision resistance of SHA-256, Keccak-256 and Poseidon (under fixed parameters). A collision needs no setup: two different
        inputs with the same digest are self-evidently a break. Second-preimage and preimage markets on fixed targets are possible variants.
      </p>
    ),
    evidence: "Two distinct messages m₁ ≠ m₂ with H(m₁) = H(m₂)",
    verification: "Two hash evaluations. SHA-256 has a precompile and Keccak-256 an opcode; Poseidon needs a Solidity implementation with pinned parameters.",
    open: "Reduced-round variants as a ladder; Poseidon parameter sets differ across deployments, so each needs its own market.",
  },
  {
    id: "rsa",
    title: "RSA-2048 factoring",
    family: "Integer factoring",
    body: (
      <p>
        A market on factoring a fixed 2048-bit modulus whose factors nobody knows, such as the RSA-2048 challenge number published by RSA Laboratories.
        Factoring is the canonical target for a large quantum computer running Shor's algorithm.
      </p>
    ),
    evidence: "Integers p, q > 1 with p · q = N",
    verification: "One big-integer multiplication and comparison, cheap in Solidity.",
    open: "Whether the published challenge number is trusted to have destroyed factors, or a modulus generated from public randomness is needed instead (harder to make with an unknown factorisation).",
  },
  {
    id: "lattices",
    title: "Lattice challenges",
    family: "Post-quantum assumptions",
    body: (
      <p>
        Lattice problems underpin ML-KEM and ML-DSA. Markets could fix published instances (for example from the SVP or LWE challenge series) at a
        dimension and bound, resolving on a vector or secret that meets them.
      </p>
    ),
    evidence: "A short vector meeting the norm bound, or an LWE secret consistent with the samples",
    verification: "Lattice membership and a norm check; cost grows with dimension and may need a succinct proof instead of direct checking.",
    open: "Instances at cryptographic size are far beyond direct onchain checking; the useful markets may be on smaller instances, as a ladder.",
  },
  {
    id: "pq",
    title: "Post-quantum signature forgery",
    family: "Post-quantum signatures",
    body: (
      <p>
        Markets on forging ML-DSA, SLH-DSA or Falcon signatures: a valid signature on a fixed challenge message under a fixed public key whose secret
        key nobody holds.
      </p>
    ),
    evidence: "A signature σ that verifies for (pk, m_challenge)",
    verification: "One signature verification in Solidity; costs vary widely by scheme.",
    open: "Generating a public key with no known secret key (nothing-up-my-sleeve keys) is the central design problem.",
  },
  {
    id: "ladders",
    title: "Ladders of smaller instances",
    family: "Market structure",
    body: (
      <p>
        Markets on deliberately weakened instances (ECDLP on 60-, 80- and 100-bit groups, reduced-round hashes, smaller moduli) give a price for
        each rung. Unlike a challenge ladder, which records which rungs have fallen, a market ladder gives forward prices for rungs not yet
        broken, and so a measure of expected progress.
      </p>
    ),
    evidence: "The same evidence as the full-size market, on the smaller instance",
    verification: "As for the full-size market; small curves may need generic arithmetic rather than precompiles.",
    open: "Choosing rungs that are informative; relation to published ladders such as arXiv 2508.14011.",
  },
];

export function Research() {
  return (
    <div className="wrap page">
      <div className="page-head">
        <p className="eyebrow">Research and roadmap</p>
        <h1>Proposed market types</h1>
        <p className="lede">
          The live protocol prices one family of assumption: elliptic-curve discrete log, on six groups. The design generalises to any assumption
          whose break can be checked onchain. These are proposals under research.
        </p>
        <div className="notice notice--warn" style={{ marginTop: 22, maxWidth: "72ch" }}>
          <b>Nothing on this page is deployed.</b> None of these markets exist and none can be traded. Designs, verification costs and feasibility
          are open questions and may change or be dropped.
        </div>
      </div>

      <div>
        {PROPOSALS.map((p) => (
          <article className="proposal" key={p.id} id={p.id}>
            <div className="proposal__meta">
              <span className="tag">Proposed</span>
              <span className="label">{p.family}</span>
            </div>
            <div>
              <h3>{p.title}</h3>
              {p.body}
              <dl>
                <dt>Evidence of a break</dt><dd>{p.evidence}</dd>
                <dt>Onchain check</dt><dd>{p.verification}</dd>
                <dt>Open questions</dt><dd className="muted">{p.open}</dd>
              </dl>
            </div>
          </article>
        ))}
      </div>

      <section className="section" style={{ marginTop: 32 }}>
        <div className="quote-row">
          <div>
            <p className="eyebrow">Design principle</p>
            <p className="quote">If the break can be checked by a contract, it can be priced without an oracle.</p>
          </div>
          <div className="muted">
            <p>
              Each proposal keeps the property that makes today's markets trustworthy: the evidence of a break is a short object the contract verifies
              itself, and the challenge it answers was fixed in public before anyone could know its solution.
            </p>
            <p>Feedback and proposals are welcome on <a href="https://github.com/hardnessmarket" target="_blank" rel="noreferrer">GitHub</a>.</p>
          </div>
        </div>
      </section>
    </div>
  );
}
