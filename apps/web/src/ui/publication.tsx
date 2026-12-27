import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { PublicationRange, Store, ShiftRevision } from "@ordo/contracts/dto";
import type { Message } from "@ordo/i18n";
import { adminRows, check, hours, message, publish } from "../lib/schedule";
import { Button } from "./button";
import { Field } from "./input";
import { Failure } from "./schedule-controls";

type Props = { store: Store; range: PublicationRange; close: (done: boolean) => void };
export function Publication({ store, range, close }: Props) {
  const { t } = useTranslation();
  const [selection, set] = useState(range);
  const [busy, setBusy] = useState(false);
  const valid = Date.parse(selection.dateTo) - Date.parse(selection.dateFrom);
  return (
    <>
      <h1>{t("schReview")}</h1>
      <Button variant="secondary" className="self-start" disabled={busy} onClick={() => close(false)}>
        ← {t("weekly")}
      </Button>
      <fieldset disabled={busy} className="panel min-w-0">
        <h2>{store.name}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label={t("avFrom")}
            type="date"
            value={selection.dateFrom}
            onChange={(e) => set({ ...selection, dateFrom: e.target.value })}
          />
          <Field
            label={t("avTo")}
            type="date"
            value={selection.dateTo}
            onChange={(e) => set({ ...selection, dateTo: e.target.value })}
          />
        </div>
      </fieldset>
      {valid >= 0 && valid <= 30 * 86400000 ? (
        <Review
          key={JSON.stringify(selection)}
          store={store}
          range={selection}
          close={close}
          busy={busy}
          lock={setBusy}
        />
      ) : (
        <p role="alert">{t("avInvalid")}</p>
      )}
    </>
  );
}
function Review({ store, range, close, busy, lock }: Props & { busy: boolean; lock: (v: boolean) => void }) {
  const { t } = useTranslation();
  const [proof, setProof] = useState<{ token: string; etag: string; key: string }>();
  const [error, setError] = useState<Message>();
  const q = useQuery({
    queryKey: ["review", store.id, range],
    queryFn: ({ signal }) => adminRows(store.id, range, signal),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  if (q.isError) return <Failure error={q.error} retry={() => void q.refetch()} />;
  if (!q.data || q.isFetching) return <p role="status">{t("waiting")}</p>;
  const { rows, etag } = q.data;
  const changes = rows.filter((s) => s.draft);
  const verified = proof?.etag === etag ? proof : null;
  async function submit() {
    if (busy) return;
    lock(true);
    setError(undefined);
    try {
      if (!verified) {
        const token = await check(store.id, range, etag);
        setProof({ token, etag, key: crypto.randomUUID() });
      } else {
        await publish(store.id, range, etag, verified.token, verified.key);
        close(true);
      }
    } catch (e) {
      const msg = message(e);
      if (verified && msg === "failed") setError("schRetry");
      else {
        setProof(undefined);
        setError(msg);
      }
    } finally {
      lock(false);
    }
  }
  const describe = (r: ShiftRevision) =>
    r.employeeName + " · " + (r.kind === "CANCELLED" ? t("schCancelled") : hours(r));
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <section className="panel">
        <h2>
          {t("schPending")} · {changes.length}
        </h2>
        {!changes.length && <p>{t("schNone")}</p>}
        <ul className="divide-y">
          {changes.map((s) => (
            <li className="space-y-2 py-3 text-sm" key={s.id}>
              <strong>{s.localDate}</strong>
              {s.published && (
                <p>
                  {t("schBefore")} · {describe(s.published)}
                </p>
              )}
              <div>
                {t("schAfter")} · {describe(s.draft!)}
              </div>
            </li>
          ))}
        </ul>
      </section>
      <section className="panel">
        {error ? (
          <p role="alert">{t(error)}</p>
        ) : (
          <p role="status">{t(busy ? "waiting" : verified ? "schChecked" : "schDraftOnly")}</p>
        )}
        {error && error !== "schRetry" ? (
          <Button
            disabled={busy}
            onClick={() => {
              setError(undefined);
              void q.refetch();
            }}
          >
            {t("avReload")}
          </Button>
        ) : (
          <Button disabled={busy || !changes.length} onClick={() => void submit()}>
            {t(verified ? "schCommit" : "schVerify")}
          </Button>
        )}
      </section>
    </div>
  );
}
