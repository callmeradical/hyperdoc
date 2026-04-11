/**
 * Playwright config for testing against the real Tauri desktop app.
 *
 * Uses WebDriver (via tauri-driver) to connect to the running Tauri app.
 *
 * Usage:
 *   1. Build: cargo tauri build --config apps/desktop/src-tauri/tauri.conf.json --bundles app
 *   2. Start driver: tauri-driver &
 *   3. Run: TAURI_E2E=1 npx playwright test --config playwright.tauri.config.ts
 */
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/tauri-*.e2e.ts',
  timeout: 30_000,
  fullyParallel: false,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4444',
    headless: false,
  },
});
