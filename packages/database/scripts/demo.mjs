// Only called on a fresh synthetic Miniflare database, never on a remote binding.
import { hashPassword } from "better-auth/crypto";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const dir = join(homedir(), ".config", "ordo");
const file = join(dir, "local-demo.json");
export async function demoHashes(owner, employee) {
  if (
    [owner, employee].some((p) => typeof p !== "string" || p.length < 12 || p.length > 128) ||
    owner === employee
  )
    throw Error("Use two distinct 12–128 character demo passwords.");
  return { owner: await hashPassword(owner), employee: await hashPassword(employee) };
}
export async function provision(owner, employee) {
  const hashes = await demoHashes(owner, employee);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await writeFile(file, JSON.stringify(hashes), { mode: 0o600, flag: "wx" });
}
export async function loadDemo() {
  return JSON.parse(await readFile(file, "utf8"));
}
export async function seedDemo(db, { owner, employee }) {
  if (!owner || !employee || owner === employee) throw Error("Missing local demo hashes");
  const now = Date.now(),
    statements = [];
  const add = (sql, ...args) => statements.push(db.prepare(sql).bind(...args));
  for (const [id, hash] of [
    ["auth-owner", owner],
    ["auth-worker-a", employee],
  ]) {
    add(
      "INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES(?,?,'credential',?,?,?,?)",
      crypto.randomUUID(),
      id,
      id,
      hash,
      now,
      now,
    );
  }
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(now);
  const monday = Date.parse(today) + (8 - (new Date(today).getUTCDay() || 7)) * 86400000;
  const template = crypto.randomUUID();
  add(
    "INSERT INTO schedule_templates VALUES(?,'demo','east',?,'owner',?,?)",
    template,
    "월·화 기본 근무",
    now,
    now,
  );
  const weekend = crypto.randomUUID();
  add("INSERT INTO schedule_templates VALUES(?,'demo','east',?,'owner',?,?)", weekend, "주말 저녁", now, now);
  for (const d of [6, 7])
    add(
      "INSERT INTO schedule_template_items VALUES(?,'demo',?,'worker-a',?,1080,1320)",
      crypto.randomUUID(),
      weekend,
      d,
    );
  for (const [name, start, end, color] of [
    ["점심", 660, 870, "#9b7955"],
    ["해피타임", 900, 1050, "#548675"],
    ["저녁", 1080, 1320, "#64548c"],
    ["마감 지원", 1320, 60, "#454545"],
  ]) {
    add(
      "INSERT INTO shift_templates VALUES(?,'demo','east',?,?,?,?,'ACTIVE',?,?)",
      crypto.randomUUID(),
      name,
      start,
      end,
      color,
      now,
      now,
    );
  }
  // Replace only the synthetic Monday availability for this demo.
  add("DELETE FROM recurring_availability_windows WHERE availability_id='mon'");
  add("UPDATE recurring_availabilities SET availability_type='AVAILABLE' WHERE id='mon'");
  for (const [worker, start, end] of [
    ["worker-a", 630, 900],
    ["worker-b", 660, 870],
    ["manager-east", 1080, 1350],
  ]) {
    for (let d = 1; d <= 7; d++) {
      if (worker === "worker-a" && d === 1) continue;
      add(
        "INSERT INTO recurring_availabilities VALUES(?,'demo',?,?,'AVAILABLE',?,NULL,'owner',?,?)",
        crypto.randomUUID(),
        worker,
        d,
        today,
        now,
        now,
      );
    }
    for (const d of [1, 2]) {
      const ms = monday + (d - 1) * 86400000;
      const date = new Date(ms).toISOString().slice(0, 10);
      // Demo shifts are daytime Monday/Tuesday, outside Paris clock transitions.
      const hour = Number(
        new Intl.DateTimeFormat("en-GB", {
          hour: "2-digit",
          hourCycle: "h23",
          timeZone: "Europe/Paris",
        }).format(ms + 12 * 3600000),
      );
      const midnight = ms - (hour - 12) * 3600000;
      const shift = crypto.randomUUID(),
        rev = crypto.randomUUID();
      add(
        "INSERT INTO schedule_template_items VALUES(?,'demo',?,?,?,?,?)",
        crypto.randomUUID(),
        template,
        worker,
        d,
        start,
        end,
      );
      add("INSERT INTO shifts VALUES(?,'demo','east',?,NULL,NULL,'owner',?,?)", shift, date, now, now);
      add(
        "INSERT INTO shift_revisions VALUES(?,'demo',?,?,NULL,'ASSIGNED',?,?,NULL,'owner',?)",
        rev,
        shift,
        worker,
        midnight + start * 60000,
        midnight + end * 60000,
        now,
      );
      add("UPDATE shifts SET draft_revision_id=? WHERE id=?", rev, shift);
    }
  }
  await db.batch(statements);
}
