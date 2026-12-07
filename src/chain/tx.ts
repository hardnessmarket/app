import { useCallback, useState } from "react";
import type { Abi, Address, ContractFunctionArgs, ContractFunctionName, Hash } from "viem";
import { useApp, useReadyWallet, type Wallet } from "./AppData";
import { explain } from "./market";

export interface TxState { busy?: string; error?: string; done?: string; hash?: Hash }

/** Retries a call that may have read a node lagging behind the previous step (see useTx). */
export type Settled = <T>(f: () => Promise<T>) => Promise<T>;

type Writer = <const abi extends Abi, fn extends ContractFunctionName<abi, "nonpayable" | "payable">>(p: {
  address: Address;
  abi: abi;
  functionName: fn;
  args: ContractFunctionArgs<abi, "nonpayable" | "payable", fn>;
  label: string;
}) => Promise<Hash>;

/**
 * Runs a sequence of contract writes. Each write is simulated first (so reverts come back as
 * readable custom errors before the wallet pops up), sent, then awaited. Market data is
 * refreshed afterwards.
 *
 * Public RPC endpoints are often load-balanced, so the node answering a simulation may not have
 * seen the block the previous step was mined in yet (an approval, say), and the simulation then
 * reverts for a reason that's already stale. Once a step has been mined, a failing simulation is
 * retried for up to about 10 seconds before its error is trusted.
 */
export function useTx() {
  const { publicClient, refresh } = useApp();
  const wallet = useReadyWallet();
  const [state, setState] = useState<TxState>({});

  const run = useCallback(
    async (doneMsg: string, steps: (write: Writer, w: Wallet, settled: Settled) => Promise<void>) => {
      if (!wallet || !publicClient) return false;
      setState({});
      let mined = false;
      const settled: Settled = async (f) => {
        for (let tries = 0; ; tries++) {
          try {
            return await f();
          } catch (e) {
            if (!mined || tries >= 5) throw e;
            await new Promise((r) => setTimeout(r, 2000));
          }
        }
      };
      const write: Writer = async ({ label, ...call }) => {
        setState({ busy: `${label}: check your wallet…` });
        const { request } = await settled(() => publicClient.simulateContract({ ...(call as object), account: wallet.client.account! } as never));
        const hash = await wallet.client.writeContract(request as never);
        setState({ busy: `${label}: waiting for the block…`, hash });
        const receipt = await publicClient.waitForTransactionReceipt({ hash });
        if (receipt.status !== "success") throw new Error(`${label} reverted on-chain.`);
        mined = true;
        return hash;
      };
      try {
        await steps(write, wallet, settled);
        setState((s) => ({ done: doneMsg, hash: s.hash }));
        await refresh();
        return true;
      } catch (e) {
        setState({ error: explain(e) });
        return false;
      }
    },
    [wallet, publicClient, refresh],
  );

  return { state, run, ready: !!wallet, clear: () => setState({}) };
}
