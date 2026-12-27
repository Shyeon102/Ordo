import { useState, useRef, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { Employee, Store, ScheduleTemplate, ShiftTemplate } from "@ordo/contracts/dto";
import type { Message } from "@ordo/i18n";
import { add, adminRows, label, message, period, span } from "../lib/schedule";
import {
  times,
  patterns,
  save,
  preview,
  apply,
  fetchTemplate,
  interval,
  time,
  minute,
  snapshot,
  type Input,
} from "../lib/templates";
import { Field } from "./input";
import { Button } from "./button";
import { Arrows, Failure } from "./schedule-controls";

type Props = {
  store: Store;
  fixed: boolean;
  date: string;
  people: Employee[];
  manage: boolean;
  write: boolean;
  close: (date?: string) => void;
};
type Mode = { kind: "list" } | { kind: "edit"; id?: string; copy?: boolean } | { kind: "apply"; id: string };
const weekday = (lang: string, d: number) => label(lang, add("2026-01-05", d - 1), { weekday: "short" });
const stable = { retry: false, gcTime: 0, refetchOnWindowFocus: false, refetchOnReconnect: false } as const;
export function Templates(props: Props) {
  const { store, fixed, manage, write, close, people } = props;
  const { t, i18n } = useTranslation();
  const [mode, setMode] = useState<Mode>({ kind: "list" });
  const [saved, setSaved] = useState(false);
  const list = useQuery({
    ...stable,
    queryKey: ["templates", store.id, fixed],
    enabled: mode.kind === "list",
    queryFn: async ({ signal }) =>
      fixed ? (await patterns(store.id, signal)).rows : (await times(store.id, signal)).rows,
  });
  const start = (mode: Mode) => {
    setSaved(false);
    setMode(mode);
  };
  const back = (done = false) => {
    setSaved(done);
    setMode({ kind: "list" });
    void list.refetch();
  };
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1>{t(fixed ? "tplFixed" : "tplTime")}</h1>
          <p className="mt-2">{store.name} · Europe/Paris</p>
        </div>
        <Button variant="secondary" onClick={() => close()}>
          ← {t("weekly")}
        </Button>
      </div>
      {mode.kind === "apply" ? (
        <Apply {...props} id={mode.id} back={back} />
      ) : mode.kind === "edit" ? (
        <LoadForm {...props} mode={mode} back={back} />
      ) : (
        <>
          {manage && (
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => start({ kind: "edit" })}>{t("tplNew")}</Button>
              {fixed && (
                <Button variant="secondary" onClick={() => start({ kind: "edit", copy: true })}>
                  {t("tplCopy")}
                </Button>
              )}
            </div>
          )}
          {saved && <p role="status">{t("avSaved")}</p>}
          {list.isError ? (
            <Failure error={list.error} retry={() => void list.refetch()} />
          ) : list.isPending || list.isFetching ? (
            <p>{t("waiting")}</p>
          ) : (
            <section className="panel">
              {!list.data.length && <p>{t("tplNo")}</p>}
              <ul className="divide-y">
                {list.data.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    {"items" in item ? (
                      <div className="min-w-0 flex-1">
                        <h2>{item.name}</h2>
                        <p className="mt-1">
                          {item.items
                            .map(
                              (i) =>
                                weekday(i18n.language, i.dayOfWeek) +
                                " " +
                                (people.find((p) => p.id === i.employeeId)?.displayName ?? "—") +
                                " " +
                                interval(i),
                            )
                            .join(" · ")}
                        </p>
                      </div>
                    ) : (
                      <div className="grid grow grid-cols-2 items-center gap-2 text-sm sm:grid-cols-4">
                        <strong>{item.name ?? interval(item)}</strong>
                        <span>{interval(item)}</span>
                        <span className="flex items-center gap-1">
                          {item.color && (
                            <span
                              className="size-3 rounded-full border"
                              style={{ backgroundColor: item.color }}
                            />
                          )}
                          {item.color ?? "—"}
                        </span>
                        <span>{t(item.status === "ACTIVE" ? "tplActive" : "tplOff")}</span>
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                      {manage && (
                        <Button variant="secondary" onClick={() => start({ kind: "edit", id: item.id })}>
                          {t("tplEdit")}
                        </Button>
                      )}
                      {write && fixed && (
                        <Button onClick={() => start({ kind: "apply", id: item.id })}>
                          {t("tplReview")}
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              <p>{t(fixed ? "tplHint" : "tplInactive")}</p>
            </section>
          )}
        </>
      )}
    </>
  );
}
type Back = { back: (saved?: boolean) => void };
function LoadForm(props: Props & Back & { mode: Extract<Mode, { kind: "edit" }> }) {
  const { mode, store, fixed, date, back } = props;
  const { t } = useTranslation();
  const q = useQuery({
    ...stable,
    queryKey: ["template-edit", store.id, fixed, mode, date],
    queryFn: async ({ signal }) => {
      if (mode.id) return { existing: await fetchTemplate(store.id, fixed, mode.id, signal) };
      if (mode.copy) return { items: snapshot((await adminRows(store.id, period(date), signal)).rows) };
      return {};
    },
  });
  if (q.isError) return <Failure error={q.error} retry={() => void q.refetch()} />;
  if (q.isPending) return <p>{t("waiting")}</p>;
  if (q.data.items === null)
    return (
      <>
        <p role="alert">{t("tplUnsupported")}</p>
        <Button onClick={() => back()}>{t("cancel")}</Button>
      </>
    );
  return <Form {...props} existing={q.data.existing} initial={q.data.items} />;
}
type Item = ScheduleTemplate["items"][number];
function Form({
  store,
  people,
  fixed,
  back,
  existing,
  initial,
}: Props & Back & { existing?: Awaited<ReturnType<typeof fetchTemplate>>; initial?: Item[] }) {
  const { t, i18n } = useTranslation();
  const value = existing?.item;
  const shift = value && "startMinute" in value ? value : undefined;
  const [items, setItems] = useState(() =>
    (initial ?? (value && "items" in value ? value.items : [undefined])).map((item, i) => ({ item, key: i })),
  );
  const next = useRef(items.length);
  const [color, setColor] = useState(shift?.color ?? null);
  const [error, setError] = useState<Message>();
  const [busy, lock] = useState(false);
  const retry = useRef<{ json: string; key: string } | null>(null);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || error === "avChanged") return;
    const form = new FormData(e.currentTarget);
    const name = String(form.get("name")).trim();
    const readTimes = (i: number) => ({
      startMinute: minute(String(form.get("start" + i))),
      endMinute: minute(String(form.get("end" + i))),
    });
    const input: Input = fixed
      ? {
          name,
          items: items.map((_, i) => ({
            employeeId: String(form.get("employee" + i)),
            dayOfWeek: Number(form.get("day" + i)),
            ...readTimes(i),
          })),
        }
      : { name: name || null, color, status: form.has("active") ? "ACTIVE" : "INACTIVE", ...readTimes(0) };
    if (fixed && !name) {
      setError("required");
      return;
    }
    if (("items" in input ? input.items : [input]).some((i) => i.startMinute === i.endMinute)) {
      setError("tplInvalid");
      return;
    }
    const json = JSON.stringify(input);
    if (retry.current?.json !== json) retry.current = { json, key: crypto.randomUUID() };
    lock(true);
    try {
      await save(store.id, input, retry.current.key, existing);
      back(true);
    } catch (e) {
      setError(message(e));
    } finally {
      lock(false);
    }
  }
  return (
    <form onSubmit={submit}>
      <fieldset disabled={busy} className="panel min-w-0">
        <Field
          label={t("tplName")}
          name="name"
          maxLength={150}
          required={fixed}
          defaultValue={value?.name ?? ""}
        />
        {fixed ? (
          <>
            <div className="divide-y">
              {items.map(({ item, key }, i) => (
                <div
                  key={key}
                  className="grid grid-cols-2 items-center gap-2 py-3 lg:grid-cols-[1fr_2fr_1fr_1fr_auto]"
                >
                  <label className="field text-xs">
                    {t("tplDay")}
                    <select name={"day" + i} defaultValue={item?.dayOfWeek ?? 1}>
                      {Array.from({ length: 7 }, (_, k) => (
                        <option key={k} value={k + 1}>
                          {weekday(i18n.language, k + 1)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field min-w-0 text-xs">
                    {t("schEmployee")}
                    <select
                      className="w-full"
                      name={"employee" + i}
                      required
                      defaultValue={item?.employeeId ?? ""}
                    >
                      <option value="">{t("schEmployee")}</option>
                      {people.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.displayName}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Times i={i} value={item} />
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setItems(items.filter((row) => row.key !== key))}
                  >
                    {t("avRemove")}
                  </Button>
                </div>
              ))}
            </div>
            <Button
              type="button"
              variant="secondary"
              disabled={items.length >= 500}
              onClick={() => setItems([...items, { item: undefined, key: next.current++ }])}
            >
              + {t("tplAdd")}
            </Button>
          </>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Times i={0} value={shift} />
            </div>
            <div className="flex flex-wrap items-center gap-4 text-sm">
              <label>
                <input type="checkbox" name="active" defaultChecked={shift?.status !== "INACTIVE"} />{" "}
                {t("tplActive")}
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={!!color}
                  onChange={(e) => setColor(e.target.checked ? "#525252" : null)}
                />{" "}
                {t("tplColor")}
              </label>
              {color && (
                <input
                  type="color"
                  aria-label={t("tplColor")}
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                />
              )}
            </div>
          </>
        )}
        {error && <p role="alert">{t(error)}</p>}
        <div className="flex gap-2">
          <Button type="button" variant="secondary" onClick={() => back()}>
            {t("cancel")}
          </Button>
          <Button disabled={error === "avChanged" || (fixed && !items.length)}>{t("avSave")}</Button>
        </div>
      </fieldset>
    </form>
  );
}
function Times({ i, value }: { i: number; value?: Pick<ShiftTemplate, "startMinute" | "endMinute"> }) {
  const { t } = useTranslation();
  return (
    <>
      <Field
        label={t("avStart")}
        type="time"
        name={"start" + i}
        defaultValue={value ? time(value.startMinute) : ""}
      />
      <Field
        label={t("avEnd")}
        type="time"
        name={"end" + i}
        defaultValue={value ? time(value.endMinute) : ""}
      />
    </>
  );
}
function Apply({ store, date, id, people, close, back }: Props & Back & { id: string }) {
  const { t, i18n } = useTranslation();
  const [target, set] = useState(date);
  const [busy, lock] = useState(false);
  const [error, setError] = useState<Message>();
  const key = useRef(crypto.randomUUID());
  const q = useQuery({
    ...stable,
    queryKey: ["template-apply", store.id, id, target],
    queryFn: ({ signal }) => preview(store.id, id, target, signal),
  });
  async function run() {
    if (!q.data || busy) return;
    lock(true);
    try {
      await apply(store.id, q.data, key.current);
      close(add(q.data.range.dateFrom, Math.min(...q.data.pattern.items.map((item) => item.dayOfWeek)) - 1));
    } catch (e) {
      setError(message(e) === "failed" ? "schRetry" : message(e));
    } finally {
      lock(false);
    }
  }
  return (
    <fieldset disabled={busy} className="stack min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2>{t("tplTarget")}</h2>
        <Arrows
          date={target}
          select={(d) => {
            key.current = crypto.randomUUID();
            setError(undefined);
            set(d);
          }}
        />
      </div>
      {q.isError ? (
        <Failure error={q.error} retry={() => void q.refetch()} />
      ) : !q.data || q.isFetching ? (
        <p>{t("waiting")}</p>
      ) : (
        <div className="panel">
          <h2>
            {q.data.pattern.name} · {span(i18n.language, q.data.range)}
          </h2>
          <ul className="divide-y">
            {q.data.pattern.items.map((item, i) => (
              <li className="flex flex-wrap justify-between gap-2 py-3 text-sm" key={i}>
                <strong>{label(i18n.language, add(q.data.range.dateFrom, item.dayOfWeek - 1))}</strong>
                <span>{people.find((p) => p.id === item.employeeId)?.displayName ?? t("tplMissing")}</span>
                <span>{interval(item)}</span>
              </li>
            ))}
          </ul>
          <p>{t("tplHint")}</p>
          {error && <p role="alert">{t(error)}</p>}
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => back()}>
              {t("cancel")}
            </Button>
            {error && error !== "schRetry" ? (
              <Button
                onClick={() => {
                  key.current = crypto.randomUUID();
                  setError(undefined);
                  void q.refetch();
                }}
              >
                {t("avReload")}
              </Button>
            ) : (
              <Button disabled={!q.data.pattern.items.length} onClick={() => void run()}>
                {t("tplApply")}
              </Button>
            )}
          </div>
        </div>
      )}
    </fieldset>
  );
}
