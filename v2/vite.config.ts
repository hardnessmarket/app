import { existsSync, readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const LOCAL_RPC = /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:|\/|$)/i;

/**
 * Production builds copy public/markets.json into dist/. Refuse to ship one that points at a
 * local test chain (scripts/deploy-local.mjs writes such a file), since every visitor's browser
 * would then try to reach a node on their own machine. Set ALLOW_LOCAL_DEPLOYMENT=1 to build
 * against a local chain on purpose (for `vite preview`).
 */
function guardDeployment(): Plugin {
  return {
    name: "hardnessmarket-guard-deployment",
    apply: "build",
    buildStart() {
      const file = "public/markets.json";
      if (!existsSync(file) || process.env.ALLOW_LOCAL_DEPLOYMENT === "1") return;
      const dep = JSON.parse(readFileSync(file, "utf8")) as { rpcUrl?: string; subgraphUrl?: string };
      const rpc = process.env.VITE_RPC_URL || dep.rpcUrl || "";
      if (LOCAL_RPC.test(rpc) || LOCAL_RPC.test(dep.subgraphUrl ?? "")) {
        this.error(
          `${file} points at a local chain (${rpc}). Replace it with the production deployment ` +
            "(see public/markets.example.json), or set ALLOW_LOCAL_DEPLOYMENT=1 to build for a local chain on purpose.",
        );
      }
    },
  };
}

export default defineConfig({ plugins: [react(), guardDeployment()] });
