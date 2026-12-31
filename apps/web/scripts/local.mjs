import { preview } from "vite";
import { getRequestListener } from "@hono/node-server";
import { pathToFileURL } from "node:url";
import { createIdentityApi } from "../../api/dist/identity.js";
import { localDatabase } from "../../../packages/database/scripts/local.mjs";

export async function serveLocal(password, port, demoHashes) {
  if (!demoHashes && (!password || password.length < 12 || password.length > 128))
    throw new Error("Provide a temporary 12–128 character password.");
  const local = await localDatabase(password, demoHashes);
  const host = demoHashes ? "localhost" : "127.0.0.1",
    origin = "http://" + host + ":" + port;
  try {
    const api = createIdentityApi({
      db: local.db,
      clientIp: demoHashes ? () => "192.0.2.3" : undefined,
      secret: crypto.randomUUID() + crypto.randomUUID(),
      origin,
      invitationTtlMs: 15 * 60 * 1000,
    });
    const listener = getRequestListener(api.fetch);
    const server = await preview({
      configFile: false,
      preview: { host, port, strictPort: true },
      plugins: [
        {
          name: "ordo-disposable-api",
          configurePreviewServer(server) {
            server.middlewares.use((req, res, next) => {
              if (req.headers.host !== host + ":" + port) {
                res.writeHead(403).end();
                return;
              }
              if (!req.url?.startsWith("/api/")) return next();
              delete req.headers["cf-connecting-ip"];
              return listener(req, res);
            });
          },
        },
      ],
    });
    return {
      origin,
      async close() {
        await server.close();
        await local.dispose();
      },
    };
  } catch (error) {
    await local.dispose();
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Interactive runs get a fresh, disposable password. Never print it in captured logs.
  const interactive = !process.env.ORDO_LOCAL_PASSWORD && process.stdout.isTTY;
  const password = interactive ? crypto.randomUUID() : process.env.ORDO_LOCAL_PASSWORD;
  delete process.env.ORDO_LOCAL_PASSWORD;
  const server = await serveLocal(password, 5190);
  console.log("Disposable Ordo · " + server.origin + " · owner");
  if (interactive) process.stdout.write("Temporary owner password · " + password + "\n");
  for (const signal of ["SIGINT", "SIGTERM"])
    process.once(signal, async () => {
      await server.close();
      process.exit(0);
    });
}
