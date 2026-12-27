import { EmployeeSchedule } from "./employee-schedule";
import { AdminSchedule } from "./admin-schedule";
import { Employees, Logout } from "./employees";
import { useState } from "react";
import { Link, Navigate, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { Me, Store } from "@ordo/contracts/dto";
import type { Message } from "@ordo/i18n";
import { ApiFailure, listStores } from "../lib/api";
import { Button, buttonVariants } from "./button";
import { Brand, Header, LanguagePicker, Picker, Status } from "./header";

type Mode = "employee" | "admin";
type Item = {
  id: string;
  label: Message;
  title?: Message;
  permission?: Me["permissions"][number];
  desktop?: boolean;
};
const employee: Item[] = [
  { id: "home", label: "home", title: "today" },
  { id: "schedule", label: "schedule" },
  { id: "history", label: "history" },
  { id: "profile", label: "profile" },
];
const admin: Item[] = [
  { id: "overview", label: "overview", title: "dashboard", permission: "store.read" },
  { id: "schedule", label: "schedule", title: "weekly", permission: "schedule.read" },
  { id: "employees", label: "employees", permission: "employee.read" },
  { id: "closing", label: "closing", permission: "closing.read", desktop: true },
  { id: "inbox", label: "inbox" },
  { id: "settings", label: "settings", permission: "store.read", desktop: true },
];
const secondary = buttonVariants({ variant: "secondary" });

function Modes({ me }: { me: Me }) {
  const { t } = useTranslation();
  return (
    <div className="shell">
      <Header />
      <main className="stack mx-auto max-w-[460px] px-5 py-[18px]">
        <title>{t("switchMode") + " · ordo."}</title>
        <h1>{t("switchMode")}</h1>
        <p>{me.displayName}</p>
        <section className="panel">
          <h2>{t("personal")}</h2>
          <p>{t("personalHint")}</p>
          <Link to="/account/employee" className={secondary}>
            {t("employeeMode")}
          </Link>
        </section>
        <section className="panel">
          <h2>{t("manage")}</h2>
          <p>{t("manageHint")}</p>
          <Link to="/account/admin" className={buttonVariants()}>
            {t("adminMode")}
          </Link>
        </section>
      </main>
    </div>
  );
}

export function Workspace({ me }: { me: Me }) {
  const { mode, section } = useParams();
  const canAdmin = !!me.adminId || me.isSuperAdmin;
  const dual = !!me.employeeId && canAdmin;
  if (!mode && dual) return <Modes me={me} />;
  if (!mode && (canAdmin || me.employeeId))
    return <Navigate replace to={canAdmin ? "/account/admin" : "/account/employee"} />;
  if (!((mode === "employee" && me.employeeId) || (mode === "admin" && canAdmin)))
    return <Navigate replace to="/forbidden" />;
  const scoped = me.adminStoreScope.allStores || me.adminStoreScope.storeIds.length > 0;
  const items =
    mode === "employee"
      ? employee
      : admin.filter(
          (item) =>
            !item.permission ||
            (scoped &&
              (me.permissions.includes(item.permission) ||
                (item.id === "employees" &&
                  me.permissions.includes("employee.create") &&
                  me.permissions.includes("store.read")))),
        );
  const active = section ? items.find((item) => item.id === section) : items[0];
  if (!active) return <Navigate replace to="/forbidden" />;
  return <Shell key={mode} {...{ mode, me, items, active, dual }} />;
}

function Shell({
  mode,
  me,
  items,
  active,
  dual,
}: {
  mode: Mode;
  me: Me;
  items: Item[];
  active: Item;
  dual: boolean;
}) {
  const { t, i18n } = useTranslation();
  const manager = mode === "admin";
  const [selected, setSelected] = useState("");
  const canList = manager
    ? me.permissions.includes("store.read") &&
      (me.adminStoreScope.allStores || me.adminStoreScope.storeIds.length > 0)
    : me.employeeStoreIds.length > 0;
  const stores = useQuery({
    queryKey: ["stores", me.userId, mode],
    queryFn: ({ signal }) => listStores(signal),
    enabled: canList,
  });
  if (stores.error instanceof ApiFailure && stores.error.status === 401)
    return <Navigate replace to="/session-expired" />;
  const visible = (!canList || stores.isError ? [] : (stores.data ?? [])).filter((s) =>
    manager
      ? me.adminStoreScope.allStores || me.adminStoreScope.storeIds.includes(s.id)
      : me.employeeStoreIds.includes(s.id),
  );
  const options = visible.map((s) => ({ value: s.id, label: s.name }));
  const editingSchedule = manager && active.id === "schedule";
  if (options.length > 1 && !editingSchedule)
    options.unshift({ value: "", label: t(manager ? "allStores" : "myStores") });
  const current =
    visible.find((s) => s.id === selected) ??
    (visible.length === 1 || editingSchedule ? visible[0] : undefined);
  const title = t(active.title ?? active.label);
  const date = new Intl.DateTimeFormat(i18n.language, {
    timeZone: "Europe/Paris",
    month: "long",
    day: "numeric",
    weekday: "long",
  }).format(new Date(me.serverTime));
  const picker = options.length > 0 && (
    <Picker label={t("storePicker")} value={current?.id ?? ""} options={options} onChange={setSelected} />
  );
  const switcher = dual && (
    <Link className={secondary} to="/account">
      {t("switchMode")}
    </Link>
  );
  const link = (item: Item, wide = false) => (
    <Link
      className="menu-link"
      key={item.id}
      to={`/account/${mode}/${item.id}`}
      aria-current={active === item ? "page" : undefined}
    >
      {t(wide ? (item.title ?? item.label) : item.label)}
    </Link>
  );
  const heading = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 flex-1">
        <h1>{title}</h1>
        <p className="mt-2">
          {manager && current && <span className="desktop-store">{current.name} · </span>}
          {date}
          {!manager && " · " + me.displayName}
        </p>
      </div>
      {manager && (
        <div className="desktop-actions">
          {picker}
          {switcher}
        </div>
      )}
    </div>
  );
  const extras = items.filter((i) => i.desktop);
  return (
    <div className={manager ? "workspace manager" : "workspace"}>
      <title>{title + " · ordo."}</title>
      {manager && (
        <aside>
          <Brand />
          <p>{t("adminSpace")}</p>
          <nav aria-label={t("adminSpace")}>{items.map((item) => link(item, true))}</nav>
          <Logout />
        </aside>
      )}
      <div className="mobile-head">
        <Header>{picker || <LanguagePicker />}</Header>
      </div>
      <main>
        {active.id !== "employees" && active.id !== "schedule" && heading}
        {canList &&
          (stores.isError ? (
            <div role="alert" className="panel">
              <p>{t("storeError")}</p>
              <Button variant="secondary" onClick={() => void stores.refetch()}>
                {t("tryAgain")}
              </Button>
            </div>
          ) : stores.isPending || !visible.length ? (
            <p role="status">{t(stores.isPending ? "waiting" : "noStores")}</p>
          ) : null)}
        {active.id === "schedule" ? (
          manager ? (
            <AdminSchedule
              key={current?.id}
              me={me}
              store={current}
              actions={
                <div className="desktop-actions">
                  {picker}
                  {switcher}
                </div>
              }
            />
          ) : (
            <EmployeeSchedule me={me} visible={visible} current={current} select={setSelected} />
          )
        ) : active.id === "employees" ? (
          <Employees {...{ me, visible, current, heading }} />
        ) : (
          <SectionContent {...{ active, me, switcher, visible, current }} />
        )}
        {manager && (
          <div className="mobile-actions">
            {extras.map((item) => link(item))}
            <Logout />
            {switcher}
          </div>
        )}
      </main>
      <nav className="tabs" aria-label={t("menu")}>
        {items.filter((item) => !item.desktop).map((item) => link(item))}
      </nav>
    </div>
  );
}

