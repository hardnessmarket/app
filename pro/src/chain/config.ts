import { defineChain, type Address, type Chain } from "viem";
import { mainnet, sepolia } from "viem/chains";
import bundled from "../deployment.json";

/**
 * Which contracts the app talks to. The build ships with the Sepolia deployment in
 * src/deployment.json (a copy of the repository's deploy/markets.json). A /markets.json served next to
 * the app overrides it at runtime, so a deployment can be swapped without rebuilding.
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

function validate(raw: unknown): Deployment | null {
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

/** The runtime /markets.json if one is served, else the deployment bundled at build time. */
export async function loadDeployment(): Promise<Deployment | null> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}markets.json`, { cache: "no-store" });
    if (res.ok && res.headers.get("content-type")?.includes("json")) return validate(await res.json());
  } catch {
    /* fall through to the bundled deployment */
  }
  return validate(bundled);
}

/** The bundled deployment, used to label sample data with the real market addresses. */
export const BUNDLED = bundled as Deployment;

/**
 * Sample-data mode: `?data=sample` in the URL. Shows made-up prices, seeds and history for the
 * deployed market addresses, labelled as such on every page. Used to preview the interface where no
 * Ethereum RPC is reachable. Never switched on automatically.
 */
export const SAMPLE_MODE = new URLSearchParams(location.search).get("data") === "sample";
