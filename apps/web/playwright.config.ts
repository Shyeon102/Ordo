import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:5189";
export default defineConfig({
  testDir: "./test",
  workers: 2,
  use: {
    baseURL,
    channel: process.env.ORDO_CHROME_CHANNEL,
    viewport: { width: 390, height: 810 },
  },
  webServer: {
    command: "pnpm build && pnpm preview --host 127.0.0.1 --port 5189 --strictPort",
    url: baseURL + "/api/v1/health",
  },
});
