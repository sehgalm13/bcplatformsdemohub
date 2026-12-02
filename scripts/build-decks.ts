/**
 * Usage: pnpm decks:build
 * Builds every storyline deck (decks/<id>.md) into apps/hub/deck-builds/<id>/ so the
 * hub can serve it to signed-in presenters at /decks/<id>/. Output is gitignored.
 */
import { execFileSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import { findRepoRoot, loadStorylines } from "@demo-hub/content";

const root = findRepoRoot();
const outRoot = path.join(root, "apps/hub/deck-builds");
rmSync(outRoot, { recursive: true, force: true });

for (const s of loadStorylines(root)) {
  const entry = path.join(root, "decks", `${s.id}.md`);
  if (!existsSync(entry)) {
    console.warn(`decks: skipping ${s.id} (run pnpm deck:assemble ${s.id})`);
    continue;
  }
  execFileSync(
    "pnpm",
    ["exec", "slidev", "build", entry, "--base", `/decks/${s.id}/`, "--out", path.join(outRoot, s.id)],
    { cwd: root, stdio: ["ignore", "ignore", "inherit"] },
  );
  console.log(`decks: built ${s.id} -> apps/hub/deck-builds/${s.id}`);
}
