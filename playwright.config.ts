import { defineConfig, devices } from "@playwright/test";
import { existsSync } from "node:fs";

const systemChromePath = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const chromiumExecutablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
  ?? (process.platform === "win32" && existsSync(systemChromePath) ? systemChromePath : undefined);
const supabaseUrl = "http://127.0.0.1:3201";
const webServerHost = "http://127.0.0.1:3101";

export default defineConfig({
  testDir: "./tests/e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 2,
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
      command: process.env.PLAYWRIGHT_PRODUCTION === "1"
        ? "npm run start -- --hostname 127.0.0.1 --port 3101"
        : "npm run dev -- --hostname 127.0.0.1 --port 3101",
      url: `${webServerHost}/login`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        NEXT_PUBLIC_SUPABASE_URL: supabaseUrl,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "responsive-test-anon",
        BRINTELLIO_PLAYWRIGHT_TASK_FIXTURES: process.env.PLAYWRIGHT_PRODUCTION === "1" ? "0" : "1",
      },
    },
  ],
});
