import { Availability } from "./availability";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Navigate } from "react-router";
import type { Message } from "@ordo/i18n";
import { successSchema } from "@ordo/contracts";
import {
  AckSchema,
  EmployeeCreateSchema,
  type Employee,
  type LinkIssued,
  type Me,
  type Store,
} from "@ordo/contracts/dto";
import { ApiFailure, employees, issueLink, registerEmployee, request, read } from "../lib/api";
import { Button } from "./button";
import { Field } from "./input";
import { Status } from "./header";

export function Logout() {
  const { t } = useTranslation();
  const [state, setState] = useState<"idle" | "waiting" | "failed">("idle");
  async function logout() {
    setState("waiting");
    try {
      await read(await request("/api/auth/sign-out", {}), successSchema(AckSchema));
      location.replace("/login");
    } catch {
      setState("failed");
    }
  }
  return (
    <div className="mt-auto self-start">
      <Button variant="secondary" disabled={state === "waiting"} onClick={logout}>
        {t("signOut")}
      </Button>
      {state === "failed" && <p role="alert">{t("failed")}</p>}
    </div>
  );
}

type Props = { me: Me; visible: Store[]; current?: Store; heading: ReactNode };
const columns = "grid items-start grid-cols-1 gap-4 lg:grid-cols-2";
function feedback(error: unknown): Message {
  if (error instanceof ApiFailure) {
    if (error.status === 401) return "session";
    if (error.status === 403 || error.status === 404) return "denied";
    if (error.code === "POLICY_UNRESOLVED") return "noExpiry";
    if (error.status === 429) return "limited";
  }
  return "failed";
}

