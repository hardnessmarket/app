import { useCallback, useState } from "react";
import type { Abi, Address, ContractFunctionArgs, ContractFunctionName, Hash } from "viem";
import { useApp, useReadyWallet, type Wallet } from "./AppData";
import { explain } from "./market";

export interface TxState { busy?: string; error?: string; done?: string; hash?: Hash }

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
 */
export function useTx() {
  const { publicClient, refresh } = useApp();
  const wallet = useReadyWallet();
  const [state, setState] = useState<TxState>({});

  const run = useCallback(
    async (doneMsg: string, steps: (write: Writer, w: Wallet) => Promise<void>) => {
      if (!wallet || !publicClient) return false;
      setState({});
      const write: Writer = async ({ label, ...call }) => {
        setState({ busy: `${label}: check your wallet…` });
        const { request } = await publicClient.simulateContract({ ...(call as object), account: wallet.client.account! } as never);
        const hash = await wallet.client.writeContract(request as never);
        setState({ busy: `${label}: waiting for the block…`, hash });
        const receipt = await publicClient.waitForTransactionReceipt({ hash });
        if (receipt.status !== "success") throw new Error(`${label} reverted on-chain.`);
        return hash;
      };
      try {
        await steps(write, wallet);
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
