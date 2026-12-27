import { serveLocal } from "./local.mjs";
import { loadDemo } from "../../../packages/database/scripts/demo.mjs";

const hashes = await loadDemo();
const server = await serveLocal(null, 5190, hashes);
console.log("Ordo · local demo · " + server.origin + "/login · owner / worker_a");
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, async () => {
    await server.close();
    process.exit(0);
  });
