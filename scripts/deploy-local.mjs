// Deploys a PublicBreakRegistry and a handful of markets to a local Anvil chain,
// seeds liquidity, funds a test trader, and writes public/markets.json + .env.local.
//
//   anvil --chain-id 11155111 --hardfork osaka      # standalone (recommended)
//   anvil --fork-url <sepolia rpc> --hardfork osaka  # or a Sepolia fork (needs an archive RPC)
//   node scripts/deploy-local.mjs [path/to/hardnessmarket]
//
// On a standalone chain there is no USDC or PoolManager, so the script installs a
// 6-decimal test dollar and a freshly compiled Uniswap v4 PoolManager at Sepolia's
// addresses (the ones src/Chains.sol hard-codes).
//
// Uses Anvil's well-known default accounts: #0 deploys and seeds liquidity, #1 trades in the app.
// Liquidity is permissionless, so #1 (or anyone) can add their own too.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { keccak_256 } from "@noble/hashes/sha3";
import {
  concatHex, createPublicClient, createWalletClient, encodeAbiParameters, getContractAddress, http, maxUint256, toHex, hexToBytes, bytesToHex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";

const RPC = process.env.RPC_URL ?? "http://127.0.0.1:8545";
const repo = resolve(process.argv[2] ?? "../hardnessmarket");
const artifact = (file, name) => JSON.parse(readFileSync(`${repo}/out/${file}/${name}.json`, "utf8"));

const USDC = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238"; // Sepolia, from src/Chains.sol
const MANAGER = "0xE03A1074c86CFeDd5C142C4F04F1a1536e203543";
const FACTORY = "0x4e59b44847b379578588920ca78fbf26c0b4956c"; // deterministic CREATE2 deployer
// Anvil default accounts (public test keys, never used outside a local node).
const LP_KEY = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const TRADER_KEY = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d";

const chain = { ...sepolia, rpcUrls: { default: { http: [RPC] } } };
const pub = createPublicClient({ chain, transport: http() });
const lp = privateKeyToAccount(LP_KEY);
const trader = privateKeyToAccount(TRADER_KEY);
const wallet = createWalletClient({ chain, transport: http(), account: lp });

const marketArt = artifact("HardnessMarket.sol", "HardnessMarket");
const knownArt = artifact("HardnessMarket.t.sol", "KnownKeyMarket");
const registryArt = artifact("PublicBreakRegistry.sol", "PublicBreakRegistry");
const marketAbi = marketArt.abi;
const erc20 = [
  { type: "function", name: "mint", stateMutability: "nonpayable", inputs: [{ type: "address" }, { type: "uint256" }], outputs: [] },
  { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ type: "address" }, { type: "uint256" }], outputs: [{ type: "bool" }] },
];

async function send(p) {
  const hash = await wallet.writeContract(p);
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`${p.functionName} reverted`);
  return r;
}

/** floor(2^96 * sqrt(ratio)) for a decimal ratio, in bigint. */
function sqrtPriceX96(ratio) {
  const SCALE = 10n ** 18n;
  const r = BigInt(Math.round(ratio * 1e18));
  const target = (r << 192n) / SCALE; // ratio * 2^192
  let x = BigInt(Math.floor(Math.sqrt(ratio) * 2 ** 96)); // Newton from a float guess
  for (let i = 0; i < 8; i++) x = (x + target / x) >> 1n;
  while (x * x > target) x--;
  return x;
}

const ctorTypes = marketAbi.find((x) => x.type === "constructor").inputs;

/** Mine a CREATE2 salt whose address has the hook flags (… & 0x3fff == 0x2a80) and the assumed token order. */
function mine(bytecode, args, usdcFirst) {
  const init = concatHex([bytecode, encodeAbiParameters(ctorTypes, args)]);
  const initHash = keccak_256(hexToBytes(init));
  const pre = new Uint8Array(85);
  pre[0] = 0xff;
  pre.set(hexToBytes(FACTORY), 1);
  pre.set(initHash, 53);
  const start = BigInt(Math.floor(Math.random() * 2 ** 40));
  for (let i = start; ; i++) {
    const saltBytes = hexToBytes(toHex(i, { size: 32 }));
    pre.set(saltBytes, 21);
    const h = keccak_256(pre);
    if (((h[30] << 8) | h[31]) & 0x3fff ^ 0x2a80) continue;
    const address = bytesToHex(h.slice(12));
    const yes = getContractAddress({ from: address, nonce: 1n });
    if ((BigInt(yes) > BigInt(USDC)) !== usdcFirst) continue;
    return { address, salt: toHex(i, { size: 32 }), init };
  }
}

