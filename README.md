# Hardnessmarket web

A playful front end for [Hardnessmarket](../hardnessmarket): predict whether elliptic-curve cryptography gets broken before a deadline.

- **Live mode:** reads markets from the chain, trades through `swap`, and supports split, merge, redeem, `submitProof` and public breaks.
- **Demo mode:** with no deployment configured, the app shows made-up markets and play money.

## Run it

```sh
npm install
npm run dev
```

## Which contracts it talks to

The app fetches `public/markets.json` at runtime:

```json
{
  "chainId": 11155111,
  "rpcUrl": "https://ethereum-sepolia-rpc.publicnode.com",
  "registry": "0x…",
  "markets": ["0x…2a80", "0x…2a80"]
}
```

- `chainId` must be `1` (mainnet) or `11155111` (Sepolia), matching `src/Chains.sol`.
- `VITE_RPC_URL` overrides `rpcUrl`.
- If the file is missing or lists no markets, the app shows demo data.

See `public/markets.example.json`.

## Local testing

```sh
anvil --chain-id 11155111 --hardfork osaka
node scripts/deploy-local.mjs          # needs a Foundry build in ../hardnessmarket (forge build)
npm run dev
```

This runs a standalone local chain with Sepolia's chain ID, so it doesn't depend on any public RPC. Because the chain has no USDC or PoolManager, the deploy script first:

- installs a 6-decimal test dollar at Sepolia's USDC address;
- installs a freshly compiled Uniswap v4 PoolManager at Sepolia's PoolManager address, and Multicall3 at its usual address;
- mines 300 blocks, because each market seeds its challenge from the block hash 256 blocks back.

You can fork Sepolia instead with `anvil --fork-url <rpc> --hardfork osaka`, and the script then uses the real USDC and PoolManager. The fork needs an RPC that serves historical state. Free public endpoints such as publicnode only keep recent state, so a fork from them breaks after about 25 minutes.

Either way, the script then:

- deploys a `PublicBreakRegistry`;
- mines CREATE2 salts for the hook address;
- deploys seven markets, including a linked market, a 10-minute market and the test suite's `KnownKeyMarket` fixture, which accepts scalar 1;
- seeds liquidity;
- gives Anvil account #1 10,000 USDC;
- writes `public/markets.json` and `.env.local` (both gitignored).

In dev mode, **use local test account** connects that Anvil account without a wallet extension.

To exercise resolution:

```sh
# NO wins: move past the 10-minute market's deadline
cast rpc evm_increaseTime 700 && cast rpc evm_mine
```

```sh
# YES wins: anyone submits the fixture's known proof
cast send <KnownKey fixture> "submitProof(uint256)" 1 --private-key <anvil account #2>
```

## How it works

- **Prices** come from the pool's `slot0`, read with the PoolManager's `extsload`.
- **Quotes** are exact when the market can already pull your input: the app simulates `swap` with `minOutput = 0`. Otherwise they are spot estimates.
- **Before sending a trade,** the app re-simulates for a fresh quote and applies your slippage limit to set `minOutput`.
- **Approvals** cover only the amount you are trading.
- **Volume and liquidity** come from event logs: the market's `Trade` events, and the PoolManager's `ModifyLiquidity` events for this pool. Set `fromBlock` in `markets.json` to the deployment block, because many public nodes limit how far back a log search can go.
- **Liquidity is permissionless.** Anyone can add a range while trading is open and withdraw at any time. The contract keys each position by the provider's address (the position salt), and the app uses that to show each wallet its own positions. Withdrawals made while trading is open require at least 99% of what the position holds now.
- **Challenges** are re-derived in the browser with `@noble/curves` (RFC 9380 `hash_to_curve`) and compared with the contract's `challengePoint()`. BN254 needs gnark-crypto.
- **Private-key guesses** are checked locally against the on-chain point for every curve. Nothing is sent unless the guess matches.

## Updating ABIs

```sh
(cd ../hardnessmarket && forge build) && node scripts/sync-abi.mjs
```

The contracts have **not been audited**.
