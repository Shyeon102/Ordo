import { fileURLToPath } from "node:url";
import { getRequestListener } from "@hono/node-server";
import tailwind from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Connect } from "vite";
import app from "../api/src/index.ts";

const listener = getRequestListener(app.fetch);
const api: Connect.NextHandleFunction = (req, res, next) => {
  if (req.url?.startsWith("/api/")) return listener(req, res);
  next();
};

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  plugins: [
    react(),
    tailwind(),
    {
      name: "ordo-local-api",
      configureServer(server) {
        server.middlewares.use(api);
      },
      configurePreviewServer(server) {
        server.middlewares.use(api);
      },
    },
  ],
  build: {
    reportCompressedSize: false,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: "react", test: /node_modules\/(react|react-dom|react-router)\// }],
        },
      },
    },
  },
});
