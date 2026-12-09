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
        Price the chance that a deployed proof system accepts a false proof. Fix one verifier contract (a specific Groth16, PLONK or STARK verifier
        at a specific address) and a statement that is false by construction. If that verifier ever accepts a proof of the statement, soundness
        has failed, whatever the cause: broken cryptography, a circuit bug or a verifier bug.
      </p>
    ),
    evidence: "A proof π such that verify(vk, x_false, π) returns true",
    verification: "Call the fixed verifier. It costs one verification, the same as the rollup pays.",
    open: "How to choose statements that are provably false but exercise the same circuit paths as production. How to handle verifier upgrades. Whether to run one market per circuit or per verifier.",
  },
  {
    id: "umbrella",
    title: "Umbrella and component markets",
    family: "Market structure",
    body: (
      <p>
        An umbrella market resolves YES if anything breaks a verifier stack. Component markets each cover one cause: the discrete log on the
        pairing curve, a leak of the trusted-setup secret τ, or the q-SDH assumption the scheme relies on. The umbrella pays whenever any
        component does, so its price should be at least the highest component's. The gap between them is the market's estimate of the risk no
        component covers, such as implementation bugs.
      </p>
    ),
    evidence: "Umbrella: any component's evidence, or a soundness failure. Components: their own evidence.",
    verification: "The umbrella reads the component markets' outcomes plus its own soundness check.",
    open: "How tightly arbitrage links the umbrella and component prices. How to define components precisely enough to settle.",
  },
  {
    id: "tau",
    title: "Ceremony secret (τ) leak",
    family: "Trusted setup",
    body: (
      <p>
        A KZG or Groth16 setup publishes powers of a secret τ hidden in the exponent, such as [τ]₁ = τ·G₁. Anyone who knows τ can forge proofs.
        The market resolves YES when someone submits τ itself.
      </p>
    ),
    evidence: "A scalar τ with τ·G₁ equal to the published [τ]₁",
    verification: "One scalar multiplication on the setup's curve, as today's markets already do (BN254, BLS12-381 G1).",
    open: "Which ceremony transcript and which element to fix. A leak is not a discrete-log break, so it needs its own market.",
  },
  {
    id: "qsdh",
    title: "q-SDH",
    family: "Pairing assumptions",
    body: (
      <p>
        Given [τ]₁ … [τ^q]₁ and [τ]₂, the q-Strong Diffie–Hellman assumption says no one can output a pair (c, [1/(τ+c)]₁). Many SNARKs and KZG
        commitments rely on it. One pairing equation checks a solution.
      </p>
    ),
    evidence: "A pair (c, P) with e(P, [τ]₂ + c·G₂) = e(G₁, G₂)",
    verification: "Two pairings via the EIP-197 (BN254) or EIP-2537 (BLS12-381) precompiles.",
    open: "Which instance to fix, such as an existing ceremony's powers. How it relates to the τ-leak market.",
  },
  {
    id: "hashes",
    title: "Hash collisions",
    family: "Hash functions",
    body: (
      <p>
        Markets on the collision resistance of SHA-256, Keccak-256 and Poseidon (with fixed parameters). A collision needs no setup: two different
        inputs with the same digest are a break on their face. Preimage and second-preimage markets on fixed targets are possible variants.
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
        Factoring is the classic target for a large quantum computer running Shor's algorithm.
      </p>
    ),
    evidence: "Integers p, q > 1 with p · q = N",
    verification: "One big-integer multiplication and comparison, cheap in Solidity.",
    open: "Whether to trust that the factors of the published challenge number were destroyed, or to generate a modulus from public randomness instead, which is harder to do while keeping the factors unknown.",
  },
  {
    id: "lattices",
    title: "Lattice challenges",
    family: "Post-quantum assumptions",
    body: (
      <p>
        ML-KEM and ML-DSA rest on lattice problems. A market could fix a published instance (for example from the SVP or LWE challenge series) at a
        given dimension and bound, and resolve on a vector or secret that meets it.
      </p>
    ),
    evidence: "A short vector meeting the norm bound, or an LWE secret consistent with the samples",
    verification: "Check lattice membership and the norm. Cost grows with dimension, so large instances may need a succinct proof instead.",
    open: "Instances at cryptographic size are far too large to check onchain directly. The useful markets may be smaller instances, as a ladder.",
  },
  {
    id: "pq",
    title: "Post-quantum signature forgery",
    family: "Post-quantum signatures",
    body: (
      <p>
        Markets on forging ML-DSA, SLH-DSA or Falcon signatures. A break is a valid signature on a fixed message, under a fixed public key whose
        secret key nobody holds.
      </p>
    ),
    evidence: "A signature σ that verifies for (pk, m_challenge)",
    verification: "One signature verification in Solidity. Cost varies widely by scheme.",
    open: "The main design problem is generating a public key that provably has no known secret key.",
  },
  {
    id: "ladders",
    title: "Ladders of smaller instances",
    family: "Market structure",
    body: (
      <p>
        Markets on deliberately weakened instances (ECDLP on 60-, 80- and 100-bit groups, reduced-round hashes, smaller moduli) put a price on
        each rung. A challenge ladder only records which rungs have fallen. A market ladder also prices the rungs still standing, which
        measures expected progress.
      </p>
    ),
    evidence: "The same evidence as the full-size market, on the smaller instance",
    verification: "As for the full-size market. Small curves may need generic arithmetic instead of precompiles.",
    open: "Which rungs are most informative. How they relate to published ladders such as arXiv 2508.14011.",
  },
];

export function Research() {
  return (
    <div className="wrap page">
      <div className="page-head">
        <p className="eyebrow">Research and roadmap</p>
        <h1>Proposed market types</h1>
        <p className="lede">
          Today the protocol prices one kind of assumption: the elliptic-curve discrete log, on six groups. The same design works for any
          assumption whose break a contract can check. These proposals are under research.
        </p>
        <div className="notice notice--warn" style={{ marginTop: 22, maxWidth: "72ch" }}>
          <b>Nothing on this page is deployed.</b> None of these markets exist, and none can be traded. Designs, costs and feasibility are still
          open, and any proposal may change or be dropped.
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
              Each proposal keeps what makes today's markets trustworthy. The evidence of a break is short enough for the contract to verify itself,
              and the challenge was fixed in public before anyone could know the answer.
            </p>
            <p>Feedback and proposals are welcome on <a href="https://github.com/hardnessmarket" target="_blank" rel="noreferrer">GitHub</a>.</p>
          </div>
        </div>
      </section>
    </div>
  );
}
