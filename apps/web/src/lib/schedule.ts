import { paginatedSchema, successSchema } from "@ordo/contracts";
import {
  ShiftSchema,
  PublicShiftSchema,
  PublicationCheckSchema,
  PublicationSchema,
  type PublicationRange,
  type ShiftInput,
  type Employee,
} from "@ordo/contracts/dto";
import type { Message } from "@ordo/i18n";
import type { z } from "zod";
import { ApiFailure, request, read, employees } from "./api";

const zone = "Europe/Paris";
const dateFmt = new Intl.DateTimeFormat("sv-SE", { timeZone: zone });
const timeFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: zone,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
export const day = (instant: string | number) => dateFmt.format(new Date(instant));
export const clock = (instant: string | number) => timeFmt.format(new Date(instant));
export const add = (date: string, n: number) =>
  new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
export const monday = (date: string) => add(date, 1 - (new Date(date).getUTCDay() || 7));
export const month = (date: string, delta = 0) =>
  new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1 + delta, 1)).toISOString().slice(0, 10);
export function period(date: string, monthly = false) {
  const dateFrom = monthly ? month(date) : monday(date);
  return { dateFrom, dateTo: monthly ? add(month(date, 1), -1) : add(dateFrom, 6) };
}
export const label = (
  lang: string,
  date: string,
  options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", weekday: "short" },
) => new Intl.DateTimeFormat(lang, { ...options, timeZone: "UTC" }).format(new Date(date));
export const span = (lang: string, r: PublicationRange) =>
  new Intl.DateTimeFormat(lang, { month: "short", day: "numeric", timeZone: "UTC" }).formatRange(
    new Date(r.dateFrom),
    new Date(r.dateTo),
  );
export const hours = (r: { startAt: string; endAt: string }) => {
  const days = (Date.parse(day(r.endAt)) - Date.parse(day(r.startAt))) / 86400000;
  return clock(r.startAt) + "–" + clock(r.endAt) + (days ? " +" + days : "");
};
// For future Paris shifts test both offsets against the zone itself.
// A skipped or repeated wall minute cannot be saved implicitly.
export function instant(date: string, time: string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !/^\d\d:\d\d$/.test(time)) return null;
  const ms = Date.parse(date + "T" + time + ":00Z");
  if (!Number.isFinite(ms)) return null;
  const matches = [1, 2].map((n) => ms - n * 3600000).filter((t) => day(t) === date && clock(t) === time);
  return matches.length === 1 ? new Date(matches[0]!).toISOString() : null;
}
export function message(e: unknown): Message {
  if (!(e instanceof ApiFailure)) return "failed";
  if (e.status === 401) return "session";
  if ([403, 404].includes(e.status)) return "denied";
  switch (e.code) {
    case "SHIFT_OVERLAP":
      return "schOverlap";
    case "AVAILABILITY_UNSET":
    case "AVAILABILITY_CONFLICT":
      return "schAvailability";
    case "EMPLOYEE_INACTIVE":
    case "MEMBERSHIP_CONFLICT":
      return "schMember";
    case "NO_DRAFT_CHANGES":
      return "schNone";
    case "INVALID_INTERVAL":
    case "INVALID_LOCAL_TIME":
      return "schTime";
    case "INVALID_STATE":
      return "schPast";
  }
  return e.status === 412 || e.status === 409 ? "avChanged" : "failed";
}
export const base = (id: string) => `/api/v1/stores/${encodeURIComponent(id)}` as const;
function tag(res: Response) {
  const etag = res.headers.get("etag");
  if (!etag) throw new ApiFailure(200);
  return etag;
}
export async function pages<T>(
  path:
    | `${ReturnType<typeof base>}/schedule`
    | `${ReturnType<typeof base>}/published-schedule`
    | `${ReturnType<typeof base>}/shift-templates`
    | `${ReturnType<typeof base>}/schedule-templates`
    | "/api/v1/me/schedule",
  range: PublicationRange | undefined,
  schema: z.ZodType<T>,
  signal: AbortSignal,
) {
  const params = new URLSearchParams(range),
    seen = new Set<string>(),
    rows: T[] = [];
  let etag = "";
  while (true) {
    const res = await request(`${path}?${params}`, undefined, signal);
    if (etag && etag !== tag(res)) throw new ApiFailure(412);
    etag = tag(res);
    const { data, meta } = await read(res, paginatedSchema(schema));
    rows.push(...data);
    const cursor = meta.nextCursor;
    if (!cursor) return { rows, etag };
    if (seen.has(cursor)) throw new ApiFailure(200);
    seen.add(cursor);
    params.set("cursor", cursor);
  }
}
export const adminRows = (id: string, r: PublicationRange, signal: AbortSignal) =>
  pages(`${base(id)}/schedule`, r, ShiftSchema, signal);
