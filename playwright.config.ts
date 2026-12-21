import { defineConfig } from "@playwright/test";

const PORT = 3100;

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "off",
  },
  webServer: {
    command: `pnpm tokens:build && pnpm --filter hub exec next dev --port ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    // Site Intelligence reads a crafted fixture instead of ClinicalTrials.gov, so the tests run offline.
    env: {
      CTGOV_FIXTURE: `${process.cwd()}/tests/e2e/fixtures/ctgov-studies.json`,
      SITE_ALIASES_FILE: `${process.cwd()}/tests/e2e/fixtures/site-aliases.yaml`,
      SITE_CLAIMS_FILE: `${process.cwd()}/tests/e2e/fixtures/site-claims.yaml`,
      PROTOCOL_AI_FIXTURE: `${process.cwd()}/tests/e2e/fixtures/protocol-ai.json`,
      PROTOCOL_EXTRACT_FIXTURE: `${process.cwd()}/tests/e2e/fixtures/protocol-extract.json`,
    },
  },
});
