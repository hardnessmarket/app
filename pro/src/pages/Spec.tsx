import { useApp } from "../chain/AppData";
import { BUNDLED } from "../chain/config";
import { Code, Hex } from "../components/ui";
import { GITHUB } from "../components/Layout";
import { CURVES, curveById, dstFor } from "../lib/curves";
import { dateUtc } from "../lib/format";
import { DocLayout, type DocSection } from "./DocLayout";

const DERIVE = `// HardnessMarket constructor, for a new (anchor) market
bytes32 entropy = blockhash(block.number - 256);   // oldest block hash the EVM exposes
require(entropy != 0);
seed = entropy;
challenge = Curves.derive(
    curve,
    keccak256(abi.encode("challenge", address(this), curve, entropy))
);
// Curves.derive: hash_to_curve(challengeHash || I2OSP(counter, 32), DST)
// with DST = "HARDNESSMARKET_" || suite ID and counter = 0. The counter
// advances only if the output is the identity, which has negligible probability.`;

const VERIFY_JS = `import { secp256k1_hasher } from "@noble/curves/secp256k1";

const msg = new Uint8Array(64);
msg.set(challengeHash, 0);              // 32 bytes; the last 32 stay zero
const P = secp256k1_hasher.hashToCurve(msg, {
  DST: "HARDNESSMARKET_secp256k1_XMD:SHA-256_SSWU_RO_",
}).toAffine();
// P.x, P.y equal the market's challengePoint()`;

const SIDES: [string, string, string, string][] = [
  ["BuyYes (0)", "USDC", "Buys YES with the input", "YES received"],
  ["SellYes (1)", "YES", "Sells the YES", "USDC received"],
  ["BuyNo (2)", "USDC", "Splits the input into pairs, keeps NO, sells the YES", "USDC rebate, on top of the NO"],
  ["SellNo (3)", "NO", "Buys matching YES and merges the pairs", "USDC received after paying for the YES"],
];

