import { useState, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { paginatedSchema, successSchema } from "@ordo/contracts";
import {
  AttendanceStatusSchema,
  NetworkStatusSchema,
  ClockResultSchema,
  SessionSchema,
  CorrectionSchema,
  ReviewContextSchema,
  ExceptionSchema,
  SessionDetailSchema,
  type Me,
  type Store,
  type Session,
  type Correction,
  type Exception,
} from "@ordo/contracts/dto";
import type { Message } from "@ordo/i18n";
import type { z } from "zod";
import { request, read, ApiFailure, type Endpoint } from "../lib/api";
import { base, clock, day, instant, staff, roster, hours, message } from "../lib/schedule";
import { Button } from "./button";
import { Field } from "./input";
import { Failure } from "./schedule-controls";

const mine = "/api/v1/me" as const;
const stamp = (v?: string | null) => (v ? day(v) + " " + clock(v) : "—");
const interval = (s: Session) => stamp(s.startedAt) + " → " + stamp(s.endedAt);
async function get<T>(path: Endpoint, schema: z.ZodType<T>, signal: AbortSignal) {
  const response = await request(path, undefined, signal);
  return { data: (await read(response, successSchema(schema))).data, tag: response.headers.get("etag") };
}
async function list<T>(path: Endpoint, schema: z.ZodType<T>, signal: AbortSignal) {
  const rows: T[] = [],
    seen = new Set<string>();
  let url = path,
    etag: string | null = null;
  while (true) {
    const response = await request(url, undefined, signal);
    const next = response.headers.get("etag");
    if (!next || (etag && etag !== next)) throw new ApiFailure(412);
    etag = next;
    const { data, meta } = await read(response, paginatedSchema(schema));
    rows.push(...data);
    if (!meta.nextCursor) return rows;
    if (seen.has(meta.nextCursor)) throw new ApiFailure(500);
    seen.add(meta.nextCursor);
    url = (path + "&cursor=" + encodeURIComponent(meta.nextCursor)) as Endpoint;
  }
}
function useCommand() {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false),
    [note, setNote] = useState<Message>();
  const pending = useRef<{ payload: string; key: string } | null>(null);
  const lock = useRef(false);
  async function send(path: Endpoint, body: object, tag?: string | null) {
    if (lock.current) return false;
    if (tag === null) {
      setNote("failed");
      return false;
    }
    lock.current = true;
    setBusy(true);
    setNote(undefined);
    const payload = JSON.stringify([path, body, tag]);
    if (pending.current?.payload !== payload) pending.current = { payload, key: crypto.randomUUID() };
    try {
      const res = await request(
        path,
        body,
        undefined,
        pending.current.key,
        tag ? { method: "POST", etag: tag } : undefined,
      );
      if (path.includes("/attendance/clock-")) await read(res, successSchema(ClockResultSchema));
      pending.current = null;
      setNote("attSaved");
      return true;
    } catch (e) {
      const uncertain = !(e instanceof ApiFailure) || e.status >= 500 || e.status < 400;
      if (!uncertain) pending.current = null;
      setNote(
        uncertain
          ? "attUnknown"
          : e.code === "PERIOD_LOCKED"
            ? "attLocked"
            : e.code === "NETWORK_NOT_ALLOWED" || e.code === "NETWORK_AMBIGUOUS"
              ? "attDenied"
              : e.code === "INVALID_INTERVAL"
                ? "attInvalid"
                : message(e),
      );
      return false;
    } finally {
      await client.invalidateQueries({ queryKey: ["attendance"] });
      lock.current = false;
      setBusy(false);
    }
  }
  return { send, busy, note };
}
type Props = { me: Me; store?: Store; manager: boolean };
export function Attendance({ me, store, manager }: Props) {
  const { t } = useTranslation();
  const [date, setDate] = useState(day(me.serverTime));
  const [selection, select] = useState<Selection>();
  const scope = manager && store ? base(store.id) : mine;
  const details = useQuery({
    queryKey: ["attendance", me.userId, scope, store?.id, date],
    enabled: !!store,
    retry: false,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const [sessions, requests, exceptions] = await Promise.all([
        list(`${scope}/work-sessions?dateFrom=${date}&dateTo=${date}&limit=100`, SessionSchema, signal),
        list(`${scope}/correction-requests?limit=100`, CorrectionSchema, signal),
        list(`${scope}/attendance-exceptions?status=OPEN&limit=100`, ExceptionSchema, signal),
      ]);
      return { sessions, requests, exceptions };
    },
  });
  const people = useQuery({
    queryKey: ["attendance", "people", me.userId, store?.id],
    enabled: !!store && manager && me.permissions.includes("employee.read"),
    gcTime: 0,
    retry: false,
    queryFn: ({ signal }) => staff(store!.id, signal),
  });
  const name = (id: string) => people.data?.find((e) => e.id === id)?.displayName ?? id;
  if (store && selection)
    return <CorrectionPanel {...{ store, manager, selection, me }} close={() => select(undefined)} />;
  const adjust = !manager || me.permissions.includes("attendance.adjust");
  const rows = details.data;
  return (
    <>
      {!manager && <Punch {...{ me, store }} />}
      <section className="panel">
        <h2>{t("review")}</h2>
        {!store ? (
          <p>{t("attPick")}</p>
        ) : (
          <>
            <p>{store.name} · Europe/Paris</p>
            <Field
              label={t("attDay")}
              type="date"
              value={date}
              onChange={(e) => {
                if (e.target.value) setDate(e.target.value);
              }}
            />
            {!manager && (
              <Button variant="secondary" onClick={() => select({ kind: "new", date })}>
                {t("attRequest")}
              </Button>
            )}
            {details.isError ? (
              <Failure error={details.error} retry={() => void details.refetch()} />
            ) : !rows ? (
              <p>{t("waiting")}</p>
            ) : (
              <>
                {!rows.sessions.some((s) => s.storeId === store.id) && <p>{t("attEmpty")}</p>}
                {rows.sessions
                  .filter((s) => s.storeId === store.id)
                  .map((s) => (
                    <div className="grid gap-2 border-t pt-3" key={s.id}>
                      <strong className="text-sm">
                        {manager && name(s.employeeId) + " · "}
                        {t(state[s.status])}
                      </strong>
                      <p>{interval(s)}</p>
                      {adjust && s.status !== "VOID" && (
                        <Button
                          variant="secondary"
                          onClick={() =>
                            select({
                              kind: "session",
                              session: s,
                              ex: rows.exceptions.find((e) => e.workSessionId === s.id),
                            })
                          }
                        >
                          {t(manager ? "attEdit" : "attRequest")}
                        </Button>
                      )}
                    </div>
                  ))}
                {rows.exceptions
                  .filter((e) => e.storeId === store.id)
                  .map((e) => (
                    <div className="grid gap-2 border-t pt-3" key={e.id}>
                      <strong>{t(state[e.exceptionType])}</strong>
                      <p>
                        {manager && name(e.employeeId) + " · "}
                        {t("attDetected")} {stamp(e.detectedAt)}
                      </p>
                      {adjust && !e.workSessionId && (
                        <Button variant="secondary" onClick={() => select({ kind: "new", date, ex: e })}>
                          {t(manager ? "attEdit" : "attRequest")}
                        </Button>
                      )}
                      {manager && adjust && <Resolution store={store} ex={e} />}
                    </div>
                  ))}
                <h2>{t("attRequests")}</h2>
                {rows.requests
                  .filter((q) => q.storeId === store.id)
                  .map((q) => (
                    <div key={q.id} className="grid gap-2 border-t pt-3 break-words">
                      <strong className="text-sm">
                        {q.localDate} · {t(state[q.status])}
                      </strong>
                      <p>
                        {manager && name(q.employeeId) + " · "}
                        {q.reason}
                      </p>
                      <p>
                        {stamp(q.requestedStartAt)} → {stamp(q.requestedEndAt)}
                      </p>
                      {q.reviewNote && <p>{q.reviewNote}</p>}
                      {adjust && q.status === "PENDING" && (
                        <Button variant="secondary" onClick={() => select({ kind: "request", q })}>
                          {t("attDetail")}
                        </Button>
                      )}
                    </div>
                  ))}
              </>
            )}
          </>
        )}
      </section>
    </>
  );
}
const state: Record<Session["status"] | Exception["exceptionType"] | Correction["status"], Message> = {
  OPEN: "attOpen",
  INCOMPLETE: "attIncomplete",
  COMPLETED: "attDone",
  VOID: "attVoid",
  MISSING_IN: "attMissingIn",
  MISSING_OUT: "attMissingOut",
  MISSING_BOTH: "attBoth",
  INCORRECT_TIME: "attWrong",
  PENDING: "attPending",
  CANCELLED: "attCancelled",
  APPROVED: "attApproved",
  APPROVED_WITH_CHANGES: "attChanged",
  REJECTED: "attRejected",
};
function Punch({ me, store }: Omit<Props, "manager">) {
  const { t } = useTranslation();
  const { send, busy, note } = useCommand();
  const [confirm, setConfirm] = useState<string>();
  const status = useQuery({
    queryKey: ["attendance", "punch", me.userId, store?.id],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const [s, n] = await Promise.all([
        get("/api/v1/me/attendance/status", AttendanceStatusSchema, signal),
        store
          ? get(
              `${mine}/attendance/network?storeId=${encodeURIComponent(store.id)}`,
              NetworkStatusSchema,
              signal,
            )
          : null,
      ]);
      return { ...s.data, allowed: n?.data.allowed };
    },
  });
  const today = day(status.data?.serverTime ?? me.serverTime);
  const schedule = useQuery({
    enabled: !!store,
    queryKey: ["attendance", "today", me.userId, today],
    gcTime: 0,
    retry: false,
    queryFn: ({ signal }) => roster(undefined, { dateFrom: today, dateTo: today }, signal),
  });
  const open = status.data?.openSession;
  const disabled = !store || !status.data?.allowed || status.isError || busy || status.isFetching;
  async function submit(out: boolean) {
    if (!store || disabled) return;
    if (!out && open && confirm !== open.id) {
      setConfirm(open.id);
      return;
    }
    const body =
      out && open
        ? { sessionId: open.id, expectedRevision: open.revision }
        : open
          ? { previousSession: { id: open.id, revision: open.revision, confirmMissingOut: true } }
          : {};
    setConfirm(undefined);
    await send(`${mine}/attendance/${out ? "clock-out" : "clock-in"}`, { storeId: store.id, ...body });
  }
  return (
    <>
      <section className="panel">
        <h2>{t("clock")}</h2>
        {open && (
          <strong>
            {t("attOpen")} · {stamp(open.startedAt)}
          </strong>
        )}
        <p>
          {t(
            !store
              ? "attPick"
              : status.isError
                ? "clockUnavailable"
                : status.isPending
                  ? "waiting"
                  : status.data.allowed
                    ? "attAllowed"
                    : "attDenied",
          )}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Button disabled={disabled || (!!open && confirm === open.id)} onClick={() => void submit(false)}>
            {t("clockIn")}
          </Button>
          <Button
            disabled={disabled || open?.storeId !== store?.id || !open}
            variant="secondary"
            onClick={() => void submit(true)}
          >
            {t("clockOut")}
          </Button>
        </div>
        {open && confirm === open.id && (
          <div className="grid gap-2" role="alert">
            <p>{t("attConfirm")}</p>
            <Button disabled={disabled} onClick={() => void submit(false)}>
              {t("attAgain")}
            </Button>
            <Button variant="secondary" onClick={() => setConfirm(undefined)}>
              {t("attBack")}
            </Button>
          </div>
        )}
        {note && <p role="status">{t(note)}</p>}
        <Button
          variant="secondary"
          disabled={busy || status.isFetching}
          onClick={() => void status.refetch()}
        >
          {t("attRefresh")}
        </Button>
      </section>
      <section className="panel">
        <h2>{t("todaySchedule")}</h2>
        {!store ? (
          <p>{t("attPick")}</p>
        ) : schedule.isError ? (
          <Failure error={schedule.error} retry={() => void schedule.refetch()} />
        ) : schedule.isPending ? (
          <p>{t("waiting")}</p>
        ) : schedule.data.rows.some((s) => s.storeId === store.id) ? (
          schedule.data.rows
            .filter((s) => s.storeId === store.id)
            .map((s) => (
              <p key={s.id}>
                {store.name} · {hours(s)}
              </p>
            ))
        ) : (
          <p>{t("attNoPlan")}</p>
        )}
      </section>
    </>
  );
}
type Selection =
  | { kind: "new"; date: string; ex?: Exception }
  | { kind: "session"; session: Session; ex?: Exception }
  | { kind: "request"; q: Correction };

