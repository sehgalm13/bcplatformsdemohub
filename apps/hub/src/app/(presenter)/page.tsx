import Link from "next/link";
import { getContent, storylineIssues } from "@/lib/content";
import { requirePresenter } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function Home() {
  await requirePresenter();
  const c = getContent();
  return (
    <>
      <h1>Storylines</h1>
      <div className="card">
        <table>
          <thead>
            <tr>
              <th>Storyline</th>
              <th>Kind</th>
              <th>Prospect</th>
              <th>Checks</th>
            </tr>
          </thead>
          <tbody>
            {c.storylines.map((s) => {
              const issues = storylineIssues(s, c);
              const errors = issues.filter((i) => i.level === "error").length;
              return (
                <tr key={s.id}>
                  <td>
                    <Link href={`/storylines/${s.id}`}>{s.title}</Link>
                  </td>
                  <td>
                    <span className="tag">{s.kind}</span>
                  </td>
                  <td>{s.audience.prospect}</td>
                  <td className={errors ? "issue-error" : "ok"}>
                    {errors ? `${errors} error(s)` : "Pass"}
                    {issues.length - errors > 0 && (
                      <span className="issue-warning"> · {issues.length - errors} warning(s)</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="muted small">
        Storylines live in <code>content/storylines/</code>. Create one with <code>/new-storyline</code>.
      </p>
    </>
  );
}
