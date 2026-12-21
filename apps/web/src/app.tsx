import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, Route, Routes, useLocation, useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { languages, type Language, type Message } from "@ordo/i18n";
import { RedeemInviteSchema, ResetConfirmSchema } from "@ordo/contracts/dto";
import { Button, buttonVariants } from "./ui/button";
import { Field } from "./ui/input";
import { ApiFailure, currentUser, health, redeem, request } from "./lib/api";

const notices = {
  help: ["help", "helpHint"],
  invalid: ["invalid", "invalidHint"],
  expired: ["expired", "expiredHint"],
  used: ["used", "usedHint"],
  resetError: ["resetError", "resetHelp"],
  changed: ["changed", "changedHint"],
  activated: ["activated", "usedHint"],
  session: ["session", "sessionHint"],
  denied: ["denied", "deniedHint"],
  missing: ["missing"],
  failed: ["failed"],
  unavailable: ["unavailable"],
} satisfies Record<string, Message[]>;
type NoticeName = keyof typeof notices;
type Mode = "login" | "invite" | "reset";

function Header() {
  const { t, i18n } = useTranslation();
  return (
    <header className="topbar">
      <span className="text-[23px] leading-none font-bold md:text-[28px]">ordo.</span>
      <label className={buttonVariants({ variant: "secondary", className: "relative" })}>
        <span aria-hidden="true">
          {languages[i18n.language as Language]} <span className="text-[9px] align-middle">▾</span>
        </span>
        <select
          aria-label={t("language")}
          className="absolute inset-0 size-full opacity-0"
          value={i18n.language}
          onChange={(event) => void i18n.changeLanguage(event.target.value)}
        >
          {Object.entries(languages).map(([code, label]) => (
            <option key={code} value={code} lang={code}>
              {label}
            </option>
          ))}
        </select>
      </label>
    </header>
  );
}

function Notice({ name }: { name: NoticeName }) {
  const { t } = useTranslation();
  const [title, hint] = notices[name];
  const secondary = name === "help" || name === "resetError";
  return (
    <section className="stack" role="status">
      <title>{t(title) + " · ordo."}</title>
      <h1>{t(title)}</h1>
      {hint && <p>{t(hint)}</p>}
      <Link className={buttonVariants({ variant: secondary ? "secondary" : "default" })} to="/login" replace>
        {t(secondary ? "back" : "goLogin")}
      </Link>
    </section>
  );
}

function Account() {
  const { t } = useTranslation();
  const session = useQuery({ queryKey: ["me"], queryFn: ({ signal }) => currentUser(signal) });
  if (session.isPending) return <p role="status">{t("waiting")}</p>;
  if (session.isError) {
    const status = session.error instanceof ApiFailure ? session.error.status : 0;
    return (
      <Notice
        name={
          status === 401 ? "session" : status === 403 ? "denied" : status === 404 ? "unavailable" : "failed"
        }
      />
    );
  }
  return (
    <>
      <title>{t("account") + " · ordo."}</title>
      <h1>{t("account")}</h1>
      <p>{session.data.displayName}</p>
    </>
  );
}

// Keep the fragment in component memory only. A second link in the same tab
// must replace the first credential and clear the previous form.
function LinkForm({ mode }: { mode: "invite" | "reset" }) {
  const { hash, key, pathname } = useLocation();
  const navigate = useNavigate();
  const [link, setLink] = useState<{ token: string; key: string }>();
  useEffect(() => {
    if (!hash) return;
    const token = new URLSearchParams(hash.slice(1)).get("token") ?? "";
    setLink({ token, key });
    void navigate(pathname, { replace: true });
  }, [hash, key, navigate, pathname]);
  if (hash) return null;
  if (!link || !RedeemInviteSchema.shape.token.safeParse(link.token).success) {
    return <Notice name={mode === "invite" ? "invalid" : "resetError"} />;
  }
  return <AuthForm key={link.key} mode={mode} token={link.token} />;
}

