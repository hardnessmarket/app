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
- `fromBlock` is the first market's deployment block. Chain scans start there.
- `subgraphUrl` (optional) is the Hardnessmarket subgraph's query URL; `VITE_SUBGRAPH_URL` overrides it. See [subgraph/README.md](subgraph/README.md).
- If the file is missing or lists no markets, the app shows demo data, labelled as such.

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

## Launching

1. Deploy the registry and markets, then write the production `public/markets.json` with `chainId`, `rpcUrl`, `registry`, `markets` and `fromBlock`. The file is gitignored, so keep the production copy somewhere safe and put it in place before each build.
2. Use a dedicated RPC endpoint (Alchemy, Infura, QuickNode or similar) as `rpcUrl`, restricted to your domain. Every visitor polls it every 15 seconds; free public endpoints rate-limit and limit log queries.
3. Optional but recommended: deploy the subgraph and set `subgraphUrl` (see [subgraph/README.md](subgraph/README.md)). Without it, each new visitor reads trade history from the chain, which takes a few seconds per market and is then cached in their browser.
4. The hosted site at hardness.market is the app in [`pro/`](pro/). `npm run build:site` copies the committed `deploy/markets.json` into `pro/public/`, builds `pro/` and puts the result in `dist/`. `npm run build:site:classic` builds the original app instead. Cloudflare Pages runs it on every push to `main` (output directory `dist`). To point the site at new markets, edit `deploy/markets.json` and push; set `VITE_RPC_URL` in the Pages environment to override its RPC with a private one. Elsewhere, `npm run build` and upload `dist/` to any static host. The build refuses a `markets.json` that points at a local chain.
   - On Cloudflare Pages, `functions/geo.ts` answers `/geo` with whether the visitor is in the United States and its territories, or in a comprehensively sanctioned country or region (Cuba, Iran, North Korea, Syria, Crimea, Donetsk, Luhansk). When they are, the site shows a banner on the homepage and turns off trading and adding liquidity; withdrawing and redeeming still work. `public/_routes.json` runs the function only for `/geo`. On other hosts, or when you run the app yourself, there is no `/geo` answer and nothing is restricted. In development, add `?geo=restricted` to the URL to preview it.
   - Fill in the LLC name, state and contact email in `src/legal.ts` before launch. They appear in the Terms of Service (`#/terms`) and Privacy Policy (`#/privacy`).
5. Open the site with a wallet on the right network, then check:
   - every market loads with the right deadline, odds and volume;
   - a small trade and a split/merge go through;
   - no market page shows "⚠️ Your browser rebuilt a different point from public data" under its challenge. The browser rebuilds each challenge point from public data and warns only on a mismatch.

The app uses hash routes (`#/market/…`), so the host needs no rewrite rules.

## How it works

- **Prices** come from the pool's `slot0`, read with the PoolManager's `extsload`.
- **Quotes** are exact when the market can already pull your input: the app simulates `swap` with `minOutput = 0`. Otherwise they are spot estimates.
- **Before sending a trade,** the app re-simulates for a fresh quote and applies your slippage limit to set `minOutput`.
- **Approvals** cover only the amount you are trading.
- **Volume, liquidity and price history** come from event logs: the market's `Trade` events, and the PoolManager's `Initialize`, `Swap` and `ModifyLiquidity` events for this pool.
  - With a subgraph configured, the app reads them from it (at most every 5 minutes per market), adds newer blocks from the chain, and checks that the latest price matches the pool on-chain. If the subgraph is missing, behind by more than about an hour, reports errors or disagrees with the chain, the app reads the chain instead.
  - Chain reads go in windows sized to what the node accepts, resume across visits, and are cached in the browser (thinned to every trade for 2 days, hourly to 30 days, daily beyond). The last 64 blocks are re-read each time, so a reorg can't leave a stale trade cached.
- **Liquidity is permissionless.** Anyone can add a range while trading is open and withdraw at any time. The contract keys each position by the provider's address (the position salt), and the app uses that to show each wallet its own positions. Withdrawals made while trading is open require at least 99% of what the position holds now.
- **Challenges** are re-derived in the browser with `@noble/curves` (RFC 9380 `hash_to_curve`) and compared with the contract's `challengePoint()`. `@noble/curves` has no Shallue-van de Woestijne map, so BN254's (`BN254G1_XMD:SHA-256_SVDW_RO_`, as gnark-crypto defines it) is written out in `src/curves.ts` and checked against the contract's test vectors.
- **Private-key guesses** are checked locally against the on-chain point for every curve. Nothing is sent unless the guess matches.

## Updating ABIs

```sh
(cd ../hardnessmarket && forge build) && node scripts/sync-abi.mjs
```

The contracts have **not been audited**.
