import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

export default function globalSetup() {
  const root = path.resolve(import.meta.dirname, "../..");
  if (!existsSync(path.join(root, "data/build/omop.duckdb"))) {
    execSync("pnpm -s data:generate", { cwd: root, stdio: "inherit" });
  }
  if (!existsSync(path.join(root, "apps/hub/deck-builds/ehds-secondary-use/index.html"))) {
    execSync("pnpm -s decks:build", { cwd: root, stdio: "inherit" });
  }
  execSync("pnpm --filter hub exec tsx scripts/e2e-fixtures.ts", { cwd: root, stdio: "inherit" });
}
