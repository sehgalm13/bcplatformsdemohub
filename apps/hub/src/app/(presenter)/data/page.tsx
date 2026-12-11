import Link from "next/link";
import { PageBand } from "@/components/brand/PageBand";
import { SyntheticLabel } from "@/components/charts/common";
import { syntheticCatalog } from "@/lib/catalog";
import { getContent } from "@/lib/content";
import { requirePresenter } from "@/lib/session";
import { SimulatorError } from "@/lib/simulator";

export const dynamic = "force-dynamic";

const pct = (v: number) => `${Math.round(v * 100)}%`;

/** What the synthetic data already covers, so presenters know which storylines are quick to build. */
export default async function DataCatalogPage() {
  await requirePresenter();
  const c = getContent();
  const cfg = c.synthetic;
  let catalog;
  try {
    catalog = await syntheticCatalog(cfg);
  } catch (e) {
    if (e instanceof SimulatorError) return <p className="issue-error">{e.message}</p>;
    throw e;
  }
  const areas = [...new Set(catalog.map((i) => i.area))].sort((a, b) =>
    a === "Oncology" ? -1 : b === "Oncology" ? 1 : a.localeCompare(b),
  );
  const ordered = areas.flatMap((a) => catalog.filter((i) => i.area === a));
  const storylinesFor = (id: string) => c.storylines.filter((s) => s.audience.indication === id);
  const allCountries = cfg.countries.map((x) => x.code).join(",");

  return (
    <>
      <PageBand eyebrow="Demos" icon="data" title="Synthetic data catalog" actions={<SyntheticLabel />}>
        <p>
          What the demo data already covers. Every indication below works today in the feasibility simulator, in live
          slide charts and in the storyline request form, so a new storyline on any of them needs no new data. Sites and
          countries are synthetic, not the partner network. These counts are generator output: never quote them on
          slides, talk tracks or account pages. Counts under 10 show as &quot;&lt;10&quot;.
        </p>
        <p className="small">
          {catalog.length} indications · {cfg.countries.length} countries · {cfg.data_types.length} data types ·{" "}
          <Link href="#countries">countries and data types</Link>
        </p>
      </PageBand>

      <section className="card" aria-labelledby="matrix-h">
        <div className="chart-head">
          <h2 id="matrix-h">Patients by indication and country</h2>
          <SyntheticLabel />
        </div>
        <p className="chart-sub">Synthetic patients with each diagnosis, all ages and stages.</p>
        <div className="table-scroll">
          <table className="catalog-matrix" data-testid="catalog-matrix">
            <thead>
              <tr>
                <th scope="col">Indication</th>
                {cfg.countries.map((x) => (
                  <th key={x.code} scope="col" title={x.name}>
                    {x.code}
                  </th>
                ))}
                <th scope="col">Total</th>
              </tr>
            </thead>
            <tbody>
              {ordered.map((i) => (
                <tr key={i.id}>
                  <th scope="row">
                    <a href={`#${i.id}`}>{i.name}</a>
                  </th>
                  {cfg.countries.map((x) => (
                    <td key={x.code}>{i.byCountry[x.code].display}</td>
                  ))}
                  <td className="strong">{i.total.display}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {areas.map((area) => (
        <section key={area} aria-labelledby={`area-${area}`}>
          <h2 id={`area-${area}`}>{area}</h2>
          <div className="catalog-grid">
            {catalog
              .filter((i) => i.area === area)
              .map((i) => {
                const used = storylinesFor(i.id);
                return (
                  <article key={i.id} id={i.id} className="card catalog-card" data-testid="catalog-card">
                    <h3>{i.name}</h3>
                    <p className="small">
                      <strong>{i.total.display}</strong> synthetic patients · {i.who} · {cfg.countries.length} countries
                    </p>
                    <p className="small">
                      {used.length ? (
                        <>
                          <span className="ok">Storyline ready: </span>
                          {used.map((s, k) => (
                            <span key={s.id}>
                              {k > 0 && ", "}
                              <Link href={`/storylines/${s.id}`}>{s.title}</Link>
                            </span>
                          ))}
                        </>
                      ) : (
                        <span className="muted">No storyline yet. The data is ready for one.</span>
                      )}
                    </p>
                    <dl className="catalog-facts">
                      {i.stages.length > 0 && (
                        <>
                          <dt>Stages</dt>
                          <dd>{i.stages.join(", ")}</dd>
                        </>
                      )}
                      {i.subtypes && (
                        <>
                          <dt>{i.subtypes.name}</dt>
                          <dd>{i.subtypes.values.join(", ")}</dd>
                        </>
                      )}
                      <dt>Biomarkers</dt>
                      <dd>{i.biomarkers.join(", ")}</dd>
                      <dt>First-line treatments</dt>
                      <dd>{i.treatments.join(", ")}</dd>
                      <dt>Survival</dt>
                      <dd>{i.survival ? "Follow-up and deaths, for Kaplan-Meier curves" : "Not modelled"}</dd>
                      <dt>Data coverage</dt>
                      <dd className="catalog-chips">
                        {cfg.data_types
                          .filter((d) => d.id !== "diagnoses")
                          .map((d) => (
                            <span key={d.id} className="tag" title={`${pct(i.coverage[d.id])} of patients have ${d.name.toLowerCase()}`}>
                              {d.name} {pct(i.coverage[d.id])}
                            </span>
                          ))}
                      </dd>
                    </dl>
                    <p className="small" style={{ marginBottom: 4 }}>
                      <strong>A storyline can show</strong>
                    </p>
                    <ul className="small catalog-show">
                      {i.canShow.map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ul>
                    <div className="story-actions">
                      <Link className="btn secondary" href={`/simulator?indication=${i.id}&countries=${allCountries}`}>
                        Explore in simulator
                      </Link>
                      <Link className="btn" href={`/requests/new?indication=${i.id}`}>
                        Request a storyline
                      </Link>
                    </div>
                  </article>
                );
              })}
          </div>
        </section>
      ))}

      <section id="countries" className="catalog-grid" aria-label="Countries and data types">
        <div className="card">
          <h2>Countries</h2>
          <p className="chart-sub">
            Synthetic sites at city-level coordinates, including three small clinics per country so maps show
            &quot;&lt;10&quot; sites.
          </p>
          <table className="catalog-list">
            <tbody>
              {cfg.countries.map((x) => (
                <tr key={x.code}>
                  <th scope="row">{x.name}</th>
                  <td>{x.code}</td>
                  <td>{x.sites.length} synthetic sites</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card">
          <h2>Data types</h2>
          <p className="chart-sub">Each synthetic patient may have any of these; coverage varies by country and site.</p>
          <ul className="catalog-show">
            {cfg.data_types.map((d) => (
              <li key={d.id}>{d.name}</li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
