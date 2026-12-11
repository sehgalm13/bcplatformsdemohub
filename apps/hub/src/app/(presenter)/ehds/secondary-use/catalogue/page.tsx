import Link from "next/link";
import { RegRef, RegRefs } from "@/components/ehds/RegRef";
import { Gloss } from "@/components/primary-use/Gloss";
import { QualityLabel } from "@/components/secondary-use/Label";
import { SuNav } from "@/components/secondary-use/SuNav";
import { excerptMap, getEhds } from "@/lib/ehds";
import { catalogueFor, getSecondaryUse, suGlossary } from "@/lib/secondary-use";
import { buildLabel, datasetDescription, fmtCount } from "@/lib/secondary-use-model";
import { requirePresenter } from "@/lib/session";
import { SimulatorError } from "@/lib/simulator";

export const dynamic = "force-dynamic";

/**
 * The dataset catalogue and label builder (Secondary use, roadmap): the example hospital's
 * datasets as they would appear in the national catalogue, with descriptions (Article 77(1)) and
 * the quality and utility label (Article 78(3)) computed from a synthetic site.
 */
export default async function CataloguePage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requirePresenter();
  const q = await searchParams;
  const view = q.view === "researcher" ? "researcher" : "hospital";
  const c = getSecondaryUse();
  const refs = excerptMap(getEhds());
  const g = suGlossary(c, refs);
  let cat;
  try {
    cat = await catalogueFor();
  } catch (e) {
    if (e instanceof SimulatorError) return <p className="issue-error">The synthetic extract is missing. Run: pnpm data:generate</p>;
    throw e;
  }
  const datasets = c.catalogue.datasets.map((ds) => {
    const f = cat.facts[ds.id];
    const label = buildLabel(c, ds, f, cat.maturity);
    const description = datasetDescription(c, ds, f, cat.categoryNames);
    const gaps = label.flatMap((e) => e.items).filter((i) => i.status === "flag").length;
    return { ds, f, label, description, gaps };
  });
  const term = (q.q ?? "").trim().toLowerCase();
  const filtered = datasets.filter(
    (d) =>
      (!q.cat || d.ds.categories.includes(q.cat)) &&
      (!term || [d.ds.name, ...d.ds.sources, ...d.f.byIndication.map((i) => i.name), ...d.description.fields.map((x) => x.value)].join(" ").toLowerCase().includes(term)),
  );
  const open = datasets.find((d) => d.ds.id === q.dataset);
  const href = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const all = { view, q: q.q, cat: q.cat, dataset: q.dataset, ...extra };
    for (const [k, v] of Object.entries(all)) if (v) p.set(k, v);
    return `/ehds/secondary-use/catalogue?${p.toString()}`;
  };
  const presentCats = [...new Set(datasets.flatMap((d) => d.ds.categories))].sort();

  return (
    <div className="eh pu su" data-testid="su-catalogue" data-view={view}>
      <SuNav />
      <div className="su-head">
        <h1>Dataset catalogue</h1>
        <nav className="su-switch" aria-label="View">
          <Link href={href({ view: "hospital" })} aria-current={view === "hospital" ? "page" : undefined} data-testid="view-hospital">
            Hospital
          </Link>
          <Link href={href({ view: "researcher" })} aria-current={view === "researcher" ? "page" : undefined} data-testid="view-researcher">
            Researcher
          </Link>
        </nav>
      </div>
      <div className="small muted su-framing" data-testid="su-catalogue-framing">
        Illustrative, on synthetic data: {c.catalogue.hospital}, with data from synthetic site {cat.site.name.replace("Synthetic site ", "")} ({cat.site.countryName}). Not the national catalogue&apos;s
        format. <RegRefs ids={["ehds-a77-1", "ehds-a79-1"]} map={refs} />
      </div>

      {view === "hospital" ? (
        <section className="pu-section" data-testid="su-hospital-entry">
          <h2 className="eh-h2">Your entries in the national catalogue</h2>
          <p className="muted">
            <Gloss text="Each dataset the hospital describes for the national catalogue, with the quality and utility label the hospital applies to it. Datasets not yet described cannot be found by researchers." g={g} />
          </p>
          <div className="su-cards">
            {datasets.map((d) => (
              <Link key={d.ds.id} href={href({ dataset: d.ds.id })} className={`su-card${open?.ds.id === d.ds.id ? " su-card-open" : ""}`} data-testid={`entry-${d.ds.id}`}>
                <strong>{d.ds.name}</strong>
                <span className="small">
                  {fmtCount(d.f.patients)} patients · {d.ds.mapped ? "OMOP" : "local format"}
                </span>
                <span className="su-entry-checks small">
                  <span className="su-ok">✓ Description</span>
                  <span className={d.gaps ? "su-gap" : "su-ok"}>
                    {d.gaps ? `! Label: ${d.gaps} ${d.gaps === 1 ? "gap" : "gaps"}` : "✓ Label"}
                  </span>
                </span>
              </Link>
            ))}
            {c.catalogue.not_described.map((n) => (
              <div key={n.name} className="su-card su-card-missing" data-testid="entry-missing">
                <strong>{n.name}</strong>
                <span className="small">
                  Article 51(1), point ({n.category}): {cat.categoryNames[n.category]}
                </span>
                <span className="su-gap small">! Not yet described: not in the catalogue</span>
              </div>
            ))}
          </div>
          <div className="small muted su-duty-notes">
            Annual check of each description: <RegRef e={refs["ehds-a60-3"]} /> · Documentation behind the label: <RegRef e={refs["ehds-a60-4"]} />
          </div>
        </section>
      ) : (
        <section className="pu-section" data-testid="su-researcher-search">
          <h2 className="eh-h2">Search the catalogue</h2>
          <form className="su-search" action="/ehds/secondary-use/catalogue">
            <input type="hidden" name="view" value="researcher" />
            {q.cat && <input type="hidden" name="cat" value={q.cat} />}
            <input name="q" defaultValue={q.q ?? ""} placeholder="For example: lung cancer, diabetes, registry" aria-label="Search datasets" data-testid="su-search" />
            <button type="submit">Search</button>
          </form>
          <div className="su-chips" aria-label="Article 51(1) category">
            <Link href={href({ cat: undefined, dataset: undefined })} aria-current={!q.cat ? "page" : undefined}>
              All categories
            </Link>
            {presentCats.map((p) => (
              <Link key={p} href={href({ cat: p, dataset: undefined })} aria-current={q.cat === p ? "page" : undefined} data-testid={`cat-${p}`}>
                ({p}) {cat.categoryNames[p]}
              </Link>
            ))}
          </div>
          <p className="small muted" data-testid="su-results">
            {filtered.length} {filtered.length === 1 ? "dataset" : "datasets"} from {c.catalogue.hospital}
          </p>
          <div className="su-cards">
            {filtered.map((d) => (
              <Link key={d.ds.id} href={href({ dataset: d.ds.id })} className={`su-card${open?.ds.id === d.ds.id ? " su-card-open" : ""}`} data-testid={`result-${d.ds.id}`}>
                <strong>{d.ds.name}</strong>
                <span className="small">{c.catalogue.hospital}</span>
                <span className="small">
                  {fmtCount(d.f.patients)} patients · {d.f.period.from.slice(0, 4)} to {d.f.period.to.slice(0, 4)}
                </span>
                <span className="small muted">Quality and utility label available</span>
              </Link>
            ))}
            {!filtered.length && <p className="muted">No dataset matches. Datasets the hospital has not described cannot be found.</p>}
          </div>
        </section>
      )}

      {open ? (
        <section className="pu-section su-detail" data-testid="su-dataset" data-dataset={open.ds.id}>
          <h2 className="eh-h2">{open.ds.name}</h2>
          <div className="eh-two">
            <div>
              <h3 className="eh-h3">Description</h3>
              <dl className="su-desc" data-testid="su-description">
                {open.description.fields.map((x) => (
                  <div key={x.id}>
                    <dt>{x.label}</dt>
                    <dd>{x.value}</dd>
                  </div>
                ))}
              </dl>
              <div className="small muted">
                What a description includes: <RegRef e={refs["ehds-a77-1"]} />
              </div>
            </div>
            <div>
              <h3 className="eh-h3">Patients by indication</h3>
              <table className="ev-table">
                <tbody>
                  {open.f.byIndication.map((i) => (
                    <tr key={i.id}>
                      <td>{i.name}</td>
                      <td className="num">{fmtCount(i.n)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {open.f.byIndication.reduce((a, i) => a + i.n, 0) > open.f.patients && (
                <p className="small muted">A patient with more than one of these diagnoses is counted under each, so the rows add up to more than {fmtCount(open.f.patients)}.</p>
              )}
              <details className="su-machine">
                <summary>Machine-readable view (illustrative)</summary>
                <pre data-testid="su-machine">{JSON.stringify(open.description.machine, null, 2)}</pre>
              </details>
            </div>
          </div>
          <h3 className="eh-h3">Data quality and utility label</h3>
          <QualityLabel elements={open.label} />
          <div className="small muted">
            Elements: <RegRef e={refs["ehds-a78-3"]} /> · When a label is applied: <RegRef e={refs["ehds-a78-1"]} /> <RegRef e={refs["ehds-a78-2"]} /> · The label&apos;s visual design is set by implementing acts; this
            layout is illustrative: <RegRef e={refs["ehds-a78-6"]} />
          </div>
          <p className="small">
            <Link href="/ehds/secondary-use/request">Next: a researcher asks for this data →</Link>
          </p>
        </section>
      ) : (
        <p className="muted small">Open a dataset to see its description and its quality and utility label.</p>
      )}
    </div>
  );
}
