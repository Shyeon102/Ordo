import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { languages, resources } from "@ordo/i18n";
import { App } from "./app";
import "./theme.css";

let lng = "ko";
try {
  const saved = localStorage.getItem("ordo.language");
  if (saved && Object.hasOwn(languages, saved)) lng = saved;
} catch {
  /* Storage is optional in private browsing. */
}

i18n.on("languageChanged", (language) => {
  document.documentElement.lang = language;
  try {
    localStorage.setItem("ordo.language", language);
  } catch {
    /* Session only. */
  }
});
void i18n.use(initReactI18next).init({
  resources,
  lng,
  fallbackLng: "ko",
  initAsync: false,
  interpolation: { escapeValue: false },
});

const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
