import { PublicationHistory } from "./publication-history";
import { Templates } from "./templates";
import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { Me, Shift, ShiftRevision, Store } from "@ordo/contracts/dto";
import { add, adminRows, clock, day, hours, label, period, staff } from "../lib/schedule";
import { Button } from "./button";
import { Arrows, Days, Failure } from "./schedule-controls";
import { ShiftEditor, type Edit } from "./shift-editor";
import { Publication } from "./publication";
type Props = { me: Me; store?: Store; actions: ReactNode };
export function AdminSchedule({ store, me, actions }: Props) {
  const { t } = useTranslation();
  if (!store)
    return (
      <>
        <h1>{t("weekly")}</h1>
        {actions}
        <p>{t("schScope")}</p>
      </>
    );
  return <Board {...{ store, me, actions }} />;
}
function Board({ store, me, actions }: Props & { store: Store }) {
  const { t } = useTranslation();
  const today = day(me.serverTime);
  const [date, setDate] = useState(today);
  const [monthly, setMonthly] = useState(false);
  const [templates, setTemplates] = useState<"time" | "fixed">();
  const manage = me.permissions.includes("schedule.template.manage");
  const [edit, setEdit] = useState<Edit>();
  const [history, setHistory] = useState(false);
  const [review, setReview] = useState(false);
  const [notice, setNotice] = useState<"avSaved" | "schDone" | "tplDraft">();
  const range = period(date, monthly);
  const canWrite = me.permissions.includes("schedule.write");
  const canPublish = me.permissions.includes("schedule.publish");
  const list = useQuery({
    queryKey: ["schedule", me.userId, store.id, range],
    queryFn: ({ signal }) => adminRows(store.id, range, signal),
    retry: false,
    gcTime: 0,
    enabled: !edit && !review && !templates && !history,
  });
  const people = useQuery({
    queryKey: ["schedule-staff", me.userId, store.id],
    queryFn: ({ signal }) => staff(store.id, signal),
    enabled: (manage || canWrite) && me.permissions.includes("employee.read"),
    retry: false,
    gcTime: 0,
  });
  function refresh(d: string, msg?: "avSaved" | "schDone" | "tplDraft") {
    setEdit(undefined);
    setReview(false);
    setNotice(msg);
    setDate(d);
    if (period(d, monthly).dateFrom === range.dateFrom) void list.refetch();
  }
  if (history)
    return <PublicationHistory store={store} userId={me.userId} close={() => setHistory(false)} />;
  if (templates)
    return (
      <Templates
        store={store}
        date={date}
        people={people.data ?? []}
        manage={manage}
        write={canWrite}
        fixed={templates === "fixed"}
        close={(d) => {
          setTemplates(undefined);
          if (d) setMonthly(false);
          refresh(d ?? date, d ? "tplDraft" : undefined);
        }}
      />
    );
  if (edit)
    return (
      <ShiftEditor
        edit={edit}
        people={people.data ?? []}
        store={store}
        close={(d) => refresh(d ?? date, d ? "avSaved" : undefined)}
      />
    );
  if (review)
    return (
      <Publication
        store={store}
        range={range}
        close={(done) => refresh(date, done ? "schDone" : undefined)}
      />
    );
  const rows = list.data?.rows ?? [];
  const count = rows.filter((s) => s.draft).length;
  const canAdd = canWrite && !people.isError && !!people.data?.length;
  const pair = date === range.dateTo ? [add(date, -1), date] : [date, add(date, 1)];
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1>{t(monthly ? "schMonth" : "weekly")}</h1>
          <p className="mt-1">{store.name} · Europe/Paris</p>
        </div>
        {actions}
        <Button variant="secondary" onClick={() => setHistory(true)}>
          {t("schHistory")}
        </Button>
        {canAdd && <Button onClick={() => setEdit({ date })}>{t("schNew")}</Button>}
      </div>
      {people.isError && <Failure error={people.error} retry={() => void people.refetch()} />}
      {list.isError ? (
        <Failure error={list.error} retry={() => void list.refetch()} />
      ) : list.isPending ? (
        <p>{t("waiting")}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3">
            <div className="stack gap-1">
              <strong className="text-sm">
                {t("schPending")} · {count}
              </strong>
              <p role="status">{t(notice ?? "schDraftOnly")}</p>
            </div>
            {canPublish && (
              <Button disabled={list.isFetching} onClick={() => setReview(true)}>
                {t("schReview")}
              </Button>
            )}
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setTemplates("time")}>
                {t("tplTime")}
              </Button>
              <Button variant="secondary" onClick={() => setTemplates("fixed")}>
                {t("tplFixed")}
              </Button>
              <Button variant="secondary" onClick={() => setMonthly(!monthly)}>
                {t(monthly ? "weekly" : "schMonth")}
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setDate(today);
                  setMonthly(false);
                }}
              >
                {t("schToday")}
              </Button>
            </div>
            <Arrows monthly={monthly} date={date} select={setDate} />
          </div>
          <div className="flex flex-col gap-2">
            <Days monthly={monthly} date={date} select={setDate} marked={rows.map((s) => s.localDate)} />
            <div className="grid items-start gap-3 min-[1180px]:grid-cols-2">
              {pair.map((d) => (
                <div key={d} className={d === date ? "min-w-0" : "hidden min-w-0 min-[1180px]:block"}>
                  <Timeline
                    selected={d === date}
                    date={d}
                    items={rows.filter((s) => s.localDate === d)}
                    edit={canWrite ? setEdit : undefined}
                  />
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </>
  );
}
function minute(date: string, time: string) {
  const [h, m] = clock(time).split(":").map(Number);
  return h! * 60 + m! + (Date.parse(day(time)) - Date.parse(date)) / 60000;
}
function Timeline({
  date,
  items,
  selected,
  edit,
}: {
  date: string;
  items: Shift[];
  selected: boolean;
  edit?: (v: Edit) => void;
}) {
  const { t, i18n } = useTranslation();
  const groups = new Map<string, ShiftRevision>();
  const boxes = items.flatMap((s) => {
    const r = s.draft ?? s.published;
    if (!r || r.kind === "CANCELLED") return [];
    groups.set(r.employeeId, r);
    return [{ s, r, start: minute(date, r.startAt), end: minute(date, r.endAt) }];
  });
  const names = [...groups.values()];
  const start = Math.floor(Math.min(600, ...boxes.map((b) => b.start)) / 60);
  const end = Math.ceil(Math.max(1380, ...boxes.map((b) => b.end)) / 60);
  const compact =
    end > 30 ||
    boxes.some(
      (b) =>
        b.end - b.start < 70 ||
        boxes.some(
          (other) =>
            other !== b &&
            other.r.employeeId === b.r.employeeId &&
            other.start < b.end &&
            b.start < other.end,
        ),
    );
  const heading = label(i18n.language, date);
  return (
    <section className="overflow-hidden rounded-lg border bg-card">
      <div
        className={
          "flex items-center justify-between gap-1 px-3 py-2 " +
          (selected ? "bg-primary text-primary-foreground" : "bg-background")
        }
      >
        <h2>{heading}</h2>
        <span className="text-xs">
          {t("schEmployees")} {names.length}
        </span>
      </div>
      {!boxes.length ? (
        <p className="px-3 py-8 text-center">{t("schEmpty")}</p>
      ) : compact ? (
        <div className="stack p-3">
          {boxes.map(({ s, r }) => (
            <Button
              variant="secondary"
              key={s.id}
              disabled={!edit}
              onClick={() => edit?.({ date, shift: s })}
            >
              {r.employeeName} · {hours(r)} · {t(s.draft ? "schPending" : "schLive")}
            </Button>
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <div
            className="grid text-xs"
            style={{ gridTemplateColumns: "44px repeat(" + names.length + ",minmax(114px,1fr))" }}
          >
            <span className="grid place-items-center border-b text-muted-foreground">{t("schDuration")}</span>
            {names.map((r) => (
              <strong key={r.employeeId} className="border-b px-1 py-3 text-center text-sm">
                {r.employeeName}
              </strong>
            ))}
            <div className="relative my-3" style={{ height: (end - start) * 24 }}>
              {Array.from({ length: end - start + 1 }, (_, i) =>
                i % 2 === 0 || i === end - start ? (
                  <span
                    key={i}
                    style={{ top: i * 24 }}
                    className="absolute inset-x-0 -translate-y-1/2 text-center text-[11px] text-muted-foreground"
                  >
                    {String((start + i) % 24).padStart(2, "0")}:00
                  </span>
                ) : null,
              )}
            </div>
            {names.map((person) => (
              <div
                key={person.employeeId}
                className="relative my-3 border-x border-b"
                style={{
                  backgroundImage:
                    "repeating-linear-gradient(to bottom, var(--border) 0 1px, transparent 1px 24px)",
                }}
              >
                {boxes
                  .filter((b) => b.r.employeeId === person.employeeId)
                  .map(({ s, r, start: a, end: b }) => (
                    <button
                      key={s.id}
                      disabled={!edit}
                      aria-label={[
                        heading,
                        r.employeeName,
                        hours(r),
                        t(s.draft ? "schPending" : "schLive"),
                      ].join(" · ")}
                      onClick={() => edit?.({ date, shift: s })}
                      className="absolute inset-x-1 flex flex-col items-center justify-center rounded-md border-l-4 font-bold tabular-nums hover:underline disabled:cursor-default"
                      style={{
                        top: (a - start * 60) * 0.4,
                        height: (b - a) * 0.4,
                        borderLeftColor: r.color,
                        backgroundColor: "color-mix(in srgb, " + r.color + " 15%, var(--card))",
                      }}
                    >
                      {hours(r)}
                      {b - a >= 120 && (
                        <span className="text-[11px] font-medium">
                          {t(s.draft ? "schPending" : "schLive")}
                        </span>
                      )}
                    </button>
                  ))}
              </div>
            ))}
          </div>
        </div>
      )}
      {items.map(
        (s) =>
          s.draft?.kind === "CANCELLED" && (
            <Button
              key={s.id}
              variant="secondary"
              className="m-2"
              disabled={!edit}
              onClick={() => edit?.({ date, shift: s })}
            >
              {s.draft.employeeName} · {hours(s.draft)} · {t("schCancelled")}
            </Button>
          ),
      )}
    </section>
  );
}