async function deployMarket({ label, curve, deadline, price, anchor, known }, registry) {
  const usdcFirst = true; // USDC's Sepolia address is low, so YES usually sorts after it
  const ratio = usdcFirst ? 1 / price : price; // token1 per token0
  const args = [11155111n, BigInt(deadline), sqrtPriceX96(ratio), curve, anchor ?? "0x0000000000000000000000000000000000000000", registry];
  const { address, salt, init } = mine((known ? knownArt : marketArt).bytecode.object, args, usdcFirst);
  const hash = await wallet.sendTransaction({ to: FACTORY, data: concatHex([salt, init]), gas: 25_000_000n });
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`deploying ${label} reverted`);
  console.log(`  ${label.padEnd(26)} ${address}  (${r.gasUsed} gas)`);

  // Seed liquidity across YES prices 0.01–0.99.
  const yes = await pub.readContract({ address, abi: marketAbi, functionName: "yes" });
  await send({ address: USDC, abi: erc20, functionName: "approve", args: [address, maxUint256] });
  await send({ address, abi: marketAbi, functionName: "split", args: [200_000n * 10n ** 6n] });
  await send({ address: yes, abi: erc20, functionName: "approve", args: [address, maxUint256] });
  const tick = (x) => Math.log(x) / Math.log(1.0001);
  const [lower, upper] = usdcFirst ? [Math.ceil(tick(1 / 0.99)), Math.floor(tick(1 / 0.01))] : [Math.ceil(tick(0.01)), Math.floor(tick(0.99))];
  const bound = -(10n ** 15n);
  await send({ address, abi: marketAbi, functionName: "liquidity", args: [lower, upper, 50_000_000_000n, bound, bound] });
  return address;
}

/** Deploy a contract normally, then copy its runtime code to `target`, rewriting any immutable copies of its own address. */
async function install(art, args, target, label) {
  const hash = await wallet.deployContract({ abi: art.abi, bytecode: art.bytecode.object, args });
  const at = (await pub.waitForTransactionReceipt({ hash })).contractAddress;
  const code = await pub.getCode({ address: at });
  const patched = code.replaceAll(at.slice(2).toLowerCase(), target.slice(2).toLowerCase());
  await pub.request({ method: "anvil_setCode", params: [target, patched] });
  console.log(`  ${label.padEnd(26)} ${target}`);
}

/** A Solidity short string (< 32 bytes) as it sits in one storage slot. */
const shortString = (str) => "0x" + Buffer.from(str).toString("hex").padEnd(62, "0") + (str.length * 2).toString(16).padStart(2, "0");

async function installStandIns() {
  console.log("No USDC here, so installing local stand-ins at Sepolia's addresses…");
  await install(artifact("HardnessMarket.t.sol", "MockDollar"), [], USDC, "test USDC (6 decimals)");
  // OpenZeppelin ERC20 keeps name and symbol in slots 3 and 4.
  await pub.request({ method: "anvil_setStorageAt", params: [USDC, toHex(3, { size: 32 }), shortString("USD Coin")] });
  await pub.request({ method: "anvil_setStorageAt", params: [USDC, toHex(4, { size: 32 }), shortString("USDC")] });
  // PoolManager's only immutable is NoDelegateCall's copy of its own address, which install() rewrites.
  await install(artifact("PoolManager.sol", "PoolManager"), [lp.address], MANAGER, "Uniswap v4 PoolManager");
  // The app batches reads through Multicall3, which every real network has at this address.
  // scripts/multicall3.hex is its runtime code, as deployed on mainnet and Sepolia.
  const multicall = readFileSync(new URL("./multicall3.hex", import.meta.url), "utf8").trim();
  await pub.request({ method: "anvil_setCode", params: ["0xcA11bde05977b3631167028862bE2a173976CA11", multicall] });
  console.log(`  ${"Multicall3".padEnd(26)} 0xcA11bde05977b3631167028862bE2a173976CA11`);
}