export const roster = (id: string | undefined, r: PublicationRange, signal: AbortSignal) =>
  pages(id ? `${base(id)}/published-schedule` : "/api/v1/me/schedule", r, PublicShiftSchema, signal);
export async function staff(id: string, signal: AbortSignal) {
  const seen = new Set<string>(),
    rows: Employee[] = [];
  let cursor: string | null = null;
  do {
    const p = await employees(id, cursor, signal);
    rows.push(...p.data);
    cursor = p.meta.nextCursor;
    if (cursor && seen.has(cursor)) throw new ApiFailure(200);
    if (cursor) seen.add(cursor);
  } while (cursor);
  return rows.filter(
    (r) =>
      r.employmentStatus === "ACTIVE" &&
      ["ACTIVE", "INVITED"].includes(r.accountStatus) &&
      r.storeIds.includes(id),
  );
}
const detail = (id: string, shift: string) => `${base(id)}/shifts/${encodeURIComponent(shift)}` as const;
export async function getShift(id: string, shift: string, signal: AbortSignal) {
  const res = await request(detail(id, shift), undefined, signal);
  return { item: (await read(res, successSchema(ShiftSchema))).data, etag: tag(res) };
}
export async function saveShift(
  id: string,
  input: ShiftInput | undefined,
  key: string,
  existing?: Awaited<ReturnType<typeof getShift>>,
) {
  const res = existing
    ? await request(detail(id, existing.item.id), input, undefined, undefined, {
        method: input ? "PUT" : "DELETE",
        etag: existing.etag,
      })
    : await request(`${base(id)}/shifts`, input, undefined, key);
  return (await read(res, successSchema(ShiftSchema))).data;
}
export async function check(id: string, r: PublicationRange, etag: string) {
  const res = await request(`${base(id)}/schedule/publication-checks`, r, undefined, undefined, {
    method: "POST",
    etag,
  });
  return (await read(res, successSchema(PublicationCheckSchema))).data.validationToken;
}
export async function publish(
  id: string,
  r: PublicationRange,
  etag: string,
  validationToken: string,
  key: string,
) {
  const res = await request(`${base(id)}/schedule/publications`, { ...r, validationToken }, undefined, key, {
    method: "POST",
    etag,
  });
  return (await read(res, successSchema(PublicationSchema))).data;
}

export type HistoryPage = { cursor?: string; etag?: string };
export async function publicationHistory(id: string, page: HistoryPage, signal: AbortSignal) {
  const params = new URLSearchParams({ limit: "20" });
  if (page.cursor) params.set("cursor", page.cursor);
  const res = await request(`${base(id)}/schedule/publications?${params}`, undefined, signal);
  const etag = tag(res);
  if (page.etag && page.etag !== etag) throw new ApiFailure(412);
  const { data, meta } = await read(res, paginatedSchema(PublicationSchema));
  if (data.some((row) => row.storeId !== id)) throw new ApiFailure(200);
  return { data, next: meta.nextCursor ? { cursor: meta.nextCursor, etag } : undefined };
}
