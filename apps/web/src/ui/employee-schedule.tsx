import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import type { Me, Store } from "@ordo/contracts/dto";
import { day, add, period, label, hours, roster } from "../lib/schedule";
import { Availability } from "./availability";
import { Arrows, Days, Failure } from "./schedule-controls";
import { Button } from "./button";
export function EmployeeSchedule({
  me,
  current,
  visible,
  select,
}: {
  me: Me;
  current?: Store;
  visible: Store[];
  select: (v: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const av = params.get("view") === "availability";
  const [team, setTeam] = useState(false);
  const [date, setDate] = useState(() => day(me.serverTime));
  const [detail, setDetail] = useState("");
  const touch = useRef<{ x: number; y: number } | null>(null);
  const range = period(date);
  const store = team ? current?.id : undefined;
  const query = useQuery({
    queryKey: ["roster", me.userId, store, range],
    queryFn: ({ signal }) => roster(store, range, signal),
    enabled: !av && (!team || !!store),
    retry: false,
    gcTime: 0,
  });
  const rows = (query.data?.rows ?? [])
    .filter((r) => !current || r.storeId === current.id)
    .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
  const chosen = rows.find((r) => r.id === detail);
  const name = (id: string) => visible.find((s) => s.id === id)?.name ?? id;
  if (av && me.employeeId)
    return (
      <>
        <h1>{t("avTitle")}</h1>
        <Button variant="secondary" onClick={() => setParams({})}>
          ← {t("schReturn")}
        </Button>
        <Availability me={me} id={me.employeeId} />
      </>
    );
  if (chosen && !query.isError)
    return (
      <>
        <h1>{t("schDetail")}</h1>
        <section className="panel">
          <h2>
            {name(chosen.storeId)} · {chosen.employeeName}
          </h2>
          <p>{label(i18n.language, day(chosen.startAt))}</p>
          <strong>{hours(chosen)}</strong>
        </section>
        <Button variant="secondary" onClick={() => setDetail("")}>
          {t("schReturn")}
        </Button>
      </>
    );
  const byDate = (d: string) => rows.filter((r) => day(r.startAt) === d);
  return (
    <div className="stack">
      <div>
        <h1>{t("schedule")}</h1>
        <p className="mt-1">{t("schPublished")}</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {[false, true].map((v) => (
          <Button
            key={String(v)}
            aria-pressed={team === v}
            variant={team === v ? "default" : "secondary"}
            onClick={() => {
              if (!v && team) select("");
              setTeam(v);
              setDetail("");
              if (v && !current && visible[0]) select(visible[0].id);
            }}
          >
            {t(v ? "schTeam" : "schMine")}
          </Button>
        ))}
      </div>
      <Arrows date={date} select={setDate} />
      {team && <Days date={date} select={setDate} />}
      {team && !store ? (
        <p>{t("storePicker")}</p>
      ) : query.isError ? (
        <Failure error={query.error} retry={() => void query.refetch()} />
      ) : query.isPending ? (
        <p role="status">{t("waiting")}</p>
      ) : team ? (
        <section
          className="stack min-h-44 touch-pan-y"
          onTouchStart={(e) => {
            const p = e.touches[0];
            touch.current = p ? { x: p.clientX, y: p.clientY } : null;
          }}
          onTouchEnd={(e) => {
            const p = e.changedTouches[0],
              s = touch.current;
            touch.current = null;
            if (s && p && Math.abs(s.x - p.clientX) > Math.max(45, Math.abs(s.y - p.clientY)))
              setDate(add(date, s.x > p.clientX ? 1 : -1));
          }}
        >
          <p>{t("schSwipe")}</p>
          <h2>
            {label(i18n.language, date)} · {current?.name}
          </h2>
          {!byDate(date).length && <p>{t("schOff")}</p>}
          {byDate(date).map((r) => (
            <button
              key={r.id}
              className="flex items-center justify-between gap-2 rounded-lg border bg-card p-3 text-sm"
              onClick={() => setDetail(r.id)}
            >
              <strong className="flex min-w-0 items-center gap-2">
                <span className="size-3 shrink-0 rounded-full border" style={{ backgroundColor: r.color }} />
                {r.employeeName}
              </strong>
              <span className="shrink-0">{hours(r)}</span>
            </button>
          ))}
        </section>
      ) : (
        <div className="divide-y text-[13px]">
          {Array.from({ length: 7 }, (_, i) => {
            const d = add(range.dateFrom, i),
              list = byDate(d);
            return (
              <div key={d} className="grid grid-cols-[28%_1fr] items-start gap-1 py-2">
                <strong>
                  {label(i18n.language, d, { weekday: "short", day: "numeric", month: "numeric" })}
                </strong>
                <div>
                  {list.length ? (
                    list.map((r) => (
                      <button
                        key={r.id}
                        className="flex w-full flex-wrap gap-x-3 py-0.5 text-left hover:underline"
                        onClick={() => setDetail(r.id)}
                      >
                        <span className="font-medium">{hours(r)}</span>
                        <span className="text-xs text-muted-foreground">{name(r.storeId)}</span>
                      </button>
                    ))
                  ) : (
                    <p>{t("schOff")}</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
      <Button variant="secondary" onClick={() => setParams({ view: "availability" })}>
        {t("avTitle")}
      </Button>
    </div>
  );
}