async function fund(who, amount, mocked) {
  if (mocked) await send({ address: USDC, abi: erc20, functionName: "mint", args: [who, amount] });
  else await pub.request({ method: "anvil_dealERC20", params: [who, USDC, toHex(amount)] });
}

async function main() {
  const chainId = await pub.getChainId();
  const fromBlock = Number(await pub.getBlockNumber()) + 1; // nothing of ours exists before this
  if (chainId !== 11155111) throw new Error(`Expected chain 11155111 (run anvil --chain-id 11155111), got chain ${chainId}`);
  const mocked = !(await pub.getCode({ address: USDC }));
  if (mocked) await installStandIns();
  // Each market seeds its challenge from blockhash(block.number - 256), so a fresh chain needs history.
  const height = await pub.getBlockNumber();
  if (height < 300n) await pub.request({ method: "anvil_mine", params: [toHex(300n - height)] });
  const now = Number((await pub.getBlock()).timestamp);
  const year = 365 * 86400;

  console.log("Funding accounts with USDC…");
  await fund(lp.address, 5_000_000n * 10n ** 6n, mocked);
  await fund(trader.address, 10_000n * 10n ** 6n, mocked);

  console.log("Deploying PublicBreakRegistry…");
  const regHash = await wallet.deployContract({ abi: registryArt.abi, bytecode: registryArt.bytecode.object });
  const registry = (await pub.waitForTransactionReceipt({ hash: regHash })).contractAddress;
  console.log(`  registry                   ${registry}`);

  console.log("Deploying markets…");
  const k1 = await deployMarket({ label: "secp256k1 (5y)", curve: 0, deadline: now + 5 * year, price: 0.07 }, registry);
  const k1Late = await deployMarket({ label: "secp256k1 linked (9y)", curve: 0, deadline: now + 9 * year, price: 0.23, anchor: k1 }, registry);
  const p256 = await deployMarket({ label: "P-256 (6y)", curve: 1, deadline: now + 6 * year, price: 0.11 }, registry);
  const g2 = await deployMarket({ label: "BLS12-381 G2 (5y)", curve: 5, deadline: now + 5 * year, price: 0.08 }, registry);
  const bn = await deployMarket({ label: "BN254 (3y)", curve: 3, deadline: now + 3 * year, price: 0.05 }, registry);
  const ed = await deployMarket({ label: "edwards25519 (10 min)", curve: 4, deadline: now + 600, price: 0.14 }, registry);
  // Test fixture from the contracts' test suite: accepts scalar 1, so the CRACKS flow can be exercised.
  const known = await deployMarket({ label: "KnownKey fixture (bls G1)", curve: 2, deadline: now + 2 * year, price: 0.3, known: true }, registry);

  const markets = [k1, k1Late, p256, g2, bn, ed, known];
  mkdirSync("public", { recursive: true });
  writeFileSync("public/markets.json", JSON.stringify({ chainId: 11155111, rpcUrl: RPC, registry, fromBlock, markets }, null, 2) + "\n");
  writeFileSync(
    ".env.local",
    "# Written by scripts/deploy-local.mjs. Anvil default accounts (public test keys, local use only).\n" +
      `# #1 trades in the app; #0 seeded every market's liquidity.\nVITE_DEV_PRIVATE_KEY=${TRADER_KEY}\nVITE_DEV_LP_KEY=${LP_KEY}\n`,
  );
  console.log(`\nWrote public/markets.json (${markets.length} markets) and .env.local.`);
  console.log(`Test trader ${trader.address} has 10,000 USDC. KnownKey fixture: ${known} (submitProof(1) succeeds).`);
}

main().catch((e) => { console.error(e); process.exit(1); });
