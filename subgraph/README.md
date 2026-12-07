# Hardnessmarket subgraph

Indexes the listed markets for the web app: price history (every trade, plus hourly and daily
closes), volume, liquidity positions, challenge solutions and public challenge proofs.

The app uses it as a shortcut, never as the source of truth. On each load it checks that the
subgraph has no indexing errors, is less than about an hour behind, and that its latest price
(after adding the newest blocks, read from the chain) matches the pool's price on-chain. If any
check fails, the app reads the chain directly, as it does when no subgraph is configured.

## What it indexes

Only the markets in the deployment file. `scripts/generate.mjs` reads each market's pool key,
curve, deadline and anchor from the chain and writes:

- `subgraph.yaml`: the PoolManager's `Initialize`, `Swap` and `ModifyLiquidity` events filtered to
  the markets' pool ids, each market's `Trade` and `ChallengeSolved` events, and the registry's
  `PublicBreakRecorded` events.
- `src/deployment.ts`: the market table the mappings use.

The generator refuses markets that don't use this network's USDC, PoolManager and the
deployment's registry, or whose anchor isn't listed.

## Deploy to Subgraph Studio

1. Create a subgraph at https://thegraph.com/studio (network: Sepolia or Ethereum mainnet) and copy its deploy key.
2. Generate and build from the production deployment file:

   ```bash
   npm install
   node scripts/generate.mjs --deployment ../public/markets.json --rpc https://YOUR_RPC
   npx graph codegen && npx graph build
   npx graph auth YOUR_DEPLOY_KEY
   npx graph deploy YOUR_SUBGRAPH_SLUG
   ```

3. Wait for it to sync (Studio shows progress), then publish it to the network and create an API key
   in Studio. Restrict the key to your site's domain.
4. Put the query URL in `markets.json` as `subgraphUrl`, or set `VITE_SUBGRAPH_URL` at build time:

   ```json
   "subgraphUrl": "https://gateway.thegraph.com/api/YOUR_API_KEY/subgraphs/id/YOUR_SUBGRAPH_ID"
   ```

Adding markets: list them in `markets.json`, run the generator again, and deploy a new version.
Until the new version has synced, the app reads the new markets from the chain.

## Schema notes

- Amounts are raw six-decimal integers; prices are YES prices from 0 to 1.
- `Market.challengeSolvedAt` and `Market.publicBreakAt` are set on every market they settle. A market
  resolves YES if either is at or before its `deadline`.
- `Position.owner` is the liquidity provider (the pool sees the market as the owner; the position's
  salt carries the provider's address).

## Testing status

`graph build` passes. The mappings haven't run in a graph-node yet (no Docker on the build
machine), so watch the first Studio sync and compare a market's `volume`, `trades` and `price`
with the app's chain-read numbers before setting `subgraphUrl`. The app's subgraph client is tested
against a stand-in server that builds the same entities from real chain logs.
