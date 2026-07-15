import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // default esbuild target (chrome87/firefox78/safari14/es2020) predates
  // top-level await; main.tsx awaits fetchPack() before mounting, so the
  // bundle target must support it (es2022 does)
  build: { target: "es2022" },
  resolve: {
    alias: {
      // browser-safe subset: protocol.ts only (index.ts is node-only)
      "@opencards/server": fileURLToPath(
        new URL("../server/src/protocol.ts", import.meta.url),
      ),
    },
  },
});
