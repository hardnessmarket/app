import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPublicClient, createWalletClient, custom, http, type Address, type Chain, type EIP1193Provider, type PublicClient, type WalletClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { BUNDLED, SAMPLE_MODE, chainFor, loadDeployment, type Deployment } from "./config";
import { loadLiveMarket, type MarketView } from "./market";
import { sampleViews } from "./sample";

declare global {
  interface Window { ethereum?: EIP1193Provider }
}

export interface Wallet {
  address: Address;
  chainId: number;
  client: WalletClient;
  kind: "injected" | "dev";
}

interface AppData {
  /** sample: made-up data at the real addresses (?data=sample). error: the chain could not be read at all. */
  mode: "loading" | "sample" | "live" | "error";
  error?: string;
  deployment?: Deployment;
  chain?: Chain;
  publicClient?: PublicClient;
  markets: MarketView[];
  refresh: () => Promise<void>;
  wallet?: Wallet;
  walletError?: string;
  connect: () => Promise<void>;
  connectDev?: (role: DevRole) => void;
  devRoles: DevRole[];
  disconnect: () => void;
  switchChain: () => Promise<void>;
}

const Ctx = createContext<AppData | null>(null);
export const useApp = () => useContext(Ctx)!;
export const useMarket = (key: string) => useApp().markets.find((m) => m.key === key.toLowerCase() || m.key === key);

// Local test accounts (dev builds only): a trader, and the account that seeded each market's liquidity.
const DISCONNECTED = "hardnessmarket:wallet-disconnected";

const DEV_KEYS = import.meta.env.DEV
  ? { trader: import.meta.env.VITE_DEV_PRIVATE_KEY as `0x${string}` | undefined, lp: import.meta.env.VITE_DEV_LP_KEY as `0x${string}` | undefined }
  : { trader: undefined, lp: undefined };
