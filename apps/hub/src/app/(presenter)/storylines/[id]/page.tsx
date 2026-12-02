import Link from "next/link";
import { notFound } from "next/navigation";
import { Issues } from "@/components/Issues";
import { getContent, render, simulatorPreset, storylineIssues } from "@/lib/content";
import { requirePresenter } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function StorylinePage({ params }: { params: Promise<{ id: string }> }) {
  await requirePresenter();
  const { id } = await params;
  const c = getContent();
  const s = c.storylines.find((x) => x.id === id);
  if (!s) notFound();

  const personas = new Map(c.personas.map((p) => [p.id, p]));
  const indication = c.synthetic.indications.find((i) => i.id === s.audience.indication);
  let clock = 0;

  return (
    <>
      <p className="muted small">
        <Link href="/">Storylines</Link> / {s.id}
      </p>
      <h1>{render(s.title, c)}</h1>

      <div className="card">
        <h2>Prospect</h2>
        <p>
          <strong>{s.audience.prospect}</strong> · {s.duration_minutes} min meeting
        </p>
        <p>{render(s.audience.situation, c)}</p>
        <h3>Priorities, in their order</h3>
        <ol>
          {s.audience.priorities.map((p) => (
            <li key={p}>{render(p, c)}</li>
          ))}
        </ol>
        <h3>Buying group</h3>
        <ul>
          {s.audience.buying_group.map((id) => (
            <li key={id}>
              <strong>{personas.get(id)?.title ?? id}</strong>
              {personas.get(id) && <span className="muted">: {personas.get(id)!.proof_moment}</span>}
            </li>
          ))}
        </ul>
      </div>

      <div className="card">
        <h2>Agenda and talk track</h2>
        <table>
          <thead>
            <tr>
              <th>At</th>
              <th>Min</th>
              <th>Item</th>
              <th>Talk track</th>
            </tr>
          </thead>
          <tbody>
            {s.agenda.map((item) => {
              const at = clock;
              if (item.kind !== "appendix") clock += item.minutes;
              return (
                <tr key={item.id}>
                  <td>{item.kind === "appendix" ? "-" : `${at}'`}</td>
                  <td>{item.minutes}</td>
                  <td>
                    <strong>{render(item.title, c)}</strong>
                    <br />
                    <span className="tag">{item.kind}</span>{" "}
                    {item.persona && <span className="tag">{item.persona}</span>}
                    {item.module && <div className="muted small">{item.module}</div>}
                  </td>
                  <td>{item.talk_track ? render(item.talk_track, c) : ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>Run it</h2>
        <ul>
          <li>
            Slides:{" "}
            <a href={`/decks/${s.id}/1`} target="_blank" rel="noopener">
              open deck
            </a>{" "}
            ·{" "}
            <a href={`/decks/${s.id}/presenter/1`} target="_blank" rel="noopener">
              presenter view
            </a>{" "}
            <span className="muted small">
              (locally: <code>pnpm deck decks/{s.id}.md</code>)
            </span>
          </li>
          {indication && (
            <li>
              Payoff: <Link href={`/simulator?${simulatorPreset(s, c)}`}>open the simulator preset</Link>
              {indication.biomarkers[0] && (
                <>
                  {" "}
                  ·{" "}
                  <Link href={`/simulator?${simulatorPreset(s, c, indication.biomarkers[0].id)}`}>
                    with {indication.biomarkers[0].name}
                  </Link>
                </>
              )}
            </li>
          )}
          <li>
            Follow-up: <Link href="/accounts">create the account page</Link>
          </li>
        </ul>
      </div>

      <div className="card">
        <h2>Next step</h2>
        <p>{render(s.next_step.description, c)}</p>
        <p>
          <strong>Owners:</strong> {s.next_step.owners.join("; ")} · <strong>Date:</strong> {s.next_step.date}
        </p>
      </div>

      <div className="card">
        <h2>Prep checklist</h2>
        <ul>
          {s.prep_checklist.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </div>

      <div className="card">
        <h2>Checks (demo principles and claims)</h2>
        <Issues issues={storylineIssues(s, c)} />
      </div>
    </>
  );
}
