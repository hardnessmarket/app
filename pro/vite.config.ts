import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// A standalone build: everything this app needs lives under pro/. The Sepolia deployment ships in
// src/deployment.json; a /markets.json served next to the app overrides it at runtime.
export default defineConfig({
  plugins: [react()],
  build: { chunkSizeWarningLimit: 1500 },
});
