import { useTranslation } from "react-i18next";
import { Button } from "./button";
import { add, label, message, month, period, span } from "../lib/schedule";
import { ApiFailure } from "../lib/api";
import { Navigate } from "react-router";
export function Failure({ error, retry }: { error: unknown; retry: () => void }) {
  const { t } = useTranslation();
  if (error instanceof ApiFailure && error.status === 401) return <Navigate replace to="/session-expired" />;
  return (
    <div className="panel" role="alert">
      <p>{t(message(error))}</p>
      <Button variant="secondary" onClick={retry}>
        {t("tryAgain")}
      </Button>
    </div>
  );
}
type Dates = { date: string; select: (d: string) => void; monthly?: boolean };
export function Arrows({ date, select, monthly }: Dates) {
  const { i18n, t } = useTranslation();
  function move(n: number) {
    select(monthly ? month(date, n) : add(date, n * 7));
  }
  return (
    <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 text-center text-sm">
      <Button
        className="justify-self-start max-w-24 px-2 max-sm:text-xs"
        variant="secondary"
        onClick={() => move(-1)}
      >
        {t(monthly ? "schPreviousMonth" : "schPrev")}
      </Button>
      <strong>
        {monthly
          ? label(i18n.language, date, { month: "long", year: "numeric" })
          : span(i18n.language, period(date))}
      </strong>
      <Button
        className="justify-self-end max-w-24 px-2 max-sm:text-xs"
        variant="secondary"
        onClick={() => move(1)}
      >
        {t(monthly ? "schNextMonth" : "schNext")}
      </Button>
    </div>
  );
}
export function Days({ date, select, monthly, marked = [] }: Dates & { marked?: string[] }) {
  const { i18n } = useTranslation();
  const { dateFrom, dateTo } = period(date, monthly);
  return (
    <div className="grid grid-cols-7 gap-1">
      {Array.from({ length: 1 + (Date.parse(dateTo) - Date.parse(dateFrom)) / 86400000 }, (_, i) => {
        const d = add(dateFrom, i);
        return (
          <Button
            key={d}
            aria-label={label(i18n.language, d)}
            variant={date === d ? "default" : "secondary"}
            aria-pressed={date === d}
            onClick={() => select(d)}
            className="relative flex-wrap gap-x-1 px-0 py-1 text-xs lg:text-sm"
            style={monthly && i === 0 ? { gridColumnStart: new Date(d).getUTCDay() || 7 } : undefined}
          >
            <span className="max-lg:w-full">{label(i18n.language, d, { weekday: "short" })}</span>
            {d.slice(-2)}
            {marked.includes(d) && (
              <span className="absolute right-0.5 top-0.5 size-1 rounded-full bg-current" />
            )}
          </Button>
        );
      })}
    </div>
  );
}
