import { existsSync } from "node:fs";
import path from "node:path";
import Link from "next/link";
import { getContent, render } from "@/lib/content";
import { requirePresenter } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function SlidesPage() {
  await requirePresenter();
  const c = getContent();

  return (
    <>
      <h1>Slides</h1>
      <p className="muted">
        Each storyline&apos;s deck. Open <strong>Presenter view</strong> on your laptop (slides, speaker notes, timer)
        and <strong>Slides</strong> on the projector. Move with the arrow keys, the space bar, or the ‹ › buttons at
        the bottom right of each slide.
      </p>
      <div className="card">
        <table>
          <thead>
            <tr>
              <th>Storyline</th>
              <th>Prospect</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {c.storylines.map((s) => {
              const built = existsSync(
                path.join(/*turbopackIgnore: true*/ c.root, "apps/hub/deck-builds", s.id, "index.html"),
              );
              return (
                <tr key={s.id} data-testid="deck-row">
                  <td>
                    <Link href={`/storylines/${s.id}`}>{render(s.title, c)}</Link>
                  </td>
                  <td>{s.audience.prospect}</td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {built ? (
                      <>
                        <a href={`/decks/${s.id}/1`} target="_blank" rel="noopener">
                          Slides
                        </a>
                        {" · "}
                        <a href={`/decks/${s.id}/presenter/1`} target="_blank" rel="noopener">
                          Presenter view
                        </a>
                      </>
                    ) : (
                      <span className="muted small">Not built yet (deploys build it)</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="muted small">
        Decks are internal: never send these links to prospects. Use an account page for follow-up.
      </p>
    </>
  );
}
