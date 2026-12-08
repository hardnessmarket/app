# Add a professional web app in `pro/` (draft)

A new, standalone interface for Hardnessmarket with an institutional, research-grade design, built alongside the existing app. **The existing app is untouched**: nothing changed in `src/`, `public/`, `functions/`, `index.html`, `deploy/`, `brand/` or root config.

## What's in it

- **`pro/`**: its own `package.json`, Vite config, tsconfig and `index.html`. Chain code was copied from `src/chain/*` (market loading, `tx.ts` with the `settled` retry, pool math, subgraph, ABIs, localStorage log cache), along with `curves.ts`, `geo.ts` and `legal.ts`. It's copied, not imported.
- **Pages**
  1. **Overview**: the thesis, a live markets summary, key figures, four settlement rules, the four uses, the ladder positioning line and a status disclosure.
  2. **Markets**: a sortable table (assumption, challenge, deadline, P(break) = YES price, liquidity, volume, status), filters by family (ordinary vs pairing-friendly) and status, and a teaser for proposed types, labelled *Proposed*.
  3. **Market detail**:
     - price chart (1D/1W/1M/All) and an order-book-style depth table;
     - resolution rules;
     - a full challenge specification: suite, map, DST, anchor, seed, challenge hash, hash_to_curve message, coordinates, and **Verify in your browser**;
     - proof submission: scalar for the market challenge, or message + DST + scalar for a public break, checked locally before any transaction;
     - a contracts table with Etherscan links;
     - trade, liquidity and redeem panels, including the thin-liquidity `PriceLimit` handling.
  4. **Integrations**:
     - bounties via liquidity, with the step sequence and caveats;
     - hedging;
     - kill switches with a Solidity interface and example;
     - migration signals (term structure, forward probability).
  5. **Specification**: contracts, settlement rules, challenge construction, curves and suites, public breaks, anchors and linked markets, trading and liquidity, deployed addresses, and risks. Each section is deep-linkable (`#/spec/settlement`).
  6. **Research**: proposed market types (soundness, umbrella/component, τ leak, q-SDH, hash collisions, RSA-2048, lattices, PQ signatures, ladders). Each is tagged *Proposed* and the page opens with "Nothing on this page is deployed."
  7. **Terms and Privacy**: the existing text, restyled. The only change is removing the mascot's name from the branding clause.
  8. **Footer**: "Not available in the United States or sanctioned regions". GitHub links go to github.com/hardnessmarket.
- **Geo restriction kept**: `pro/functions/geo.ts` is a copy of the existing function. When `/geo` says the visitor is restricted, trading and adding liquidity are disabled, browsing still works, and the status bar says so.

## Design decisions

- **Look:** a neutral grey palette with one cobalt accent (lighter in dark mode), and thin rules instead of cards where possible.
- **Type:** Source Serif 4 for headings, IBM Plex Sans for text, IBM Plex Mono for hashes, points and addresses, with tabular numerals throughout. Fonts are self-hosted via `@fontsource`, so there are no third-party requests.
- **Themes:** light and dark, defaulting to the system setting. The choice is saved, and an inline script sets it before first paint to avoid a flash.
- **Status bar:** a persistent line on every page states the network, the data source, "Contracts unaudited" and any region restriction.
- **Speed:** markets render as soon as prices, deadlines and challenges are read. Volume, liquidity and history fill in afterwards with skeletons, the same two-phase load as the current app.
- **Kill-switch guidance:** a market's `yesWins()` only counts proofs at or before *its own* deadline. So the kill-switch example reads `PublicBreakRegistry.firstBreakAt(curve)` and the anchor's `challengeSolvedAt()`, which persist after expiry, and shows the market-scoped pattern separately. This is checked against `HardnessMarket.sol`.
- **Fact checking:** facts were checked against `hardnessmarket/protocol`, a public repo that was readable from the session: settlement logic, linked-market constraints, the salt-per-LP position model, Share mint/burn, the Sepolia USDC and PoolManager addresses, and the swap side semantics.
- **Security levels:** the bit estimates on curve pages (≈128, ≈117–120, ≈100) are labelled "commonly cited estimate".
- **Copy rules:** no "bet", "puzzle", "crack" or "ingredient", and no "public-break registry" in user copy. A grep over `pro/src` confirms this.

## Sample-data mode

This cloud environment's network proxy blocks every Ethereum RPC (publicnode, drpc, 1rpc, etc.), so **live Sepolia data could not be loaded here**.

- By default the app reads the chain. When the chain is unreachable it shows a clear error, retries every 15 s, and offers a link to sample data.
- `?data=sample` shows made-up prices, seeds, depth and history at the **real** deployed addresses.
- In sample mode a status line on every page labels the data, and all transactions are disabled.
- Sample mode never switches on automatically.

## Verified

- `npm ci && npm run build` in `pro/` passes, including `tsc -b`.
- Every page was rendered with Playwright at 1440 px and 390 px, in light and dark themes, with a check for horizontal overflow. Overflow bugs on the market page at phone width and a few spacing issues were fixed.
- No console errors in sample mode. Live mode shows only the expected blocked-RPC error.
- **Verify in your browser** runs and matches for secp256k1, BN254 (SvdW) and BLS12-381 G2. Here that only proves the derivation path works in the browser, since the sample points come from the same function.
- A local scalar check rejects a wrong scalar.
- Screenshots are in `pro/docs/screenshots/`.

## Not verified

- **Live data:** loading real Sepolia data. The RPC was blocked here, so the onchain `challengePoint()` comparison is untested against live markets.
- **Wallet flows:** connect, approve, swap, split, add/withdraw liquidity, redeem and submit proof. No wallet can sign in the cloud. The flows are ported from the existing app's tested code with UI-only changes.
- **Solidity snippet:** the kill-switch snippet was reviewed against the ABI but not compiled. Compiling it with solc was blocked in this session.
- **Restricted region:** the restricted view (`?geo=restricted`, dev only) wasn't screenshotted. Its logic is copied unchanged.

## Deploy

See `pro/README.md`. Create a separate Cloudflare Pages project with root directory `pro`, build command `npm ci && npm run build` and output directory `dist`. `pro/functions/geo.ts` and `pro/public/_routes.json` are already in place. Optionally set `VITE_RPC_URL`.

## Follow-ups

- Check live data and wallet flows against Sepolia from a normal browser.
- Keep `pro/src/deployment.json` in sync with `deploy/markets.json`, or have the build copy it.
- Add an OG image in the new style.
- Code-split the bundle: it's 590 kB, mostly viem and noble-curves.
- Add a term-structure chart once linked markets with several deadlines exist.
- Fill in the legal entity details in `pro/src/lib/legal.ts`.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01NeRdSPc1wHBH5KKV3hHEqG