function SectionContent({
  active,
  me,
  switcher,
  visible,
  current,
}: {
  active: Item;
  me: Me;
  switcher: React.ReactNode;
  visible: Store[];
  current?: Store;
}) {
  const { t } = useTranslation();

  return active.id === "home" ? (
    <>
      <section className="panel">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-medium text-muted-foreground">{t("clock")}</h2>
          <Status>{t("unverified")}</Status>
        </div>
        <p>{t("clockUnavailable")}</p>
        <div className="grid grid-cols-2 gap-2">
          <Button disabled>{t("clockIn")}</Button>
          <Button disabled variant="secondary">
            {t("clockOut")}
          </Button>
        </div>
      </section>
      <section className="flex flex-col gap-2">
        <h2>{t("todaySchedule")}</h2>
        <div className="panel">
          <p>{t("notReady")}</p>
        </div>
      </section>
    </>
  ) : active.id === "overview" ? (
    <>
      {!!visible.length && (
        <section className="panel">
          <h2>{t("storeStatus")}</h2>
          <ul className="divide-y">
            {(current ? [current] : visible).map((store) => (
              <li className="flex items-center justify-between gap-2 py-3 last:pb-0" key={store.id}>
                <span className="text-sm font-bold">{store.name}</span>
                <Status>{t("unverified")}</Status>
              </li>
            ))}
          </ul>
        </section>
      )}
      {me.permissions.includes("attendance.read") && (
        <section className="panel">
          <h2>{t("review")}</h2>
          <p>{t("notReady")}</p>
        </section>
      )}
    </>
  ) : active.id === "profile" ? (
    <section className="panel">
      <h2>{me.displayName}</h2>
      <LanguagePicker />
      {switcher}
      <Logout />
    </section>
  ) : (
    <section className="panel" role="status">
      <p>{t("notReady")}</p>
    </section>
  );
}
