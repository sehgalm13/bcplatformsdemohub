import type { Issue } from "@demo-hub/content";

export function Issues({ issues, okText = "All checks pass." }: { issues: Issue[]; okText?: string }) {
  if (issues.length === 0) return <p className="ok">{okText}</p>;
  return (
    <ul className="issues">
      {issues.map((i, n) => (
        <li key={n} className={i.level === "error" ? "issue-error" : "issue-warning"}>
          {i.level === "error" ? "Error" : "Warning"} [{i.rule}] {i.message}
        </li>
      ))}
    </ul>
  );
}
