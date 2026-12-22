import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { paginatedSchema, successSchema } from "@ordo/contracts";
import {
  AvailabilityResultSchema,
  EffectiveDaySchema,
  RecurringDaySchema,
  type AvailabilityDay,
  type AvailabilityResult,
  type Me,
} from "@ordo/contracts/dto";
import type { Message } from "@ordo/i18n";
import { ApiFailure, read, request } from "../lib/api";
import { Field } from "./input";
import { Button } from "./button";

const labels = { AVAILABLE: "avYes", UNAVAILABLE: "avNo", PARTIAL: "avTime" } as const;
const types = ["UNAVAILABLE", "AVAILABLE", "PARTIAL"] as const;
type Draft = { type: AvailabilityDay["type"] | ""; times: string[][] };
const clock = (m: number) => [Math.floor(m / 60), m % 60].map((n) => String(n).padStart(2, "0")).join(":");
function draft(day?: AvailabilityDay | null): Draft {
  return {
    type: day?.type ?? "",
    times: day?.windows.map((w) => [clock(w.startMinute), clock(w.endMinute)]) ?? [],
  };
}
function minutes(s: string) {
  if (s === "24:00") return 1440;
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? Number(s.slice(0, 2)) * 60 + Number(s.slice(3)) : NaN;
}
function parse(d: Draft): AvailabilityDay | null {
  if (!d.type) return null;
  if (d.type !== "PARTIAL") return { type: d.type, windows: [] };
  const windows = d.times
    .map((pair) => ({ startMinute: minutes(pair[0] ?? ""), endMinute: minutes(pair[1] ?? "") }))
    .sort((a, b) => a.startMinute - b.startMinute);
  if (
    !windows.length ||
    windows.some(
      (w, i) => !(w.startMinute < w.endMinute && w.startMinute >= (windows[i - 1]?.endMinute ?? 0)),
    )
  )
    return null;
  return { type: d.type, windows };
}
function Day({ value, onChange }: { value: Draft; onChange: (day: Draft) => void }) {
  const { t } = useTranslation();
  const update = (times: string[][]) => onChange({ ...value, times });
  return (
    <div className="stack">
      <div className="flex flex-wrap gap-2">
        {types.map((type) => (
          <Button
            type="button"
            key={type}
            aria-pressed={type === value.type}
            variant={type === value.type ? "default" : "secondary"}
            onClick={() => onChange({ type, times: value.times.length ? value.times : [["", ""]] })}
          >
            {t(labels[type])}
          </Button>
        ))}
      </div>
      {value.type === "PARTIAL" && (
        <>
          <p>{t("avHours")}</p>
          {value.times.map((pair, i) => (
            <div className="grid grid-cols-[1fr_1fr_auto] items-center gap-1" key={i}>
              {pair.map((v, j) => (
                <Field
                  className="min-w-0"
                  key={j}
                  label={t(j ? "avEnd" : "avStart")}
                  placeholder="HH:MM"
                  maxLength={5}
                  value={v}
                  onChange={(e) =>
                    update(
                      value.times.map((p, k) =>
                        i === k ? p.map((s, l) => (l === j ? e.target.value : s)) : p,
                      ),
                    )
                  }
                />
              ))}
              <Button
                type="button"
                variant="secondary"
                disabled={value.times.length === 1}
                aria-label={t("avRemove")}
                onClick={() => update(value.times.filter((_, k) => k !== i))}
              >
                ×
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="secondary"
            disabled={value.times.length >= 24}
            onClick={() => update([...value.times, ["", ""]])}
          >
            + {t("avAdd")}
          </Button>
        </>
      )}
    </div>
  );
}
type Props = { me: Me; id: string; name?: string };
type Selection = { week: boolean; from: string; to: string };
export function Availability(props: Props) {
  const { t } = useTranslation();
  const [week, setWeek] = useState(true);
  const [range, setRange] = useState(false);
  const [from, setFrom] = useState(() =>
    new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(new Date(props.me.serverTime)),
  );
  const [end, setEnd] = useState(from);
  const [busy, setBusy] = useState(false);
  const to = range && !week ? end : from;
  const count = (Date.parse(to) - Date.parse(from)) / 86400000 + 1;
  function toggle(left: Message, right: Message, first: boolean, set: (b: boolean) => void) {
    return (
      <div className="grid grid-cols-2 gap-2">
        {[left, right].map((label, i) => (
          <Button
            key={label}
            variant={first === (i === 0) ? "default" : "secondary"}
            aria-pressed={first === (i === 0)}
            onClick={() => set(i === 0)}
          >
            {t(label)}
          </Button>
        ))}
      </div>
    );
  }
  return (
    <div className="stack">
      {props.name && <h2>{props.name}</h2>}
      <fieldset className="stack min-w-0" disabled={busy}>
        {toggle("avWeek", "avDates", week, setWeek)}
        {!week && toggle("avOne", "avRange", !range, (v) => setRange(!v))}
        <div className={week ? "" : "panel"}>
          <Field
            label={t(week ? "avEffective" : "avFrom")}
            type="date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              if (end < e.target.value) setEnd(e.target.value);
            }}
          />
          {!week && range && (
            <Field
              label={t("avTo")}
              type="date"
              min={from}
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          )}
        </div>
      </fieldset>
      {count >= 1 && count <= 31 ? (
        <Editor
          key={JSON.stringify([props.id, week, from, to, range])}
          {...props}
          {...{ week, from, to, busy, setBusy }}
        />
      ) : (
        <p role="alert">{t("avInvalid")}</p>
      )}
    </div>
  );
}
function Editor({
  me,
  id,
  name,
  week,
  from,
  to,
  busy,
  setBusy,
}: Props & Selection & { busy: boolean; setBusy: (v: boolean) => void }) {
  const { t, i18n } = useTranslation();
  const self = me.employeeId === id;
  const canEdit = self || me.permissions.includes("availability.update");
  const base = `/api/v1/employees/${encodeURIComponent(id)}/availability` as const;
  const params = new URLSearchParams({ dateFrom: from, dateTo: to });
  const url = week ? (`${base}/recurring?asOf=${from}` as const) : (`${base}?${params}` as const);
  const query = useQuery({
    queryKey: ["availability", me.userId, url],
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async ({ signal }) => {
      const res = await request(url, undefined, signal);
      const etag = res.headers.get("etag");
      if (!etag) throw new ApiFailure(200);
      const rows = week ? (await read(res, paginatedSchema(RecurringDaySchema))).data : [];
      const dates = week ? [] : (await read(res, paginatedSchema(EffectiveDaySchema))).data;
      return {
        etag,
        dates,
        days: Array.from({ length: 7 }, (_, i) =>
          draft(rows.find((r) => r.dayOfWeek === i + 1)?.availability),
        ),
      };
    },
  });
  const [days, setDays] = useState<Draft[]>();
  const [exception, setException] = useState(draft());
  const [reason, setReason] = useState("");
  const [error, setError] = useState<Message>();
  const [result, setResult] = useState<AvailabilityResult>();
  const [confirm, setConfirm] = useState(false);
  const data = query.data;
  const weekday = (i: number) =>
    new Intl.DateTimeFormat(i18n.language, { weekday: "short", timeZone: "UTC" }).format(
      Date.UTC(2026, 0, 5 + i),
    );
  const describe = (d: Draft) =>
    !d.type
      ? t("avUnset")
      : d.type === "PARTIAL"
        ? d.times.map((p) => p.join("–")).join(" / ")
        : t(labels[d.type]);
  function clearValidation() {
    if (error === "required" || error === "avHours") setError(undefined);
  }
  function reset() {
    setDays(undefined);
    setException(draft());
    setError(undefined);
    setReason("");
    setConfirm(false);
  }
  async function save(remove: boolean) {
    if (!data || busy || error === "avChanged") return;
    setError(undefined);
    setResult(undefined);
    const recurring = days?.map((d, i) => ({ dayOfWeek: i + 1, availability: parse(d) }));
    const availability = parse(exception);
    if (!remove && (week ? !recurring || recurring.some((r) => !r.availability) : !availability)) {
      setError((week ? days?.some((d) => !d.type) : !exception.type) ? "required" : "avHours");
      return;
    }
    if (!self && !reason.trim()) {
      setError("required");
      return;
    }
    const body = {
      ...(!self ? { reason: reason.trim() } : {}),
      ...(remove ? {} : week ? { effectiveFrom: from, days: recurring } : { availability }),
    };
    setBusy(true);
    try {
      const res = await request(
        week ? `${base}/recurring` : `${base}/overrides?${params}`,
        body,
        undefined,
        crypto.randomUUID(),
        { method: remove ? "DELETE" : "PUT", etag: data.etag },
      );
      setResult((await read(res, successSchema(AvailabilityResultSchema))).data);
      reset();
      await query.refetch();
    } catch (e) {
      setError(
        e instanceof ApiFailure && [409, 412].includes(e.status)
          ? "avChanged"
          : e instanceof ApiFailure && [403, 404].includes(e.status)
            ? "denied"
            : "failed",
      );
    } finally {
      setBusy(false);
    }
  }
  const notice = result && (
    <p role="status">
      {t("avSaved")}{" "}
      {!!result.conflicts.length && (
        <strong>
          {t("avConflict")} {[...new Set(result.conflicts.map((c) => c.localDate))].join(", ")}
        </strong>
      )}
    </p>
  );
  if (query.isError)
    return (
      <>
        {notice}
        <p role="alert">
          {t(
            query.error instanceof ApiFailure && [403, 404].includes(query.error.status)
              ? "denied"
              : "failed",
          )}
        </p>
        <Button onClick={() => void query.refetch()}>{t("tryAgain")}</Button>
      </>
    );
  if (!data || query.isFetching) return <p role="status">{t("waiting")}</p>;
  return (
    <fieldset
      disabled={busy}
      className={name ? "grid items-start gap-4 lg:grid-cols-2 min-w-0" : "stack min-w-0"}
    >
      <div className="panel min-w-0">
        <ul className="divide-y">
          {week
            ? (days ?? data.days).map((d, i) => (
                <li className="py-2 text-sm" key={i}>
                  <div className="flex justify-between gap-2">
                    <span>{weekday(i)}</span>
                    {!days && <strong className="text-right">{describe(d)}</strong>}
                  </div>
                  {days && (
                    <Day
                      value={d}
                      onChange={(next) => {
                        clearValidation();
                        setDays(days.map((day, k) => (k === i ? next : day)));
                      }}
                    />
                  )}
                </li>
              ))
            : data.dates.map((r) => (
                <li key={r.localDate} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                  <span>
                    {r.localDate} {r.source === "OVERRIDE" && t("avDates")}
                  </span>
                  <strong>{describe(draft(r.availability))}</strong>
                </li>
              ))}
        </ul>
      </div>
      <div className={name ? "panel" : "stack"}>
        {notice}
        {canEdit &&
          (week && !days ? (
            <Button
              onClick={() => {
                setResult(undefined);
                setDays(data.days);
              }}
            >
              {t("avEdit")}
            </Button>
          ) : (
            <>
              {!week && (
                <>
                  <Day
                    value={exception}
                    onChange={(d) => {
                      setResult(undefined);
                      clearValidation();
                      setException(d);
                      setConfirm(false);
                    }}
                  />
                  {from !== to && <p>{t("avHint")}</p>}
                </>
              )}
              {!self && (
                <>
                  <p>{t("avReview")}</p>
                  <Field
                    label={t("avReason")}
                    maxLength={2000}
                    value={reason}
                    onChange={(e) => {
                      clearValidation();
                      setReason(e.target.value);
                    }}
                  />
                </>
              )}
              {error && <p role="alert">{t(error)}</p>}
              {error === "avChanged" ? (
                <Button
                  onClick={() => {
                    reset();
                    void query.refetch();
                  }}
                >
                  {t("avReload")}
                </Button>
              ) : confirm ? (
                <>
                  <p>{t("avConfirm")}</p>
                  <Button onClick={() => void save(true)}>{t("avRemove")}</Button>
                  <Button variant="secondary" onClick={() => setConfirm(false)}>
                    {t("cancel")}
                  </Button>
                </>
              ) : (
                <>
                  <Button onClick={() => void save(false)}>{t(week ? "avSave" : "avApply")}</Button>
                  {week ? (
                    <Button variant="secondary" onClick={reset}>
                      {t("cancel")}
                    </Button>
                  ) : (
                    data.dates.some((d) => d.source === "OVERRIDE") && (
                      <Button variant="secondary" onClick={() => setConfirm(true)}>
                        {t("avDelete")}
                      </Button>
                    )
                  )}
                </>
              )}
            </>
          ))}
      </div>
    </fieldset>
  );
}
