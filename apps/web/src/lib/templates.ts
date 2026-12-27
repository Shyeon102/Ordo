import { successSchema } from "@ordo/contracts";
import {
  ShiftTemplateSchema,
  ScheduleTemplateSchema,
  TemplateApplyResultSchema,
  type ShiftTemplate,
  type ScheduleTemplate,
  type Shift,
} from "@ordo/contracts/dto";
import { ApiFailure, read, request } from "./api";
import { base, pages, add, clock, day, instant, adminRows, period } from "./schedule";

export type Input = Omit<ShiftTemplate, "id" | "storeId"> | Omit<ScheduleTemplate, "id" | "storeId">;
export const time = (minute: number) =>
  [Math.floor(minute / 60), minute % 60].map((n) => String(n).padStart(2, "0")).join(":");
export const minute = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
export function interval(t: { startMinute: number; endMinute: number }) {
  return time(t.startMinute) + "–" + time(t.endMinute) + (t.startMinute > t.endMinute ? " +1" : "");
}
export function snapshot(rows: Shift[]) {
  const items: ScheduleTemplate["items"] = [];
  for (const s of rows) {
    const r = s.draft ?? s.published;
    if (!r || r.kind === "CANCELLED") continue;
    const startMinute = minute(clock(r.startAt)),
      endMinute = minute(clock(r.endAt));
    const endDate = add(s.localDate, Number(endMinute < startMinute));
    if (
      startMinute === endMinute ||
      day(r.endAt) !== endDate ||
      instant(s.localDate, time(startMinute)) !== new Date(r.startAt).toISOString() ||
      instant(endDate, time(endMinute)) !== new Date(r.endAt).toISOString()
    )
      return null;
    items.push({
      dayOfWeek: new Date(s.localDate).getUTCDay() || 7,
      employeeId: r.employeeId,
      startMinute,
      endMinute,
    });
  }
  return items.length <= 500 ? items : null;
}
export const times = (id: string, signal: AbortSignal) =>
  pages(`${base(id)}/shift-templates`, undefined, ShiftTemplateSchema, signal);
export const patterns = (id: string, signal: AbortSignal) =>
  pages(`${base(id)}/schedule-templates`, undefined, ScheduleTemplateSchema, signal);
const path = (store: string, fixed: boolean) =>
  `${base(store)}/${fixed ? "schedule-templates" : "shift-templates"}` as const;
export async function fetchTemplate(store: string, fixed: boolean, id: string, signal: AbortSignal) {
  const res = await request(`${path(store, fixed)}/${encodeURIComponent(id)}`, undefined, signal);
  const etag = res.headers.get("etag");
  if (!etag) throw new ApiFailure(200);
  const item = fixed
    ? (await read(res, successSchema(ScheduleTemplateSchema))).data
    : (await read(res, successSchema(ShiftTemplateSchema))).data;
  return { item, etag };
}
export async function save(
  store: string,
  input: Input,
  key: string,
  existing?: Awaited<ReturnType<typeof fetchTemplate>>,
) {
  const url = path(store, "items" in input);
  const res = existing
    ? await request(`${url}/${encodeURIComponent(existing.item.id)}`, input, undefined, undefined, {
        method: "PUT",
        etag: existing.etag,
      })
    : await request(url, input, undefined, key);
  return "items" in input
    ? read(res, successSchema(ScheduleTemplateSchema))
    : read(res, successSchema(ShiftTemplateSchema));
}
export async function preview(store: string, id: string, date: string, signal: AbortSignal) {
  const range = period(date);
  // Read the week first. Any subsequent template edit also invalidates this ETag.
  const { etag } = await adminRows(store, range, signal);
  const { item } = await fetchTemplate(store, true, id, signal);
  return { pattern: ScheduleTemplateSchema.parse(item), range, etag };
}
export async function apply(store: string, plan: Awaited<ReturnType<typeof preview>>, key: string) {
  const res = await request(
    `${path(store, true)}/${encodeURIComponent(plan.pattern.id)}/apply`,
    { weekStart: plan.range.dateFrom },
    undefined,
    key,
    { method: "POST", etag: plan.etag },
  );
  return (await read(res, successSchema(TemplateApplyResultSchema))).data;
}
