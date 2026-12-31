import { z } from "zod";
import { v7 } from "uuid";
import { ClockResultSchema, type ClockIn, type ClockOut } from "@ordo/contracts/dto";
import { ApiError } from "./errors.js";
import { iso, Ledger, deny, invalid } from "./attendance-store.js";
import { localDate } from "./schedule-validation.js";

// Only the edge adapter supplies a client address. Never accept forwarding headers from a browser.
function address(text: string) {
  if (z.ipv4().safeParse(text).success)
    return { bits: 32, n: text.split(".").reduce((n, p) => n * 256n + BigInt(p), 0n) };
  if (!z.ipv6().safeParse(text).success || text.includes("%")) return null;
  const [a, b] = new URL("http://[" + text + "]").hostname.slice(1, -1).split("::");
  const left = a ? a.split(":") : [],
    right = b ? b.split(":") : [];
  const parts = [...left, ...Array(8 - left.length - right.length).fill("0"), ...right];
  return { bits: 128, n: parts.reduce<bigint>((n, p) => n * 65536n + BigInt("0x" + p), 0n) };
}
export function matches(ip: string, range: string) {
  const [host, prefix, ...rest] = range.split("/");
  const a = address(ip),
    b = address(host);
  if (!a || !b || a.bits !== b.bits || rest.length) return false;
  if (prefix === undefined) return a.n === b.n;
  if (!/^(0|[1-9]\d{0,2})$/.test(prefix) || Number(prefix) > a.bits) return false;
  const shift = BigInt(a.bits - Number(prefix));
  return a.n >> shift === b.n >> shift;
}
export async function network(l: Ledger, store: string, ip?: string) {
  if (!l.me.employeeStoreIds.includes(store)) deny();
  if (!ip || !address(ip)) return { reason: "UNAVAILABLE" as const };
  const rows = await l
    .sql(
      `SELECT n.id,n.store_id,n.ip_range FROM store_networks n JOIN stores s ON s.id=n.store_id AND s.status='ACTIVE' WHERE n.organization_id=? AND n.status='ACTIVE' ORDER BY n.id`,
      l.org,
    )
    .all<{ id: string; store_id: string; ip_range: string }>();
  const hit = rows.results.filter((r) => matches(ip, r.ip_range));
  if (new Set(hit.map((r) => r.store_id)).size > 1) return { reason: "AMBIGUOUS" as const };
  if (hit[0]?.store_id !== store) return { reason: "NOT_ALLOWED" as const };
  return { reason: "MATCH" as const, id: hit[0].id };
}
export async function punch(l: Ledger, input: ClockIn | ClockOut, networkId: string) {
  const { storeId: store } = input,
    employee = l.employee,
    now = l.now,
    open = await l.current();
  const out = "sessionId" in input;
  const event = { id: v7(), storeId: store, eventType: out ? "OUT" : "IN", occurredAt: iso(now) };
  const record = () =>
    l.add(
      "INSERT INTO attendance_events VALUES(?,?,?,?,?,?,?,?)",
      event.id,
      l.org,
      employee,
      store,
      event.eventType,
      now,
      networkId,
      now,
    );
  if (out) {
    if (!open) throw new ApiError("NO_OPEN_SESSION");
    if (open.storeId !== store) throw new ApiError("SESSION_STORE_MISMATCH");
    if (open.id !== input.sessionId || open.revision !== input.expectedRevision)
      throw new ApiError("SESSION_CHANGED");
    const start = Date.parse(open.startedAt!);
    if (start >= now) invalid();
    record();
    l.change(
      "UPDATE work_sessions SET clock_out_event_id=?,ended_at=?,status='COMPLETED',revision=revision+1,updated_at=? WHERE id=? AND revision=? AND status='OPEN'",
      event.id,
      now,
      now,
      open.id,
      open.revision,
    );
    await l.periods(store, open.id, start, now);
    return {
      id: open.id,
      data: ClockResultSchema.parse({
        event,
        session: {
          ...open,
          clockOutEventId: event.id,
          endedAt: iso(now),
          status: "COMPLETED",
          revision: open.revision + 1,
        },
        previousIncompleteSessionId: null,
      }),
    };
  }
  const prev = input.previousSession;
  if (open && !prev) throw new ApiError("OPEN_SESSION_EXISTS");
  if (prev && (prev.id !== open?.id || prev.revision !== open.revision))
    throw new ApiError("SESSION_CHANGED");
  if (open) {
    if (Date.parse(open.startedAt!) >= now) throw new ApiError("SESSION_CHANGED");
    await l.unlocked(open.storeId, localDate(Date.parse(open.startedAt!)), localDate(now));
    l.change(
      "UPDATE work_sessions SET status='INCOMPLETE',revision=revision+1,updated_at=? WHERE id=? AND revision=? AND status='OPEN'",
      now,
      open.id,
      open.revision,
    );
    const ex = v7();
    l.add(
      "INSERT INTO attendance_exceptions(id,organization_id,employee_id,store_id,work_session_id,shift_revision_id,exception_type,status,detected_at) VALUES(?,?,?,?,?,?,'MISSING_OUT','OPEN',?)",
      ex,
      l.org,
      employee,
      open.storeId,
      open.id,
      open.shiftRevisionId,
      now,
    );
    await l.notify(open.storeId, employee, "MISSING_OUT", ex, "both");
  }
  const shift = await l
    .sql(
      `SELECT r.id FROM shifts s JOIN shift_revisions r ON r.id=s.published_revision_id WHERE s.organization_id=? AND s.store_id=? AND r.employee_id=? AND r.kind='ASSIGNED' AND r.start_at<=? AND r.end_at>? ORDER BY r.start_at,r.id LIMIT 1`,
      l.org,
      store,
      employee,
      now,
      now,
    )
    .first<string>("id");
  const id = v7();
  record();
  l.add(
    "INSERT INTO work_sessions(id,organization_id,employee_id,store_id,shift_revision_id,clock_in_event_id,started_at,status,revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'OPEN',1,?,?)",
    id,
    l.org,
    employee,
    store,
    shift,
    event.id,
    now,
    now,
    now,
  );
  await l.periods(store, id, now);
  if (!shift) await l.notify(store, employee, "UNSCHEDULED_IN", id, "admin");
  return {
    id,
    data: ClockResultSchema.parse({
      event,
      session: {
        id,
        employeeId: employee,
        storeId: store,
        shiftRevisionId: shift,
        clockInEventId: event.id,
        clockOutEventId: null,
        startedAt: iso(now),
        endedAt: null,
        status: "OPEN",
        revision: 1,
      },
      previousIncompleteSessionId: open?.id ?? null,
    }),
  };
}
