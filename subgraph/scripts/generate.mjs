// Writes subgraph.yaml and src/deployment.ts from a deployment file (the app's markets.json).
//
//   node scripts/generate.mjs --deployment ../public/markets.json [--rpc URL] [--network NAME]
//
// It reads each market's pool key, curve, deadline and anchor from the chain, so the subgraph
// only ever indexes the listed markets: pool events are filtered by pool id, and market events
// by address. Add markets to the deployment file, run this again, and deploy a new version.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, encodeAbiParameters, getAddress, http, keccak256, parseAbi } from "viem";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = Object.fromEntries(
  process.argv.slice(2).reduce((pairs, a, i, all) => (a.startsWith("--") ? [...pairs, [a.slice(2), all[i + 1]]] : pairs), []),
);
if (!args.deployment) throw new Error("Pass --deployment path/to/markets.json");

const NETWORKS = {
  1: {
    name: "mainnet",
    usdc: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    manager: "0x000000000004444c5dc75cB358380D2e3dE08A90",
  },
  11155111: {
    name: "sepolia",
    usdc: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
    manager: "0xE03A1074c86CFeDd5C142C4F04F1a1536e203543",
  },
};

const dep = JSON.parse(readFileSync(resolve(args.deployment), "utf8"));
const net = NETWORKS[dep.chainId];
if (!net) throw new Error(`Unsupported chain ${dep.chainId}`);
const rpc = args.rpc ?? dep.rpcUrl;
if (!rpc) throw new Error("Pass --rpc or set rpcUrl in the deployment file");
if (!Array.isArray(dep.markets) || dep.markets.length === 0) throw new Error("The deployment lists no markets");
if (typeof dep.fromBlock !== "number") throw new Error("The deployment needs fromBlock (the first market's deployment block)");

const client = createPublicClient({ transport: http(rpc) });
const chainId = await client.getChainId();
if (chainId !== dep.chainId) throw new Error(`RPC is chain ${chainId}, deployment says ${dep.chainId}`);

const abi = parseAbi([
  "function poolKey() view returns ((address currency0, address currency1, uint24 fee, int24 tickSpacing, address hooks))",
  "function curve() view returns (uint8)",
  "function deadline() view returns (uint256)",
  "function anchor() view returns (address)",
  "function MANAGER() view returns (address)",
  "function USDC() view returns (address)",
  "function publicBreakRegistry() view returns (address)",
]);
const read = (address, functionName) => client.readContract({ address, abi, functionName });

const markets = [];
for (const raw of dep.markets) {
  const address = getAddress(raw);
  const [key, curve, deadline, anchor, manager, usdc, registry] = await Promise.all(
    ["poolKey", "curve", "deadline", "anchor", "MANAGER", "USDC", "publicBreakRegistry"].map((f) => read(address, f)),
  );
  // Refuse anything that isn't a market on this network's manager, USDC and registry.
  if (getAddress(manager) !== getAddress(net.manager)) throw new Error(`${address}: manager ${manager} isn't ${net.manager}`);
  if (getAddress(usdc) !== getAddress(net.usdc)) throw new Error(`${address}: USDC ${usdc} isn't ${net.usdc}`);
  if (getAddress(registry) !== getAddress(dep.registry)) throw new Error(`${address}: registry ${registry} isn't ${dep.registry}`);
  if (getAddress(key.hooks) !== address) throw new Error(`${address}: pool hooks ${key.hooks} isn't the market`);
  const poolId = keccak256(encodeAbiParameters(
    [{ type: "address" }, { type: "address" }, { type: "uint24" }, { type: "int24" }, { type: "address" }],
    [key.currency0, key.currency1, key.fee, key.tickSpacing, key.hooks],
  ));
  markets.push({
    address: address.toLowerCase(),
    poolId,
    usdcIs0: getAddress(key.currency0) === getAddress(net.usdc),
    curve: Number(curve),
    deadline: deadline.toString(),
    anchor: getAddress(anchor).toLowerCase(),
  });
}
for (const m of markets) {
  if (!markets.some((a) => a.address === m.anchor)) throw new Error(`${m.address}: its anchor ${m.anchor} isn't in the deployment`);
}

