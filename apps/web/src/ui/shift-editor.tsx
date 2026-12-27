import { useState, useRef, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { Employee, Store, Shift } from "@ordo/contracts/dto";
import type { Message } from "@ordo/i18n";
import { add, clock, day, getShift, hours, instant, message, saveShift } from "../lib/schedule";
import { Failure } from "./schedule-controls";
import { Field } from "./input";
import { Button } from "./button";

export type Edit = { date: string; shift?: Shift; employee?: string };
type Props = { store: Store; people: Employee[]; edit: Edit; close: (date?: string) => void };
export function ShiftEditor(props: Props) {
  const { store, edit } = props;
  const id = edit.shift?.id;
  const { t } = useTranslation();
  const q = useQuery({
    queryKey: ["shift", store.id, id],
    queryFn: ({ signal }) => getShift(store.id, id!, signal),
    enabled: !!id,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
    gcTime: 0,
  });
  return (
    <>
      <h1>{t(id ? "schEdit" : "schNew")}</h1>
      <Button variant="secondary" className="self-start" onClick={() => props.close()}>
        ← {t("weekly")}
      </Button>
      {id && q.isError ? (
        <Failure error={q.error} retry={() => void q.refetch()} />
      ) : id && (!q.data || q.isFetching) ? (
        <p>{t("waiting")}</p>
      ) : (
        <Editor {...props} existing={q.data} />
      )}
    </>
  );
}
function Editor({
  store,
  people,
  edit,
  close,
  existing,
}: Props & { existing?: Awaited<ReturnType<typeof getShift>> }) {
  const { t } = useTranslation();
  const item = existing?.item,
    r = item?.draft ?? item?.published;
  const [error, setError] = useState<Message>();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const retry = useRef<{ json: string; key: string } | null>(null);
  async function save(form?: FormData) {
    if (busy) return;
    const date = String(form?.get("date") ?? edit.date);
    let input;
    if (form) {
      const start = String(form.get("start")),
        end = String(form.get("end"));
      const endDate = form.has("endDate")
        ? String(form.get("endDate"))
        : form.has("next")
          ? add(date, 1)
          : date;
      const startAt =
        r && day(r.startAt) === date && clock(r.startAt) === start ? r.startAt : instant(date, start);
      const endAt = r && day(r.endAt) === endDate && clock(r.endAt) === end ? r.endAt : instant(endDate, end);
      if (!startAt || !endAt || Date.parse(startAt) >= Date.parse(endAt)) {
        setError("schTime");
        return;
      }
      input = {
        employeeId: String(form.get("employee")),
        startAt,
        endAt,
        shiftTemplateId: r?.shiftTemplateId ?? null,
        note: String(form.get("note")).trim() || null,
      };
    }
    const json = JSON.stringify(input ?? null);
    if (retry.current?.json !== json) retry.current = { json, key: crypto.randomUUID() };
    setBusy(true);
    setError(undefined);
    try {
      await saveShift(store.id, input, retry.current.key, existing);
      close(date);
    } catch (e) {
      setError(message(e) === "failed" ? "schRetry" : message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (!confirm && error !== "avChanged") void save(new FormData(e.currentTarget));
      }}
    >
      <fieldset disabled={busy} className="grid min-w-0 items-start gap-4 lg:grid-cols-2">
        <section className="panel min-w-0">
          <h2>
            {t("schInfo")} · {store.name}
          </h2>
          <label className="field text-xs">
            {t("schEmployee")}
            <select
              name="employee"
              className="w-full text-sm"
              required
              defaultValue={r?.employeeId ?? edit.employee ?? ""}
            >
              <option value="" disabled>
                {t("schEmployee")}
              </option>
              {r && !people.some((p) => p.id === r.employeeId) && (
                <option value={r.employeeId}>{r.employeeName}</option>
              )}
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.displayName}
                </option>
              ))}
            </select>
          </label>
          <Field label={t("schDate")} name="date" type="date" readOnly={!!item} defaultValue={edit.date} />
          <Field
            label={t("schNote")}
            name="note"
            maxLength={2000}
            required={false}
            defaultValue={r?.note ?? ""}
          />
          {item?.published && (
            <p>
              {t("schBefore")} · {item.published.employeeName} ·{" "}
              {item.published.kind === "CANCELLED" ? t("schCancelled") : hours(item.published)}
            </p>
          )}
        </section>
        <section className="panel min-w-0">
          <h2>{t("schTimes")} · Europe/Paris</h2>
          <div className="grid grid-cols-2 gap-2">
            <Field type="time" label={t("avStart")} name="start" defaultValue={r ? clock(r.startAt) : ""} />
            <Field type="time" label={t("avEnd")} name="end" defaultValue={r ? clock(r.endAt) : ""} />
          </div>
          {r && day(r.endAt) > add(edit.date, 1) ? (
            <Field type="date" name="endDate" label={t("avTo")} defaultValue={day(r.endAt)} />
          ) : (
            <label className="text-sm">
              <input type="checkbox" name="next" defaultChecked={!!r && day(r.startAt) !== day(r.endAt)} />{" "}
              {t("schNextDay")}
            </label>
          )}
          <p>{t(confirm ? "schConfirm" : "schDraftOnly")}</p>
          {error && <p role="alert">{t(error)}</p>}
          <div className="flex flex-wrap gap-2">
            {error === "avChanged" ? (
              <Button type="button" onClick={() => close(edit.date)}>
                {t("avReload")}
              </Button>
            ) : confirm ? (
              <>
                <Button type="button" variant="secondary" onClick={() => setConfirm(false)}>
                  {t("cancel")}
                </Button>
                <Button type="button" onClick={() => void save()}>
                  {t("schCancel")}
                </Button>
              </>
            ) : (
              <>
                <Button type="submit">{t("schDraft")}</Button>
                {r?.kind === "ASSIGNED" && (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setConfirm(true);
                      setError(undefined);
                    }}
                  >
                    {t("schCancel")}
                  </Button>
                )}
              </>
            )}
          </div>
        </section>
      </fieldset>
    </form>
  );
}