function Addresses() {
  const { markets, deployment } = useApp();
  const dep = deployment ?? BUNDLED;
  const byAddr = new Map(markets.map((m) => [m.address.toLowerCase(), m]));
  return (
    <>
      <p>
        Network: Sepolia (chain id {dep.chainId}). Deployment block {dep.fromBlock?.toLocaleString("en-US") ?? "—"}. These addresses are read from
        the app's deployment file; the curve and deadline columns come from the contracts once loaded.
      </p>
      <table className="kv">
        <tbody>
          <tr><th>PublicBreakRegistry</th><td><Hex value={dep.registry} kind="address" what="registry" /></td></tr>
          <tr><th>USDC (Circle, Sepolia)</th><td><Hex value="0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238" kind="address" what="USDC" /></td></tr>
          <tr><th>Uniswap v4 PoolManager</th><td><Hex value="0xE03A1074c86CFeDd5C142C4F04F1a1536e203543" kind="address" what="PoolManager" /></td></tr>
        </tbody>
      </table>
      <div className="table-wrap" style={{ marginTop: 18 }}>
        <table className="data">
          <thead><tr><th>Market</th><th>Curve</th><th>Deadline</th></tr></thead>
          <tbody>
            {dep.markets.map((a) => {
              const m = byAddr.get(a.toLowerCase());
              return (
                <tr key={a}>
                  <td><Hex value={a} short kind="address" what="market" /></td>
                  <td>{m ? <a href={`#/market/${m.key}`}>{curveById(m.curve).name}</a> : <span className="faint">—</span>}</td>
                  <td className="nowrap">{m ? dateUtc(m.deadline) : <span className="faint">—</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="xs faint">Market addresses are mined so their low 14 bits equal 0x2a80, the Uniswap v4 hook permission flags the market uses.</p>
    </>
  );
}

const SECTIONS: DocSection[] = [
  {
    id: "contracts",
    title: "Contracts",
    body: (
      <>
        <p>The protocol is three contracts, with no owner, admin key, upgrade path or pause.</p>
        <table className="kv">
          <tbody>
            <tr><th>HardnessMarket</th><td>One market: one curve, one deadline, one YES/USDC Uniswap v4 pool for which it is the hook. Holds the challenge point, verifies <code>submitProof</code>, mints and redeems shares, and routes all swaps and liquidity changes.</td></tr>
            <tr><th>PublicBreakRegistry</th><td>One per network. Verifies public breaks and records the first one per curve in <code>firstBreakAt(curve)</code>.</td></tr>
            <tr><th>Share</th><td>The YES and NO ERC-20 tokens, 6 decimals like USDC, created by each market's constructor. Only the market mints and burns them.</td></tr>
          </tbody>
        </table>
        <p className="small muted" style={{ marginTop: 14 }}>Source: <a href={`${GITHUB}/protocol`} target="_blank" rel="noreferrer">github.com/hardnessmarket/protocol</a>. Solidity 0.8.26, Osaka hard fork (EIP-2537 BLS12-381 precompiles).</p>
      </>
    ),
  },
  {
    id: "settlement",
    title: "Settlement rules",
    body: (
      <>
        <p>A market resolves <b>YES</b> as soon as either condition holds, with the proof's block timestamp at or before <code>deadline</code>:</p>
        <ul>
          <li>its anchor records a valid solution of the shared challenge (<code>challengeSolvedAt() ≤ deadline</code>), or</li>
          <li>its registry records a public break on its curve (<code>firstBreakAt(curve) ≤ deadline</code>).</li>
        </ul>
        <p>
          It resolves <b>NO</b> once the block timestamp exceeds <code>deadline</code> with neither recorded in time. A proof accepted later cannot
          change a NO result, but it still settles markets with later deadlines. The order in which breaks were discovered does not matter: only
          the timestamps of successful onchain submissions count.
        </p>
        <Code lang="solidity" code={`function trading()  public view returns (bool) { return block.timestamp <= deadline && !yesWins(); }
function resolved() public view returns (bool) { return block.timestamp > deadline || yesWins(); }
function yesWins()  public view returns (bool) {
    uint256 solvedAt = challengeSolvedAt();
    if (solvedAt != 0 && solvedAt <= deadline) return true;
    uint256 publishedAt = publicBreakRegistry.firstBreakAt(curve);
    return publishedAt != 0 && publishedAt <= deadline;
}`} />
        <p>There is no settlement transaction. Trading closes and redemption opens in the block that makes <code>resolved()</code> true.</p>
        <table className="kv">
          <tbody>
            <tr><th>YES wins</th><td><code>redeem(amount)</code>: 1 YES → 1 USDC</td></tr>
            <tr><th>NO wins</th><td><code>redeem(amount)</code>: 1 NO → 1 USDC</td></tr>
            <tr><th>Any time</th><td><code>merge(amount)</code>: 1 YES + 1 NO → 1 USDC</td></tr>
            <tr><th>While trading</th><td><code>split(amount)</code>: 1 USDC → 1 YES + 1 NO</td></tr>
          </tbody>
        </table>
      </>
    ),
  },
  {
    id: "challenge",
    title: "Challenge construction",
    body: (
      <>
        <p>
          The challenge is a point P in the curve's prime-order group whose discrete log nobody knows, because nobody chose it: it is a hash of
          data fixed before the market existed.
        </p>
        <Code lang="solidity" code={DERIVE} />
        <ol className="steps">
          <li><div><b>Seed.</b> <code>blockhash(block.number − 256)</code> at deployment, stored as <code>seed()</code>. Including the market address and curve id means two markets deployed in the same block never share a challenge.</div></li>
          <li><div><b>Challenge hash.</b> <code>keccak256(abi.encode("challenge", market, curve, seed))</code>. The string is ABI-encoded as a dynamic <code>string</code>.</div></li>
          <li><div><b>Message.</b> The 32-byte hash followed by a 32-byte big-endian counter, zero in practice: 64 bytes.</div></li>
          <li><div><b>Point.</b> RFC 9380 <code>hash_to_curve</code> (the random-oracle variant, not <code>encode_to_curve</code>) under the curve's suite, with DST <code>"HARDNESSMARKET_" ‖ suite ID</code>.</div></li>
        </ol>
        <p>
          Coordinates are stored as two 256-bit words each (<code>hi &lt;&lt; 256 | lo</code>); BLS12-381 G2 coordinates are elements of F<sub>p²</sub>,
          stored as real and imaginary parts. <code>challengePoint()</code> returns all eight words. The challenge can be checked with any
          mainstream RFC 9380 library; every market page re-derives it in the browser.
        </p>
        <Code lang="javascript" code={VERIFY_JS} />
      </>
    ),
  },
  {
    id: "curves",
    title: "Curves and suites",
    body: (
      <>
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Id</th><th>Group</th><th>Suite</th><th>Map</th></tr></thead>
            <tbody>
              {CURVES.map((c) => (
                <tr key={c.id}>
                  <td className="mono">{c.id}</td>
                  <td className="nowrap cell-title">{c.name}</td>
                  <td className="mono xs">{c.suite}</td>
                  <td className="small muted">{c.map}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small muted">
          RFC 9380 defines every suite except BN254's, which is built by the rules of RFC 9380 §8.9 and matches gnark-crypto. edwards25519 needs
          SHA-512, which has no EVM precompile, so it is the most expensive curve to derive (about 0.6M gas). Market DSTs are, for example,
          <code> {dstFor(0)}</code>.
        </p>
      </>
    ),
  },
  {
    id: "public-breaks",
    title: "Public breaks",
    body: (
      <>
        <p>
          A market's own challenge is one point. A public break widens what counts: anyone can call
          <code> PublicBreakRegistry.submit(curve, message, dst, scalar)</code> with any message and any non-empty DST. The registry hashes the exact
          message bytes to the curve with the curve's suite (no market prefix, no counter), rejects the identity, and checks that
          scalar·G equals the result.
        </p>
        <ul>
          <li>No point, commitment or registration is needed in advance. Because the registry derives the point itself, nobody can submit a point whose discrete log they generated.</li>
          <li>The first accepted submission per curve sets <code>firstBreakAt(curve)</code> permanently and emits <code>PublicBreakRecorded</code> with the transcript and scalar. Later submissions revert.</li>
          <li>It resolves YES every market on that curve, on that registry, whose deadline is at or after the recorded timestamp.</li>
          <li>BLS12-381 G1 and G2 are separate groups with separate records.</li>
          <li>It proves the discrete log of one hash output, not that an attack works on every point. A paper or a post settles nothing until someone submits the proof.</li>
        </ul>
        <p>Example: message <code>p-256 is broken</code>, DST <code>ECDLP-PROOF-V01-with-P256_XMD:SHA-256_SSWU_RO_</code>, curve 1.</p>
      </>
    ),
  },
  {
    id: "anchors",
    title: "Anchors and linked markets",
    body: (
      <>
        <p>
          To offer the same unsolved challenge with another deadline, a market is deployed with an existing market as its <code>anchor</code>. The
          linked market copies the anchor's seed and challenge point, uses the same curve and registry, and applies its own deadline.
        </p>
        <ul>
          <li>Proofs go to the anchor: <code>submitProof</code> on a linked market reverts with <code>OnlyAnchor</code>. One accepted proof settles every market sharing the challenge, each against its own deadline.</li>
          <li>An anchor accepts a solution after its own deadline, because a linked market may expire later.</li>
          <li>A linked market can only be created while the anchor's challenge is unsolved.</li>
          <li>The constructor checks the values the anchor reports, not that its code is HardnessMarket. Verify the anchor's bytecode before trading a linked market.</li>
        </ul>
        <p>Linked markets are how a term structure is built on one challenge: same evidence, several deadlines.</p>
      </>
    ),
  },
  {
    id: "trading",
    title: "Trading and liquidity",
    body: (
      <>
        <p>
          <code>swap(side, amount, minOutput, recipient)</code> trades against the market's YES/USDC pool. All four sides use the same pool. Amounts
          are in 6-decimal base units. A partial fill or a missed <code>minOutput</code> reverts the whole transaction; a trade the pool cannot
          fill reverts with <code>PriceLimit</code>.
        </p>
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Side</th><th>Send</th><th>Effect</th><th>minOutput bounds</th></tr></thead>
            <tbody>{SIDES.map(([a, b, c, d]) => <tr key={a}><td className="mono nowrap">{a}</td><td>{b}</td><td className="muted">{c}</td><td className="muted">{d}</td></tr>)}</tbody>
          </table>
        </div>
        <p>
          <code>liquidity(lower, upper, change, minDelta0, minDelta1)</code> adds (positive change) or withdraws (negative) a concentrated-liquidity
          range. Anyone can add while trading is open and withdraw at any time, before or after settlement. Each provider's positions are
          kept apart by using the provider's address as the position salt. The pool charges no LP fee.
        </p>
        <p>
          The pool's fee is zero. If Uniswap governance enables a protocol fee in one direction, swaps in that direction revert with
          <code> ProtocolFeeEnabled</code> rather than pay it (BuyYes and SellNo share one direction; SellYes and BuyNo the other).
        </p>
      </>
    ),
  },
  { id: "addresses", title: "Deployed addresses", body: <Addresses /> },
  {
    id: "risks",
    title: "Security assumptions and risks",
    body: (
      <>
        <ul>
          <li><b>No audit.</b> The contracts have not been independently audited. They are deployed on Sepolia testnet only.</li>
          <li><b>Proof exposure.</b> A pending proof transaction reveals the scalar before inclusion. Others can copy it or trade ahead of it. A swap ordered after a qualifying proof reverts. <code>minOutput</code> bounds price, not ordering.</li>
          <li><b>Scope of a break.</b> Markets settle only on a valid discrete log of a supported hash-to-curve output. Implementation bugs, leaked keys and side channels are out of scope, as are breaks published only off-chain.</li>
          <li><b>Bytecode trust.</b> A market trusts the registry and, if linked, the anchor it was deployed with. Verify both against the published source.</li>
          <li><b>Chain and asset dependencies.</b> Settlement assumes Ethereum stays live and canonical, USDC stays transferable, and the Uniswap v4 PoolManager behaves as specified.</li>
          <li><b>Liquidity.</b> Providers can withdraw at any time. Prices on thin pools move sharply and say little.</li>
          <li><b>Challenge honesty.</b> The challenge is only as unpredictable as the block hash it uses. Anyone can, and the app does, re-derive each challenge from public data.</li>
          <li><b>Interface.</b> This site reads the chain through a public RPC endpoint and shows what it returns. Simulate and check transactions in your wallet.</li>
        </ul>
      </>
    ),
  },
];

export function Spec({ section }: { section?: string }) {
  return (
    <DocLayout
      eyebrow="Specification"
      title="Protocol specification"
      lede="Settlement rules, challenge construction, public breaks, linked markets, deployed addresses and risks, as implemented in the protocol contracts."
      sections={SECTIONS}
      active={section}
      base="/spec"
    />
  );
}
