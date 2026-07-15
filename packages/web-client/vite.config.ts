import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // browser-safe subset: protocol.ts only (index.ts is node-only)
      "@opencards/server": fileURLToPath(
        new URL("../server/src/protocol.ts", import.meta.url),
      ),
    },
  },
});
