# Hardnessmarket (professional interface)

A second, standalone web app for Hardnessmarket with an institutional, research-grade design. It lives entirely in `pro/` and shares no code at build time with the original app in the repository root: chain code from `src/chain/` was copied, not imported, so the two apps can evolve independently.

## Run

```sh
cd pro
npm ci
npm run dev
```

- `npm run build` typechecks (`tsc -b`) and builds to `pro/dist/`.
- `npm run typecheck` runs the type check alone.
- `npm run preview` serves the built app.

## Data

- The Sepolia deployment (chain id, RPC, registry, `fromBlock`, market addresses) ships in `src/deployment.json`, a copy of `../deploy/markets.json`. Keep the two in sync when markets change.
- A `/markets.json` served next to the app overrides the bundled file at runtime, the same format the original app uses.
- `VITE_RPC_URL` overrides the RPC. `VITE_SUBGRAPH_URL` sets a subgraph.
- Markets show as soon as prices, deadlines and challenges are read; volume, liquidity and price history fill in after, from the subgraph or event logs, cached in `localStorage` (shared format with the original app).
- **Sample mode:** add `?data=sample` to the URL (before the `#`) to see made-up prices, seeds and history at the real market addresses. Every page labels it, and transactions are disabled. It exists to preview the interface where no Ethereum RPC is reachable. It is never switched on automatically: if the chain can't be read, the app says so and offers the link.

## Deploy (Cloudflare Pages)

Create a separate Pages project:

| Setting | Value |
| --- | --- |
| Root directory | `pro` |
| Build command | `npm ci && npm run build` |
| Build output directory | `dist` |
| Environment variable (optional) | `VITE_RPC_URL` = a dedicated RPC endpoint |

- `pro/functions/geo.ts` is a copy of the root app's `/geo` function, and `pro/public/_routes.json` limits functions to `/geo`. With a root directory of `pro`, Pages picks both up. When `/geo` reports a restricted region (United States and territories, comprehensively sanctioned countries and regions), trading and adding liquidity are disabled; browsing, withdrawing and redeeming still work. In development, `?geo=restricted` previews the restricted view.
- Routes are hash-based (`#/market/0x…`, `#/spec/settlement`), so no rewrite rules are needed.
- Fill in the legal entity details in `src/lib/legal.ts` (copied from the root app) before launch.

## Layout

```
pro/
  functions/geo.ts          Cloudflare Pages function (copy of ../functions/geo.ts)
  public/                   favicon, _routes.json
  src/
    deployment.json         bundled Sepolia deployment
    chain/                  RPC loading, transactions, pool math, subgraph, ABIs, sample data
    lib/                    curves and RFC 9380 hash-to-curve, formatting, theme, geo, legal
    components/             layout, tables, chart, trade and liquidity panels, challenge spec
    pages/                  Overview, Markets, Market detail, Integrations, Specification, Research, Legal
```

## Design

Neutral palette with one accent, light and dark themes (saved per browser, defaulting to the system setting), IBM Plex Sans and Mono with Source Serif 4 for headings, all self-hosted through `@fontsource` (no third-party font requests). Tabular numerals throughout.

The contracts are unaudited and deployed on Sepolia only. Market types on the Research page are proposals.