const network = args.network ?? net.name;
const startBlock = dep.fromBlock;
const pools = markets.map((m) => `"${m.poolId}"`).join(", ");

const marketSources = markets.map((m, i) => `
  - kind: ethereum
    name: Market${i}
    network: ${network}
    source:
      address: "${m.address}"
      abi: HardnessMarket
      startBlock: ${startBlock}
    mapping:
      kind: ethereum/events
      apiVersion: 0.0.9
      language: wasm/assemblyscript
      entities: [Market, Trade, PriceHour, PriceDay, ChallengeSolution]
      abis:
        - name: HardnessMarket
          file: ./abis/HardnessMarket.json
      eventHandlers:
        - event: Trade(indexed address,uint8,indexed address,uint256,uint256)
          handler: handleTrade
        - event: ChallengeSolved(uint256,uint256)
          handler: handleChallengeSolved
      file: ./src/market.ts`).join("");

const manifest = `# Generated by scripts/generate.mjs from ${args.deployment}. Don't edit by hand.
specVersion: 1.3.0
description: Hardnessmarket prediction markets on whether elliptic curves get broken.
repository: https://github.com/hardnessmarket/app
schema:
  file: ./schema.graphql
indexerHints:
  prune: auto
dataSources:
  - kind: ethereum
    name: PoolManager
    network: ${network}
    source:
      address: "${net.manager.toLowerCase()}"
      abi: PoolManager
      startBlock: ${startBlock}
    mapping:
      kind: ethereum/events
      apiVersion: 0.0.9
      language: wasm/assemblyscript
      entities: [Market, PricePoint, PriceHour, PriceDay, Position]
      abis:
        - name: PoolManager
          file: ./abis/PoolManager.json
      eventHandlers:
        - event: Initialize(indexed bytes32,indexed address,indexed address,uint24,int24,address,uint160,int24)
          handler: handleInitialize
          topic1: [${pools}]
        - event: Swap(indexed bytes32,indexed address,int128,int128,uint160,uint128,int24,uint24)
          handler: handleSwap
          topic1: [${pools}]
        - event: ModifyLiquidity(indexed bytes32,indexed address,int24,int24,int256,bytes32)
          handler: handleModifyLiquidity
          topic1: [${pools}]
      file: ./src/pool.ts
  - kind: ethereum
    name: PublicBreakRegistry
    network: ${network}
    source:
      address: "${dep.registry.toLowerCase()}"
      abi: PublicBreakRegistry
      startBlock: ${startBlock}
    mapping:
      kind: ethereum/events
      apiVersion: 0.0.9
      language: wasm/assemblyscript
      entities: [Market, PublicBreak]
      abis:
        - name: PublicBreakRegistry
          file: ./abis/PublicBreakRegistry.json
      eventHandlers:
        - event: PublicBreakRecorded(indexed uint8,uint256,bytes,bytes,uint256)
          handler: handlePublicBreak
      file: ./src/registry.ts${marketSources}
`;
writeFileSync(resolve(root, "subgraph.yaml"), manifest);

const table = `// Generated by scripts/generate.mjs from ${args.deployment}. Don't edit by hand.
import { MarketInfo } from "./info";

export const MARKETS: MarketInfo[] = [
${markets.map((m) => `  new MarketInfo("${m.address}", "${m.poolId}", ${m.usdcIs0}, ${m.curve}, "${m.deadline}", "${m.anchor}"),`).join("\n")}
];
`;
writeFileSync(resolve(root, "src/deployment.ts"), table);
console.log(`Wrote subgraph.yaml and src/deployment.ts: ${markets.length} markets on ${network} from block ${startBlock}.`);
