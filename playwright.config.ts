import { defineConfig, devices } from "@playwright/test";
import { existsSync } from "node:fs";

if (Number(process.versions.node.split(".")[0]) >= 26) {
  throw new Error("Playwright 1.55 trace finalization does not complete reliably on Node 26. Use a supported Node version, such as Node 22, to run browser tests.");
}

const systemChromePath = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const chromiumExecutablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
  ?? (process.platform === "win32" && existsSync(systemChromePath) ? systemChromePath : undefined);
const supabaseUrl = "http://127.0.0.1:3201";
const webServerHost = "http://127.0.0.1:3101";

export default defineConfig({
  testDir: "./tests/e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : 2,
  use: { baseURL: webServerHost, trace: "retain-on-failure" },
  projects: [{
    name: "chromium",
    use: {
      ...devices["Desktop Chrome"],
      ...(chromiumExecutablePath ? { launchOptions: { executablePath: chromiumExecutablePath } } : {}),
    },
  }],
  webServer: [
    {
      command: "node tests/e2e/mock-supabase-server.cjs",
      url: `${supabaseUrl}/auth/v1/user`,
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: "node tests/e2e/mock-backend-server.cjs",
      url: "http://127.0.0.1:3202/health",
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: process.env.PLAYWRIGHT_PRODUCTION === "1"
        ? "npm run start -- --hostname 127.0.0.1 --port 3101"
        : "npm run dev -- --hostname 127.0.0.1 --port 3101",
      url: `${webServerHost}/login`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        NEXT_PUBLIC_SUPABASE_URL: supabaseUrl,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "responsive-test-anon",
        // Existing UI fixtures cover legacy routes; backend-bff.spec exercises the BFF directly.
        NEXT_PUBLIC_WORKSPACE_API_MODE: "legacy",
        BACKEND_API_ORIGIN: "http://127.0.0.1:3202",
        BRINTELLIO_PLAYWRIGHT_TASK_FIXTURES: process.env.PLAYWRIGHT_PRODUCTION === "1" ? "0" : "1",
      },
    },
  ],
});
