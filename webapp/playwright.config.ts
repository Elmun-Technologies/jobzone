import { defineConfig } from "@playwright/test";

// Exercise a fresh production server. Never attach a test to an existing app.
const baseURL = "http://127.0.0.1:3219";
export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  use: {
    baseURL,
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    },
  },
  webServer: {
    command: "pnpm start -H 127.0.0.1 -p 3219",
    url: baseURL + "/uz",
    reuseExistingServer: false,
    env: { NEXT_PUBLIC_SUPABASE_URL: "", NEXT_PUBLIC_SUPABASE_ANON_KEY: "" },
  },
});
