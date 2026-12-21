import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { languages } from "@ordo/i18n";
import { buttonVariants } from "./button";

export function Brand() {
  return <span className="text-[23px] leading-[34px] font-bold md:text-[28px]">ordo.</span>;
}

type PickerProps = {
  label: string;
  value: string;
  options: { value: string; label: string; lang?: string }[];
  onChange: (value: string) => void;
};

export function Picker({ label, value, options, onChange }: PickerProps) {
  return (
    <label
      className={buttonVariants({
        variant: "secondary",
        className:
          "relative min-w-0 gap-1 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring",
      })}
    >
      <span aria-hidden="true" className="truncate">
        {options.find((o) => o.value === value)?.label}
      </span>
      <span aria-hidden="true" className="text-[9px]">
        ▾
      </span>
      <select
        aria-label={label}
        className="absolute inset-0 size-full opacity-0"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value} lang={o.lang}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function LanguagePicker() {
  const { t, i18n } = useTranslation();
  return (
    <Picker
      label={t("language")}
      value={i18n.language}
      options={Object.entries(languages).map(([lang, label]) => ({ value: lang, label, lang }))}
      onChange={(value) => void i18n.changeLanguage(value)}
    />
  );
}

export function Header({ children }: { children?: ReactNode }) {
  return (
    <header className="topbar gap-3">
      <Brand />
      {children ?? <LanguagePicker />}
    </header>
  );
}

export function Status({ children, strong = false }: { children: ReactNode; strong?: boolean }) {
  return (
    <span
      className={`inline-flex min-h-[26px] items-center self-start rounded px-2 py-1 text-[11px] leading-[18px] ${strong ? "bg-primary text-primary-foreground font-bold" : "bg-selected font-medium"}`}
    >
      {children}
    </span>
  );
}