function AuthForm({ mode, token = "" }: { mode: Mode; token?: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const invite = mode === "invite";
  const login = mode === "login";
  const [notice, setNotice] = useState<NoticeName>();
  const [error, setError] = useState<Message>();
  const [pending, setPending] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  if (notice) return <Notice name={notice} />;

  function invalid(key: Message, field: string) {
    setError(key);
    form.current?.querySelector<HTMLInputElement>(`[name="${field}"]`)?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (error === "conflict") {
      setError(undefined);
      form.current?.querySelector("input")?.select();
      return;
    }
    const data = new FormData(event.currentTarget);
    const username = String(data.get("username") ?? "").trim();
    const password = String(data.get("password") ?? "");
    if (mode !== "reset" && !username) return invalid("required", "username");
    if (!password) return invalid("required", "password");
    if (invite && !RedeemInviteSchema.shape.username.safeParse(username).success)
      return invalid("badId", "username");
    if (!login && !RedeemInviteSchema.shape.password.safeParse(password).success)
      return invalid("badPassword", "password");
    if (!login && password !== data.get("confirm")) return invalid("mismatch", "confirm");
    setPending(true);
    setError(undefined);
    try {
      if (login) {
        await request("/api/auth/sign-in/username", { username, password });
        void navigate("/account", { replace: true });
      } else {
        const input = invite
          ? RedeemInviteSchema.parse({ username, password, token })
          : ResetConfirmSchema.parse({ password, token });
        await redeem(mode, input);
        setNotice(invite ? "activated" : "changed");
      }
    } catch (reason) {
      if (!(reason instanceof ApiFailure)) setError("offline");
      else if (reason.status === 404) setError("unavailable");
      else if (reason.status === 429) setError("limited");
      else if (reason.status === 403) setNotice("denied");
      else if (login && reason.status === 401) setError("wrong");
      else if (invite && reason.code === "USERNAME_CONFLICT") setError("conflict");
      else if (!login && reason.code === "TOKEN_INVALID") setNotice(invite ? "invalid" : "resetError");
      else setError("failed");
    } finally {
      setPending(false);
    }
  }

  const conflict = error === "conflict";
  const title = conflict ? "checkId" : invite ? "invite" : mode;
  const action = conflict
    ? "retry"
    : invite
      ? "activate"
      : login
        ? error === "wrong"
          ? "again"
          : "login"
        : "change";
  return (
    <form className="stack" onSubmit={submit} ref={form} noValidate aria-busy={pending}>
      <title>{t(title) + " · ordo."}</title>
      <h1>{t(title)}</h1>
      {login && !error && <p>{t("loginHint")}</p>}
      {invite && !conflict && <p>{t("setupHint")}</p>}
      <fieldset className="panel" disabled={pending}>
        {mode !== "reset" && (
          <Field
            name="username"
            label={t(invite ? "ownId" : "username")}
            placeholder={t("usernameHint")}
            autoCapitalize="none"
            autoComplete="username"
            spellCheck={false}
            readOnly={conflict}
          />
        )}
        {!conflict && (
          <Field
            name="password"
            label={t(mode === "reset" ? "newPassword" : "password")}
            type="password"
            placeholder={t(mode === "reset" ? "newHint" : "passwordHint")}
            autoComplete={login ? "current-password" : "new-password"}
          />
        )}
        {!login && !conflict && (
          <Field
            name="confirm"
            label={t(mode === "reset" ? "newConfirm" : "confirm")}
            type="password"
            placeholder={t("repeat")}
            autoComplete="new-password"
          />
        )}
      </fieldset>
      {error && (
        <div role="alert" className="panel">
          {(conflict || error === "wrong") && (
            <span className="self-start rounded bg-primary px-2 py-1 text-[11px] leading-[18px] font-bold text-primary-foreground">
              {t(conflict ? "conflict" : "error")}
            </span>
          )}
          <p>{t(conflict ? "choose" : error)}</p>
        </div>
      )}
      <Button type="submit" disabled={pending}>
        {t(pending ? "waiting" : action)}
      </Button>
      {login && (
        <Link className={buttonVariants({ variant: "secondary" })} to="/forgot-password">
          {t("forgot")}
        </Link>
      )}
      {invite && !conflict && <p>{t("inviteHint")}</p>}
    </form>
  );
}

export function App() {
  useQuery({ queryKey: ["health"], queryFn: health, staleTime: 60_000 });
  return (
    <div className="shell">
      <Header />
      <main className="stack mx-auto w-full max-w-[460px] px-5 py-[18px] md:pt-[clamp(48px,12vh,140px)]">
        <Routes>
          <Route path="/" element={<AuthForm mode="login" />} />
          <Route path="/login" element={<AuthForm mode="login" />} />
          <Route path="/forgot-password" element={<Notice name="help" />} />
          <Route path="/invite" element={<LinkForm key="invite" mode="invite" />} />
          <Route path="/reset-password" element={<LinkForm key="reset" mode="reset" />} />
          <Route path="/account" element={<Account />} />
          <Route path="/session-expired" element={<Notice name="session" />} />
          <Route path="/forbidden" element={<Notice name="denied" />} />
          <Route path="/invite/expired" element={<Notice name="expired" />} />
          <Route path="/invite/used" element={<Notice name="used" />} />
          <Route path="*" element={<Notice name="missing" />} />
        </Routes>
      </main>
    </div>
  );
}
