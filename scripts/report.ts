import type { Issue } from "@demo-hub/content";

/** Print issues grouped by file; return the error count. */
export function report(title: string, issues: Issue[]): number {
  const errors = issues.filter((i) => i.level === "error").length;
  const warnings = issues.length - errors;
  const byFile = new Map<string, Issue[]>();
  for (const i of issues) {
    const key = i.file ?? "(general)";
    byFile.set(key, [...(byFile.get(key) ?? []), i]);
  }
  for (const [file, list] of byFile) {
    console.log(`\n${file}`);
    for (const i of list) {
      const where = i.line ? `:${i.line}` : "";
      console.log(`  ${i.level === "error" ? "ERROR" : "warn "} [${i.rule}]${where} ${i.message}`);
    }
  }
  console.log(`\n${title}: ${errors} error(s), ${warnings} warning(s)`);
  return errors;
}
