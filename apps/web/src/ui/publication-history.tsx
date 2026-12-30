import { useInfiniteQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { Store } from "@ordo/contracts/dto";
import { publicationHistory, type HistoryPage } from "../lib/schedule";
import { Button } from "./button";
import { Failure } from "./schedule-controls";

type Props = { store: Store; userId: string; close: () => void };
export function PublicationHistory({ store, userId, close }: Props) {
  const { t, i18n } = useTranslation();
  const history = useInfiniteQuery({
    queryKey: ["publication-history", userId, store.id],
    initialPageParam: {} as HistoryPage,
    queryFn: ({ pageParam, signal }) => publicationHistory(store.id, pageParam, signal),
    getNextPageParam: (last, _, __, pages) =>
      last.next && !pages.some((p) => p.cursor === last.next?.cursor) ? last.next : undefined,
    retry: false,
    gcTime: 0,
  });
  const dates = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeZone: "UTC" });
  const times = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Paris",
  });
  const rows = history.data?.pages.flatMap((page) => page.data) ?? [];
  return (
    <>
      <div>
        <h1>{t("schHistory")}</h1>
        <p className="mt-1">{store.name} · Europe/Paris</p>
      </div>
      <Button variant="secondary" className="self-start" onClick={close}>
        ← {t("schReturn")}
      </Button>
      {history.isError ? (
        <Failure error={history.error} retry={() => void history.refetch()} />
      ) : history.isPending ? (
        <p role="status">{t("waiting")}</p>
      ) : !rows.length ? (
        <p className="panel">{t("schNoHistory")}</p>
      ) : (
        <>
          <ol className="divide-y rounded-lg border bg-card" aria-label={t("schHistory")}>
            {rows.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
                <div>
                  <strong>{dates.formatRange(new Date(row.dateFrom), new Date(row.dateTo))}</strong>
                  <p className="mt-1">
                    <time dateTime={row.publishedAt}>
                      {t("schPublishedOn", { when: times.format(new Date(row.publishedAt)) })}
                    </time>
                  </p>
                </div>
                <span className="rounded-md bg-secondary px-2 py-1 font-bold">
                  {t("schChanges", { total: row.changedShiftIds.length })}
                </span>
              </li>
            ))}
          </ol>
          {history.hasNextPage && (
            <Button variant="secondary" disabled={history.isFetching} onClick={() => void history.fetchNextPage()}>
              {t(history.isFetching ? "waiting" : "more")}
            </Button>
          )}
        </>
      )}
    </>
  );
}
