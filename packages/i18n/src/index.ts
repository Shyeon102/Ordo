import ko from "./ko";
import fr from "./fr";
import en from "./en";

export const languages = { ko: "한국어", fr: "Français", en: "English" };
export type Language = keyof typeof languages;
export type Message = keyof typeof ko;
export const resources = {
  ko: { translation: ko },
  fr: { translation: fr },
  en: { translation: en },
} satisfies Record<Language, { translation: typeof ko }>;