export type DevRole = keyof typeof DEV_KEYS;

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<AppData["mode"]>("loading");
  const [error, setError] = useState<string>();
  const [deployment, setDeployment] = useState<Deployment>();
  const [markets, setMarkets] = useState<MarketView[]>([]);
  const [wallet, setWallet] = useState<Wallet>();
  const [walletError, setWalletError] = useState<string>();

  const chain = useMemo(() => (deployment ? chainFor(deployment) : undefined), [deployment]);
  const publicClient = useMemo(
    () => (chain ? (createPublicClient({ chain, transport: http(), batch: { multicall: true } }) as PublicClient) : undefined),
    [chain],
  );

  useEffect(() => {
    if (SAMPLE_MODE) {
      setDeployment(BUNDLED);
      setMarkets(sampleViews(BUNDLED));
      setMode("sample");
      return;
    }
    loadDeployment().then(
      (dep) => {
        if (dep) setDeployment(dep);
        else { setError("No markets are configured for this site."); setMode("error"); }
      },
      (e) => { setError((e as Error).message); setMode("error"); },
    );
  }, []);

  const shown = useRef(false);
  const refresh = useCallback(async () => {
    if (!deployment || !publicClient || SAMPLE_MODE) return;
    const load = (withActivity: boolean) =>
      Promise.allSettled(deployment.markets.map((a) => loadLiveMarket(publicClient, a, BigInt(deployment.fromBlock ?? 0), deployment.subgraphUrl, withActivity)));
    // First visit: show odds, deadlines and challenges as soon as they're read, then fill in trade
    // history (volume, charts), which can take a while to scan from the chain.
    if (!shown.current) {
      const core = (await load(false)).flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
      if (core.length) { shown.current = true; setMarkets(core); setMode("live"); }
    }
    const results = await load(true);
    const ok = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    const failed = results.filter((r) => r.status === "rejected").length;
    // Keep what was shown before if this refresh failed outright (a node hiccup), rather than blanking the page.
    if (!ok.length) {
      setError(`The markets couldn't be read from ${chainFor(deployment).rpcUrls.default.http[0].replace(/^https?:\/\//, "")}.`);
      if (!shown.current) setMode("error");
      return;
    }
    shown.current = true;
    setError(failed ? `${failed} of ${results.length} markets couldn't be read from the chain.` : undefined);
    setMarkets(ok);
    setMode("live");
  }, [deployment, publicClient]);

  useEffect(() => {
    if (!publicClient || SAMPLE_MODE) return;
    refresh();
    const t = setInterval(refresh, 15_000);
    return () => clearInterval(t);
  }, [publicClient, refresh]);

  // Reconnect a wallet the site was already allowed to use, without a prompt, unless the
  // visitor pressed Disconnect last time.
  useEffect(() => {
    const eth = window.ethereum;
    if (!eth || !chain || localStorage.getItem(DISCONNECTED) === "1") return;
    let cancelled = false;
    (async () => {
      try {
        const [address] = (await eth.request({ method: "eth_accounts" })) as Address[];
        if (!address || cancelled) return;
        const chainId = Number(await eth.request({ method: "eth_chainId" }));
        const client = createWalletClient({ account: address, chain, transport: custom(eth) });
        if (!cancelled) setWallet((w) => w ?? { address, chainId, client, kind: "injected" });
      } catch {
        /* the visitor can connect by hand */
      }
    })();
    return () => { cancelled = true; };
  }, [chain]);

  const disconnect = useCallback(() => {
    localStorage.setItem(DISCONNECTED, "1");
    setWallet(undefined);
  }, []);

  const connect = useCallback(async () => {
    setWalletError(undefined);
    const eth = window.ethereum;
    if (!eth) { setWalletError("No browser wallet found. Install one (like MetaMask or Rabby) and reload."); return; }
    try {
      const [address] = (await eth.request({ method: "eth_requestAccounts" })) as Address[];
      localStorage.removeItem(DISCONNECTED);
      const chainId = Number(await eth.request({ method: "eth_chainId" }));
      const client = createWalletClient({ account: address, chain, transport: custom(eth) });
      setWallet({ address, chainId, client, kind: "injected" });
    } catch (e) {
      setWalletError((e as Error).message);
    }
  }, [chain]);

  // Keep the injected wallet in sync with account and network switches.
  useEffect(() => {
    const eth = window.ethereum;
    if (!eth || wallet?.kind !== "injected") return;
    const onAccounts = (a: unknown) => {
      const [address] = a as Address[];
      if (!address) setWallet(undefined);
      else setWallet((w) => w && { ...w, address, client: createWalletClient({ account: address, chain, transport: custom(eth) }) });
    };
    const onChain = (id: unknown) => setWallet((w) => w && { ...w, chainId: Number(id) });
    eth.on?.("accountsChanged", onAccounts);
    eth.on?.("chainChanged", onChain);
    return () => {
      eth.removeListener?.("accountsChanged", onAccounts);
      eth.removeListener?.("chainChanged", onChain);
    };
  }, [wallet?.kind, chain]);

  const connectDev = useMemo(() => {
    if (!DEV_KEYS.trader || !chain) return undefined;
    return (role: DevRole) => {
      const key = DEV_KEYS[role];
      if (!key) return;
      const account = privateKeyToAccount(key);
      const client = createWalletClient({ account, chain, transport: http() });
      setWallet({ address: account.address, chainId: chain.id, client, kind: "dev" });
    };
  }, [chain]);

  const switchChain = useCallback(async () => {
    if (!wallet || !chain) return;
    try {
      await wallet.client.switchChain({ id: chain.id });
      setWallet({ ...wallet, chainId: chain.id });
    } catch (e) {
      setWalletError((e as Error).message);
    }
  }, [wallet, chain]);

  const value: AppData = {
    mode, error, deployment, chain, publicClient, markets, refresh,
    wallet, walletError, connect, connectDev, devRoles: (Object.keys(DEV_KEYS) as DevRole[]).filter((r) => DEV_KEYS[r]), disconnect, switchChain,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Wallet that is connected and on the deployment's chain, or undefined. */
export function useReadyWallet() {
  const { wallet, chain } = useApp();
  return wallet && chain && wallet.chainId === chain.id ? wallet : undefined;
}
