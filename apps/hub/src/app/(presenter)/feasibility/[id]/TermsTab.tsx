import { fzGlossary } from "@/lib/feasibility";

/** Every term the feasibility pages explain in place, grouped, in plain words. */
export function TermsTab() {
  const g = fzGlossary();
  const groups = [...new Set(g.map((x) => x.group))];
  return (
    <section className="card" data-testid="fz-terms">
      <h2>Terms explained</h2>
      <p className="small muted">The same explanations appear when you point at a word with a dotted underline on any step. The team can edit them in content/feasibility/terms.yaml.</p>
      <div className="fz-terms">
        {groups.map((grp) => (
          <div key={grp}>
            <h3>{grp}</h3>
            <dl>
              {g
                .filter((x) => x.group === grp)
                .map((x) => (
                  <div key={x.term} id={`term-${x.term.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}>
                    <dt>{x.term}</dt>
                    <dd>{x.tip}</dd>
                  </div>
                ))}
            </dl>
          </div>
        ))}
      </div>
    </section>
  );
}
