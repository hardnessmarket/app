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
          A YES share pays 1 USDC if the assumption is shown broken by the deadline and nothing otherwise. A protocol, custodian or foundation
          whose losses in a break are roughly proportional to assets secured can buy YES sized to the loss it wants to offset.
        </p>
        <ul>
          <li><b>Payout timing.</b> YES is redeemable in the block the proof lands: the hedge pays when the event becomes public, not after a claims process.</li>
          <li><b>Basis.</b> The market pays on a proof of a discrete log on the curve. An implementation bug, a leaked key or a side channel in your own stack is not covered.</li>
          <li><b>Capacity.</b> Size is bounded by pool liquidity. The depth table on each market shows what a given size would cost.</li>
          <li><b>Counterparty.</b> Collateral is fully posted: every YES/NO pair is backed by 1 USDC held by the market. There is no insurer balance sheet, but there is smart-contract risk and USDC issuer risk.</li>
          <li><b>Roll.</b> Each market has one deadline. Continuous cover means rolling into a later market before expiry.</li>
        </ul>
        <p className="muted small">
          A NO position is the opposite trade: it pays if the assumption holds, which makes it a way to be paid for underwriting the assumption.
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
          Settlement is contract state, so other contracts can react to it in the same block, with no keeper or oracle in between. A rollup can stop
          finalising withdrawals when the curve under its verifier falls; a smart wallet can refuse ECDSA signatures and require a post-quantum key
          once secp256k1 does.
        </p>
        <Code lang="solidity" code={INTERFACE} />
        <p>
          For a switch, read the underlying proofs rather than a single market's outcome. A market's <code>yesWins()</code> only counts proofs at
          or before its own deadline. The registry's <code>firstBreakAt(curve)</code> and the anchor's <code>challengeSolvedAt()</code> are set
          once and never cleared, so they stay meaningful after every market on the curve has expired.
        </p>
        <Code lang="solidity" code={KILL_SWITCH} />
        <p>If you do want the market's own outcome, for example to settle a hedge, use both views:</p>
        <Code lang="solidity" code={MARKET_SCOPED} />
        <div className="notice notice--warn small">
          <b>Before wiring a switch to mainnet value:</b> verify the market's and registry's runtime bytecode against the published source, decide
          how a halted contract recovers, and remember that a public break proves the discrete log of one hash output, which is strong evidence
          of a general break but not the same thing. The contracts are unaudited and currently deployed on Sepolia only.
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
        The protocol pays no bounty. A breaker profits only by holding YES before the proof lands, so the money a break can earn is the YES
        liquidity on offer. A project that wants its assumption attacked funds that liquidity: adding a liquidity range above the current price
        posts YES for sale, which a breaker buys before revealing.
      </p>
      <ol className="steps">
        <li><div><b>Project</b> splits USDC into YES + NO and adds a liquidity range above the spot price. It keeps the NO.</div></li>
        <li><div><b>Breaker</b> finds the discrete log and checks it locally. Nothing is public yet.</div></li>
        <li><div><b>Breaker</b> buys YES through the pool in one transaction and waits for it to confirm.</div></li>
        <li><div><b>Breaker</b> submits the proof. The market resolves YES in that block and the breaker redeems each YES for 1 USDC.</div></li>
      </ol>
      <h3>Caveats</h3>
      <ul>
        <li><b>Disclosure is instant and total.</b> The scalar is public as soon as the proof transaction is broadcast, before it is mined. Anyone can copy it into their own submission or trade ahead of it; a breaker must take their position in an earlier, confirmed transaction.</li>
        <li><b>It must beat the exploit.</b> A breaker weighs the bounty against using the break quietly. For assumptions that secure large balances, liquidity on a market will rarely exceed exploit value. The market buys early, public disclosure only where it is the better deal.</li>
        <li><b>Liquidity can leave.</b> Providers can withdraw at any time, so a bounty is only as firm as the liquidity sitting in the pool when the breaker trades.</li>
        <li><b>No fee income.</b> The pool charges no LP fee. Bounty liquidity is a cost the project accepts, recovered only through the NO it keeps if the assumption holds.</li>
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
        Markets on the same assumption with different deadlines form a term structure. The YES price for deadline <i>T</i> estimates the
        probability of a proof by <i>T</i>; differences between deadlines isolate the risk in each window, and the curve's slope says how fast
        the market expects the assumption to erode. Comparing curves ranks assumptions by expected time to failure.
      </p>
      <p>
        With implied probabilities <i>p</i>₁ &lt; <i>p</i>₂ at deadlines <i>T</i>₁ &lt; <i>T</i>₂, the probability of a break inside the window,
        given none before it, is (<i>p</i>₂ − <i>p</i>₁) / (1 − <i>p</i>₁). A migration plan can set a trigger on that forward probability rather than on a
        single headline price.
      </p>
      <div className="table-wrap" style={{ margin: "18px 0" }}>
        <table className="data">
          <thead><tr><th>Assumption</th><th>Deadline</th><th className="num">P(break)</th></tr></thead>
          <tbody>
            {open.length ? open.map((m) => (
              <tr key={m.key}><td><a className="cell-title" href={`#/market/${m.key}`}>{curveById(m.curve).name}</a></td><td>{dateUtc(m.deadline)}</td><td className="num">{pct(m.price!)}</td></tr>
            )) : <tr><td colSpan={3} className="faint">No open markets loaded.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="muted small">
        Today's Sepolia deployment lists one deadline per curve, so there is no term structure yet, and testnet prices carry no information. Linked
        markets (same challenge, later deadline) are how further points on the curve are added.
      </p>
    </>
  );
}

export function Integrations({ section }: { section?: string }) {
  return (
    <DocLayout
      eyebrow="Integrations"
      title="Using hardness markets"
      lede="How projects use markets on their own assumptions: as bounties, as hedges, as onchain kill switches and as migration signals. All four rest on the same settlement rule."
      sections={SECTIONS}
      active={section}
      base="/integrations"
    />
  );
}
