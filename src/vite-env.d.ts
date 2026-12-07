/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_RPC_URL?: string;
  /** GraphQL endpoint of the Hardnessmarket subgraph; overrides subgraphUrl in markets.json. */
  readonly VITE_SUBGRAPH_URL?: string;
  /** Dev only: a local test account key (e.g. an Anvil default account). Never a real key. */
  readonly VITE_DEV_PRIVATE_KEY?: string;
  readonly VITE_DEV_LP_KEY?: string;
}
