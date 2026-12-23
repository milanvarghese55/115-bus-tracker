import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig } from "vite";

const root = path.resolve(import.meta.dirname);

export default defineConfig({
  root: path.join(root, "client"),
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    fs: { allow: [root] },
    proxy: {
      "/api": "http://127.0.0.1:3001",
      "/engine": "http://127.0.0.1:8080",
    },
  },
  build: {
    outDir: path.join(root, "dist/client"),
    emptyOutDir: true,
  },
});
