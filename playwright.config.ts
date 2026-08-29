import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL || "http://localhost:8080",
    viewport: { width: 1280, height: 1800 },
    trace: "off",
    screenshot: "only-on-failure",
    launchOptions: { executablePath: "/opt/ms-playwright/chromium-1194/chrome-linux/chrome" },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
