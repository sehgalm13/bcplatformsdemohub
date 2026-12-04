import { PatternExplorer } from "@/components/patterns/PatternExplorer";
import { patternsProps } from "@/lib/patterns";
import { requirePresenter } from "@/lib/session";

export const dynamic = "force-dynamic";

/** How data moves, or does not move, in each data access pattern: an animated walkthrough for meetings. */
export default async function PatternsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requirePresenter();
  const q = new URLSearchParams(await searchParams);
  const props = await patternsProps(q);

  return (
    <>
      <h1>Data access patterns</h1>
      <p className="muted">
        Research can reach data held by hospitals, registries and other data holders in several ways. Step
        through one request and watch what crosses each data holder&apos;s boundary: a question, code, a model, results, or the
        patient-level records themselves. Use it when a client asks where their data goes.
      </p>
      <section className="card">
        <PatternExplorer {...props} initial={q.get("pattern") ?? undefined} />
      </section>

      <section className="card" aria-labelledby="compare-h">
        <h2 id="compare-h">The patterns side by side</h2>
        <div className="table-scroll">
          <table className="pattern-compare" data-testid="pattern-compare">
            <thead>
              <tr>
                <th scope="col">Pattern</th>
                <th scope="col">What leaves the data holder</th>
                <th scope="col">Who can see patient-level data</th>
                <th scope="col">What the data holder approves</th>
                <th scope="col">Typical use</th>
                <th scope="col">BC Platforms</th>
              </tr>
            </thead>
            <tbody>
              {props.patterns.map((p, i) => (
                <tr key={p.id}>
                  <th scope="row">
                    {i + 1}. {p.title}
                    <span className="muted small"> {p.tagline}</span>
                  </th>
                  <td>{p.compare.leaves_holder}</td>
                  <td>{p.compare.sees_records}</td>
                  <td>{p.compare.holder_approves}</td>
                  <td>{p.typicalUse}</td>
                  <td>
                    {p.products.map((x) => (
                      <div key={x.name}>
                        <strong>{x.product}</strong> · {x.name}
                        {x.roadmap && <span className="roadmap-tag">Roadmap</span>}
                      </div>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small">{props.footer}</p>
      </section>
    </>
  );
}