export function Employees({ me, visible, current, heading }: Props) {
  const { t, i18n } = useTranslation();
  const client = useQueryClient();
  const [target, setTarget] = useState<Employee>();
  const [creating, setCreating] = useState(false);
  const [employee, setEmployee] = useState<Employee>();
  const [link, setLink] = useState<LinkIssued>();
  const [copy, setCopy] = useState<"copied" | "manualCopy">();
  const [error, setError] = useState<Message>();
  const [pending, setPending] = useState(false);
  const retry = useRef<{ json: string; key: string } | null>(null);
  const canInvite = me.permissions.includes("employee.invite");
  const canCreate = me.permissions.includes("employee.create") && visible.length > 0;
  const query = useInfiniteQuery({
    queryKey: ["employees", me.userId, current?.id],
    initialPageParam: null as string | null,
    queryFn: ({ signal, pageParam }) => employees(current?.id, pageParam, signal),
    getNextPageParam: (last) => last.meta.nextCursor,
    enabled: !creating && !employee && me.permissions.includes("employee.read"),
  });
  const rows = query.data?.pages.flatMap((page) => page.data) ?? [];
  if (error === "session" || (query.error instanceof ApiFailure && query.error.status === 401))
    return <Navigate replace to="/session-expired" />;

  if (target && me.permissions.includes("availability.read"))
    return (
      <>
        <h1>{t("avTitle")}</h1>
        <Button className="self-start" variant="secondary" onClick={() => setTarget(undefined)}>
          ← {t("directory")}
        </Button>
        <Availability me={me} id={target.id} name={target.displayName} />
      </>
    );
  function reset() {
    setCreating(false);
    setEmployee(undefined);
    setError(undefined);
    setCopy(undefined);
    setLink(undefined);
    retry.current = null;
  }
  async function issue(target: Employee) {
    setPending(true);
    setError(undefined);
    setCopy(undefined);
    setLink(undefined);
    try {
      setLink(await issueLink(target.userId));
    } catch (e) {
      setError(feedback(e));
    } finally {
      setPending(false);
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const hours = form.get("hours"),
      minutes = form.get("minutes"),
      start = form.get("start");
    const weekly = hours || minutes;
    if (!!weekly !== !!start) return setError("contractError");
    const storeIds = form.getAll("stores");
    if (!storeIds.length) return setError("selectStores");
    const input = EmployeeCreateSchema.safeParse({
      displayName: String(form.get("displayName")).trim(),
      color: form.get("color"),
      storeIds,
      contract: weekly
        ? { weeklyMinutes: Number(hours) * 60 + Number(minutes), effectiveFrom: start }
        : undefined,
    });
    if (!input.success) return setError("required");
    const json = JSON.stringify(input.data);
    if (retry.current?.json !== json) retry.current = { json, key: crypto.randomUUID() };
    setPending(true);
    setError(undefined);
    try {
      const saved = await registerEmployee(input.data, retry.current.key);
      setEmployee(saved);
      setCreating(false);
      void client.invalidateQueries({ queryKey: ["employees", me.userId] });
      if (canInvite) await issue(saved);
    } catch (e) {
      setError(feedback(e));
    } finally {
      setPending(false);
    }
  }
  async function copyLink() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.url);
      setCopy("copied");
    } catch {
      setCopy("manualCopy");
    }
  }
  const alert = error && <p role="alert">{t(error)}</p>;
  if (employee || creating) {
    const hint = t(employee ? "shareHint" : "registerHint");
    return (
      <>
        <div className="flex flex-col gap-2 lg:py-[19px]">
          <h1>{t(employee ? "invitations" : "newEmployee")}</h1>
          <p>{hint}</p>
        </div>
        {employee ? (
          <div className={columns}>
            <section className="panel">
              <Field label={t("employees")} value={employee.displayName} readOnly />
              <Field label={t("inviteStatus")} value={t("pendingActivation")} readOnly />
              {link && (
                <>
                  <Field label={t("inviteLink")} value={t("issued")} readOnly />
                  <p>
                    {t("expires")} ·{" "}
                    {new Intl.DateTimeFormat(i18n.language, {
                      timeZone: "Europe/Paris",
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(link.expiresAt))}{" "}
                    (Paris)
                  </p>
                </>
              )}
            </section>
            <section className="panel items-start">
              <h2>{t("checklist")}</h2>
              <p>{hint}</p>
              {alert}
              {link && <Button onClick={copyLink}>{t("copyLink")}</Button>}
              {copy && <p role="status">{t(copy)}</p>}
              {copy === "manualCopy" && link && (
                <input
                  className="w-full"
                  aria-label={t("inviteLink")}
                  readOnly
                  value={link.url}
                  onFocus={(e) => e.currentTarget.select()}
                />
              )}
              {canInvite && (
                <Button
                  variant={link ? "secondary" : "default"}
                  disabled={pending}
                  onClick={() => void issue(employee)}
                >
                  {t(pending ? "waiting" : link ? "reissue" : "issueLink")}
                </Button>
              )}
              <Button variant="secondary" disabled={pending} onClick={reset}>
                {t("directory")}
              </Button>
            </section>
          </div>
        ) : (
          <form className={columns} onSubmit={submit}>
            <fieldset className="panel min-w-0" disabled={pending}>
              <Field label={t("employeeName")} name="displayName" maxLength={150} autoComplete="off" />
              <fieldset className="field min-w-0">
                <legend className="sr-only">{t("memberships")}</legend>
                <span aria-hidden className="text-xs text-muted-foreground">
                  {t("memberships")}
                </span>
                <div className="flex flex-wrap gap-x-4 gap-y-2">
                  {visible.map((s) => (
                    <label key={s.id} className="flex items-center gap-2 text-sm">
                      <input
                        className="shrink-0 accent-primary"
                        type="checkbox"
                        name="stores"
                        value={s.id}
                        defaultChecked={current?.id === s.id}
                      />
                      {s.name}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="grid grid-cols-[2fr_1fr] gap-3">
                <Field
                  type="number"
                  label={t("weeklyHours")}
                  required={false}
                  min="0"
                  name="hours"
                  placeholder="0"
                />
                <Field
                  type="number"
                  label={t("minutes")}
                  required={false}
                  min="0"
                  max="59"
                  name="minutes"
                  placeholder="0"
                />
              </div>
              <Field type="date" label={t("effectiveFrom")} required={false} name="start" />
              <Field
                label={t("employeeColor")}
                type="color"
                name="color"
                defaultValue="#242424"
                className="max-w-12"
              />
            </fieldset>
            <section className="panel items-start">
              <h2>{t("checklist")}</h2>
              <p>{hint}</p>
              {alert}
              <Button disabled={pending} type="submit">
                {t(pending ? "waiting" : canInvite ? "registerAndInvite" : "newEmployee")}
              </Button>
              <Button variant="secondary" disabled={pending} type="button" onClick={reset}>
                {t("cancel")}
              </Button>
            </section>
          </form>
        )}
      </>
    );
  }
  return (
    <>
      {heading}
      {canCreate && (
        <Button className="self-start" onClick={() => setCreating(true)}>
          {t("newEmployee")}
        </Button>
      )}
      {me.permissions.includes("employee.read") && (
        <section className="panel">
          <h2>{t("directory")}</h2>
          {query.isError ? (
            <Button variant="secondary" onClick={() => void query.refetch()}>
              {t("tryAgain")}
            </Button>
          ) : query.isPending ? (
            <p role="status">{t("waiting")}</p>
          ) : !rows.length ? (
            <p>{t("emptyDirectory")}</p>
          ) : (
            <ul className="divide-y">
              {rows.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <strong className="text-sm">{row.displayName}</strong>
                  {me.permissions.includes("availability.read") && (
                    <Button variant="secondary" onClick={() => setTarget(row)}>
                      {t("avTitle")}
                    </Button>
                  )}
                  {row.accountStatus === "INVITED" && canInvite ? (
                    <Button variant="secondary" onClick={() => setEmployee(row)}>
                      {t("invitations")}
                    </Button>
                  ) : (
                    <Status>
                      {t(
                        row.accountStatus === "INVITED"
                          ? "pendingActivation"
                          : row.accountStatus === "ACTIVE"
                            ? "activeStatus"
                            : "suspended",
                      )}
                    </Status>
                  )}
                </li>
              ))}
            </ul>
          )}
          {query.hasNextPage && (
            <Button
              disabled={query.isFetchingNextPage}
              variant="secondary"
              onClick={() => void query.fetchNextPage()}
            >
              {t("more")}
            </Button>
          )}
        </section>
      )}
    </>
  );
}
