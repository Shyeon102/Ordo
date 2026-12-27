// Disposable, synthetic data only. No account or Cloudflare environment required.
import { fileURLToPath } from "node:url";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { readD1Migrations } from "@cloudflare/vitest-pool-workers";
import { hashPassword } from "better-auth/crypto";
import { seed } from "../dist/seed.js";

export async function localDatabase(password, demoHashes) {
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      cf: false,
      host: "127.0.0.1",
      script: "export default {fetch(){return new Response(null,{status:404})}}",
      modules: true,
      compatibilityDate: "2026-08-22",
      d1Databases: ["DB"],
    }),
  );
  try {
    const db = await mf.getD1Database("DB");
    for (const migration of await readD1Migrations(
      fileURLToPath(new URL("../migrations", import.meta.url)),
    )) {
      await db.batch(migration.queries.map((query) => db.prepare(query)));
    }
    await seed(db);
    if (demoHashes) {
      const { seedDemo } = await import("./demo.mjs");
      await seedDemo(db, demoHashes);
    } else
      await db
        .prepare(
          "INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES(?,'auth-owner','credential','auth-owner',?,?,?)",
        )
        .bind(crypto.randomUUID(), await hashPassword(password), Date.now(), Date.now())
        .run();
    return { db, dispose: () => mf.dispose() };
  } catch (error) {
    await mf.dispose();
    throw error;
  }
}
