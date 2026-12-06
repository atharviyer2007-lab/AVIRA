import { jsxLocPlugin } from "@builder.io/vite-plugin-jsx-loc";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import { publicAviraScript } from "./server/_core/publicConfig";

function aviraPublicConfigPlugin(): Plugin {
  return {
    name: "avira-public-config",
    resolveId(source) {
      if (source === "/api/avira/config.js") return { id: source, external: true };
      return null;
    },
    configureServer(server) {
      server.middlewares.use("/api/avira/config.js", (_req, res) => {
        res.setHeader("Content-Type", "application/javascript");
        res.setHeader("Cache-Control", "no-store");
        res.end(publicAviraScript());
      });
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "api/avira/config.js", source: publicAviraScript() });
    },
  };
}

export default defineConfig({
  plugins: [aviraPublicConfigPlugin(), react(), tailwindcss(), jsxLocPlugin()],
  resolve: { alias: {
    "@": path.resolve(import.meta.dirname, "client", "src"),
    "@shared": path.resolve(import.meta.dirname, "shared"),
    "@assets": path.resolve(import.meta.dirname, "attached_assets"),
  } },
  envDir: path.resolve(import.meta.dirname),
  root: path.resolve(import.meta.dirname, "client"),
  publicDir: path.resolve(import.meta.dirname, "client", "public"),
  build: { outDir: path.resolve(import.meta.dirname, "dist/public"), emptyOutDir: true },
  server: { host: true, allowedHosts: ["localhost", "127.0.0.1"], fs: { strict: true, deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/.*"] } },
});
