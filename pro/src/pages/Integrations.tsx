import { useApp } from "../chain/AppData";
import { Code } from "../components/ui";
import { curveById } from "../lib/curves";
import { dateUtc, pct } from "../lib/format";
import { DocLayout, type DocSection } from "./DocLayout";

const INTERFACE = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

// The subset of HardnessMarket and PublicBreakRegistry a consumer needs.
// Curve ids: 0 secp256k1, 1 P-256, 2 BLS12-381 G1,
//            3 BN254 G1, 4 edwards25519, 5 BLS12-381 G2.
interface IHardnessMarket {
    // Deadline passed, or YES already won.
    function resolved() external view returns (bool);
    // A proof was accepted at or before this market's deadline.
    function yesWins() external view returns (bool);
    function deadline() external view returns (uint256);
    function curve() external view returns (uint8);
    // The market that holds the challenge (itself unless linked).
    function anchor() external view returns (address);
    // Zero until the challenge is solved. Read it on the anchor.
    function challengeSolvedAt() external view returns (uint256);
    function publicBreakRegistry() external view returns (address);
}

interface IPublicBreakRegistry {
    // Zero until a public break on this curve is recorded.
    function firstBreakAt(uint8 curve) external view returns (uint256);
}`;

const KILL_SWITCH = `// Halts withdrawals once secp256k1 is shown broken onchain.
contract GuardedVault {
    IHardnessMarket public immutable market;       // any secp256k1 market
    IPublicBreakRegistry public immutable registry;
    uint8 public immutable curveId;

    constructor(IHardnessMarket market_) {
        market = market_;
        registry = IPublicBreakRegistry(market_.publicBreakRegistry());
        curveId = market_.curve();
    }

    /// True once any proof of a break is recorded, whatever the market's deadline.
    function assumptionBroken() public view returns (bool) {
        return registry.firstBreakAt(curveId) != 0
            || IHardnessMarket(market.anchor()).challengeSolvedAt() != 0;
    }

    modifier whileAssumptionHolds() {
        require(!assumptionBroken(), "secp256k1 broken: withdrawals halted");
        _;
    }

    function withdraw(uint256 amount) external whileAssumptionHolds {
        // ...
    }
}`;

const MARKET_SCOPED = `// Deadline-scoped: true only if the break landed at or before this market's deadline.
// After a NO resolution, yesWins() stays false even if a break is proven later.
bool brokenInWindow = market.resolved() && market.yesWins();`;

const SECTIONS: DocSection[] = [
  {
    id: "bounties",
    title: "Bounties via liquidity",
    body: <Bounties />,
  },
  {
    id: "hedging",
    title: "Hedging",
    body: (
      <>
        <p>
          A YES share pays 1 USDC if the assumption is proven broken by the deadline, and nothing otherwise. If a break would cost you roughly in
          proportion to the assets you secure, as it would a protocol, custodian or foundation, you can buy enough YES to offset that loss.
        </p>
        <ul>
          <li><b>Payout timing.</b> YES can be redeemed in the block the proof lands. The hedge pays the moment the break is public, with no claims process.</li>
          <li><b>What's covered.</b> The market pays only on a proven discrete log on the curve. A bug, a leaked key or a side channel in your own systems is not covered.</li>
          <li><b>Size.</b> How much you can buy depends on the pool's liquidity. Each market's depth table shows what a given size would cost.</li>
          <li><b>Counterparty.</b> Every YES and NO pair is backed by 1 USDC held in the market contract, so there is no insurer who might fail to pay. The remaining risks are bugs in the contracts and the USDC issuer.</li>
          <li><b>Rolling.</b> Each market has one deadline. For continuous cover, move into a later market before the current one expires.</li>
        </ul>
        <p className="muted small">
          NO is the opposite trade. It pays if the assumption holds, so holding NO is a way to be paid for underwriting it.
        </p>
      </>
    ),
  },
  {
    id: "kill-switches",
    title: "Kill switches",
    body: (
      <>
        <p>
          A market's outcome is ordinary contract state, so other contracts can read it and react in the same block, with no keeper or oracle in
          between. A rollup can stop finalising withdrawals once the curve under its verifier is broken. A smart wallet can stop accepting ECDSA
          signatures and require a post-quantum key once secp256k1 is.
        </p>
        <Code lang="solidity" code={INTERFACE} />
        <p>
          For a kill switch, read the proofs themselves, not one market's outcome. A market's <code>yesWins()</code> only counts proofs that land
          by its own deadline, so it stays false after that market resolves NO. The registry's <code>firstBreakAt(curve)</code> and the
          anchor's <code>challengeSolvedAt()</code> are set once and never cleared, so they keep working after every market on the curve has expired.
        </p>
        <Code lang="solidity" code={KILL_SWITCH} />
        <p>When you do want one market's outcome, for example to settle a hedge, check both views:</p>
        <Code lang="solidity" code={MARKET_SCOPED} />
        <div className="notice notice--warn small">
          <b>Before connecting a switch to real funds:</b> check the market's and registry's deployed bytecode against the published source, and
          decide how a halted contract recovers. A public break proves the discrete log of one hash output. That is strong evidence of a general
          break, but not proof of one. The contracts are unaudited and deployed only on Sepolia.
        </div>
      </>
    ),
  },
  {
    id: "migration",
    title: "Migration signals",
    body: <Migration />,
  },
];

function Bounties() {
  return (
    <>
      <p>
        The protocol pays no bounty itself. Whoever breaks an assumption profits only by buying YES before the proof lands, so the reward for a
        break is the YES on offer in the pool. A project that wants its assumption tested funds that reward: liquidity added above the current
        price puts YES up for sale, and the breaker buys it before revealing the proof.
      </p>
      <ol className="steps">
        <li><div><b>The project</b> converts USDC into YES and NO, then adds the YES as liquidity above the current price. It keeps the NO.</div></li>
        <li><div><b>The breaker</b> finds the discrete log and checks it privately. Nothing is public yet.</div></li>
        <li><div><b>The breaker</b> buys YES from the pool and waits for that trade to confirm.</div></li>
        <li><div><b>The breaker</b> submits the proof. The market resolves YES in that block, and each YES redeems for 1 USDC.</div></li>
      </ol>
      <h3>Caveats</h3>
      <ul>
        <li><b>Disclosure is instant and complete.</b> The proof is public as soon as its transaction is broadcast, before it is mined. Anyone can copy it or trade ahead of it, so a breaker must buy YES in an earlier transaction that has already confirmed.</li>
        <li><b>It has to beat the exploit.</b> A breaker can also use the break quietly. Where an assumption secures large balances, market liquidity will rarely match what an attack could take. The bounty only wins early, public disclosure where it is the better deal.</li>
        <li><b>Liquidity can leave.</b> Providers can withdraw at any time, so a bounty is only as large as the liquidity in the pool when the breaker trades.</li>
        <li><b>No fee income.</b> The pool charges no fee, so bounty liquidity earns nothing. The project gets its money back only through the NO it keeps, and only if the assumption holds.</li>
      </ul>
    </>
  );
}

function Migration() {
  const { markets } = useApp();
  const open = markets.filter((m) => m.status === "open" && m.price !== null).sort((a, b) => a.curve - b.curve || a.deadline - b.deadline);
  return (
    <>
      <p>
        Markets on the same assumption with different deadlines form a term structure. The YES price for a deadline estimates the chance of a
        proof by that date. The difference between two deadlines is the risk in the window between them, and the slope shows how fast the
        market expects the assumption to weaken. Comparing assumptions ranks them by how soon they are expected to fail.
      </p>
      <p>
        Given implied probabilities <i>p</i>₁ and <i>p</i>₂ at deadlines <i>T</i>₁ &lt; <i>T</i>₂, the chance of a break between them, given none
        by <i>T</i>₁, is (<i>p</i>₂ − <i>p</i>₁) / (1 − <i>p</i>₁). A migration plan can trigger on that forward probability instead of on a single
        headline price.
      </p>
      <div className="table-wrap" style={{ margin: "18px 0" }}>
        <table className="data">
          <thead><tr><th>Assumption</th><th>Deadline</th><th className="num">P(break)</th></tr></thead>
          <tbody>
            {open.length ? open.map((m) => (
              <tr key={m.key}><td><a className="cell-title" href={`#/market/${m.key}`}>{curveById(m.curve).name}</a></td><td>{dateUtc(m.deadline)}</td><td className="num">{pct(m.price!)}</td></tr>
            )) : <tr><td colSpan={3} className="faint">No open markets have loaded.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="muted small">
        The Sepolia deployment has one deadline per curve, so there is no term structure yet, and testnet prices carry no information. More
        deadlines are added as linked markets, which reuse an existing challenge with a later deadline.
      </p>
    </>
  );
}

export function Integrations({ section }: { section?: string }) {
  return (
    <DocLayout
      eyebrow="Integrations"
      title="Using hardness markets"
      lede="Four ways a project can use a market on an assumption it depends on: as a bounty, a hedge, an onchain kill switch or a migration signal. All four rely on the same settlement rule."
      sections={SECTIONS}
      active={section}
      base="/integrations"
    />
  );
}
