import { defineChain, type Address, type Chain } from "viem";
import { mainnet, sepolia } from "viem/chains";

/**
 * Which contracts the app talks to. Loaded at runtime from /markets.json so a deployment
 * can be swapped without rebuilding. When the file is missing or lists no markets, the app
 * falls back to demo data.
 */
export interface Deployment {
  chainId: number;
  rpcUrl?: string;
  registry: Address;
  markets: Address[];
  fromBlock?: number; // first block of the deployment; event scans start here
  subgraphUrl?: string; // GraphQL endpoint of the Hardnessmarket subgraph; the chain is the fallback
}

const CHAINS: Record<number, Chain> = { 1: mainnet, 11155111: sepolia };

export function chainFor(dep: Deployment): Chain {
  const base = CHAINS[dep.chainId];
  if (!base) throw new Error(`Unsupported chain ${dep.chainId}: Hardnessmarket runs on mainnet (1) or Sepolia (11155111)`);
  const rpc = import.meta.env.VITE_RPC_URL || dep.rpcUrl;
  if (!rpc) return base;
  return defineChain({ ...base, rpcUrls: { default: { http: [rpc] } } });
}

export const isAddress = (s: unknown): s is Address => typeof s === "string" && /^0x[0-9a-fA-F]{40}$/.test(s);

export async function loadDeployment(): Promise<Deployment | null> {
  let raw: unknown;
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}markets.json`, { cache: "no-store" });
    if (!res.ok || !res.headers.get("content-type")?.includes("json")) return null;
    raw = await res.json();
  } catch {
    return null;
  }
  const d = raw as Partial<Deployment>;
  if (typeof d.chainId !== "number" || !isAddress(d.registry) || !Array.isArray(d.markets)) {
    throw new Error("markets.json needs chainId, registry and a markets array of addresses");
  }
  // A deployment for a local test chain only works when the page is served locally too.
  const local = /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:|\/|$)/i;
  const servedLocally = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  if (!servedLocally && local.test(import.meta.env.VITE_RPC_URL || d.rpcUrl || "")) {
    throw new Error("This site's markets.json points at a local test chain. Deploy the production markets.json.");
  }
  const markets = d.markets.filter(isAddress);
  if (markets.length === 0) return null;
  const fromBlock = typeof d.fromBlock === "number" && d.fromBlock >= 0 ? d.fromBlock : undefined;
  const subgraphUrl = import.meta.env.VITE_SUBGRAPH_URL || (typeof d.subgraphUrl === "string" && /^https?:\/\//.test(d.subgraphUrl) ? d.subgraphUrl : undefined);
  return { chainId: d.chainId, rpcUrl: d.rpcUrl, registry: d.registry, markets, fromBlock, subgraphUrl };
}