function CorrectionPanel({
  store,
  manager,
  selection,
  me,
  close,
}: Props & { store: Store; selection: Selection; close: () => void }) {
  const { t } = useTranslation();
  const { send, note, busy } = useCommand();
  const q = selection.kind === "request" ? selection.q : null;
  const s = selection.kind === "session" ? selection.session : null;
  const ex = selection.kind === "new" ? selection.ex : undefined;
  const path = manager ? base(store.id) : mine;
  const details = useQuery({
    queryKey: ["attendance-detail", me.userId, store.id, manager, selection],
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async ({ signal }) => {
      if (q && manager) {
        const { data, tag } = await get(
          `${base(store.id)}/correction-requests/${encodeURIComponent(q.id)}`,
          ReviewContextSchema,
          signal,
        );
        return { tag, session: data.session, context: data, request: data.request, events: data.rawEvents };
      }
      if (q) {
        const { data, tag } = await get(
          `${mine}/correction-requests/${encodeURIComponent(q.id)}`,
          CorrectionSchema,
          signal,
        );
        return { tag, request: data };
      }
      if (manager && ex) {
        const { tag } = await get(
          `${base(store.id)}/attendance-exceptions/${encodeURIComponent(ex.id)}`,
          ExceptionSchema,
          signal,
        );
        return { tag };
      }
      if (manager && s) {
        const { data, tag } = await get(
          `${base(store.id)}/work-sessions/${encodeURIComponent(s.id)}`,
          SessionDetailSchema,
          signal,
        );
        return { tag, session: data, events: data.rawEvents };
      }
      return { session: s };
    },
  });
  const [start, setStart] = useState<string>(),
    [end, setEnd] = useState<string>(),
    [reason, setReason] = useState("");
  const [invalid, setInvalid] = useState(false);
  const info = details.data,
    session = info?.session,
    review = info?.request;
  const [chosen, setChosen] = useState(selection.kind === "new" ? selection.date : "");
  const date = selection.kind === "new" ? chosen : (q?.localDate ?? day((s?.startedAt ?? s?.endedAt)!));
  const value = (v?: string | null) => (v ? day(v) + "T" + clock(v) : "");
  const originalStart = review?.requestedStartAt ?? session?.startedAt;
  const originalEnd = review?.requestedEndAt ?? session?.endedAt;
  const startValue = start ?? value(originalStart),
    endValue = end ?? value(originalEnd);
  const changed = startValue !== value(originalStart) || endValue !== value(originalEnd);
  async function save(reject = false) {
    if (!info || busy || !date) return;
    const startAt =
      startValue === value(originalStart)
        ? originalStart
        : instant(startValue.slice(0, 10), startValue.slice(11));
    const endAt =
      endValue === value(originalEnd) ? originalEnd : instant(endValue.slice(0, 10), endValue.slice(11));
    if (
      (manager || !q) &&
      (!reason.trim() ||
        (!reject &&
          (!startAt || !endAt || day(startAt) !== date || Date.parse(startAt) >= Date.parse(endAt))))
    ) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    const link = {
      workSessionId: s?.id,
      exceptionId: selection.kind === "session" ? selection.ex?.id : ex?.id,
    };
    const done = q
      ? await send(
          `${path}/correction-requests/${encodeURIComponent(q.id)}/${manager ? "review" : "cancel"}`,
          manager
            ? {
                decision: reject ? "REJECTED" : changed ? "APPROVED_WITH_CHANGES" : "APPROVED",
                reason,
                ...(!reject && changed ? { startAt, endAt } : {}),
              }
            : {},
          info.tag ?? null,
        )
      : manager
        ? await send(
            `${base(store.id)}/attendance-corrections`,
            { ...link, employeeId: s?.employeeId ?? ex?.employeeId, localDate: date, startAt, endAt, reason },
            info.tag ?? null,
          )
        : await send(`${mine}/correction-requests`, {
            ...link,
            storeId: store.id,
            localDate: date,
            requestedStartAt: startAt,
            requestedEndAt: endAt,
            reason,
          });
    if (done) close();
  }
  return (
    <section className="panel">
      <h2>{t(manager ? "attEdit" : "attRequest")}</h2>
      <p>
        {store.name} · {date} · Europe/Paris
      </p>
      <Button variant="secondary" disabled={busy} onClick={close}>
        ← {t("attBack")}
      </Button>
      {details.isError ? (
        <Failure error={details.error} retry={() => void details.refetch()} />
      ) : !info ? (
        <p>{t("waiting")}</p>
      ) : (
        <>
          {review && (
            <p className="break-words">
              {review.employeeId} · {review.reason} · {stamp(review.requestedStartAt)} →{" "}
              {stamp(review.requestedEndAt)}
            </p>
          )}
          {session && (
            <p>
              {t("attCurrent")} · {interval(session)}
            </p>
          )}
          {info.events?.map((e) => (
            <p key={e.id}>
              {t("attRaw")} {e.eventType} · {stamp(e.occurredAt)}
            </p>
          ))}
          {info.context && (
            <>
              <h3>{t("attPlan")}</h3>
              {info.context.scheduledShifts.map((r) => (
                <p key={r.id}>{hours(r)}</p>
              ))}
              <h3>{t("attPeers")}</h3>
              {info.context.peerSessions.map((r, i) => (
                <p key={i}>
                  {r.employeeName} · {stamp(r.startedAt)} → {stamp(r.endedAt)}
                </p>
              ))}
            </>
          )}
          {(!review || review.status === "PENDING") && (
            <>
              {(manager || !q) && (
                <>
                  {ex && (
                    <Field
                      type="date"
                      label={t("attDay")}
                      value={date}
                      onChange={(e) => setChosen(e.target.value)}
                    />
                  )}
                  <Field
                    type="datetime-local"
                    label={t("attStart")}
                    value={startValue}
                    onChange={(e) => setStart(e.target.value)}
                  />
                  <Field
                    type="datetime-local"
                    label={t("attEnd")}
                    value={endValue}
                    onChange={(e) => setEnd(e.target.value)}
                  />
                  <Field
                    label={t("attReason")}
                    maxLength={2000}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </>
              )}
              {invalid && <p role="alert">{t("attInvalid")}</p>}
              {note && <p role="alert">{t(note)}</p>}
              <Button disabled={busy || !!note} onClick={() => void save()}>
                {t(
                  q
                    ? manager
                      ? changed
                        ? "attChange"
                        : "attApprove"
                      : "attCancel"
                    : manager
                      ? "attApply"
                      : "attSubmit",
                )}
              </Button>
              {manager && q && (
                <Button disabled={busy || !!note} variant="secondary" onClick={() => void save(true)}>
                  {t("attReject")}
                </Button>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
function Resolution({ store, ex }: { store: Store; ex: Exception }) {
  const { t } = useTranslation();
  const [show, setShow] = useState(false),
    [reason, setReason] = useState("");
  const { send, note, busy } = useCommand();
  const path = `${base(store.id)}/attendance-exceptions/${encodeURIComponent(ex.id)}` as const;
  const detail = useQuery({
    queryKey: ["attendance-resolution", store.id, ex.id],
    enabled: show,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) => get(path, ExceptionSchema, signal),
  });
  if (!show)
    return (
      <Button variant="secondary" onClick={() => setShow(true)}>
        {t("attResolve")}
      </Button>
    );
  const disabled = !reason.trim() || busy || !detail.data?.tag || detail.data.data.status !== "OPEN";
  return (
    <>
      <Field
        label={t("attReason")}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        maxLength={2000}
      />
      {detail.isError && <Failure error={detail.error} retry={() => void detail.refetch()} />}
      {note && <p role="status">{t(note)}</p>}
      {!ex.workSessionId && (
        <Button
          disabled={disabled}
          onClick={() => void send(`${path}/resolve`, { reason, resolution: "ABSENT" }, detail.data?.tag)}
        >
          {t("attAbsent")}
        </Button>
      )}
      <Button
        disabled={disabled}
        variant="secondary"
        onClick={() => void send(`${path}/resolve`, { reason, resolution: "NO_ACTION" }, detail.data?.tag)}
      >
        {t("attNoAction")}
      </Button>
      <Button variant="secondary" disabled={busy} onClick={() => setShow(false)}>
        {t("attBack")}
      </Button>
    </>
  );
}
