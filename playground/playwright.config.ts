import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "test",
  workers: 3,
  forbidOnly: !!process.env.CI,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: { baseURL: "http://127.0.0.1:4173/renmen/", locale: "en-US" },
  projects: [
    { name: "chromium", use: devices["Desktop Chrome"] },
    { name: "webkit", use: devices["Desktop Safari"] },
    { name: "firefox", use: devices["Desktop Firefox"] },
  ],
  webServer: { command: "npm start", url: "http://127.0.0.1:4173/renmen/", reuseExistingServer: !process.env.CI },
});
