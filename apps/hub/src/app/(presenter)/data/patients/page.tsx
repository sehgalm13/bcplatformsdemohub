import Link from "next/link";
import { PageBand } from "@/components/brand/PageBand";
import { SyntheticLabel } from "@/components/charts/common";
import { AboutDetailed } from "@/components/DemoPicker";
import { InView } from "@/components/patients/InView";
import { PatientMenu } from "@/components/patients/PatientMenu";
import { Timeline } from "@/components/patients/Timeline";
import { ValueChart } from "@/components/patients/ValueChart";
import { keyTests, telling, type DemoPatient } from "@/lib/detailed-demos-model";
import { lanes, RECORD_KINDS, recordCount, recordTable, valuePoints, type RecordKind } from "@/lib/detailed-page-model";
import { allergies, diseaseOf, medicines, numberOf, tests, tooYoung, whoIs, type DiseaseGroup } from "@/lib/detailed-patients-model";
import { detailedDiseases, detailedGroups, detailedPatient, samePicker, type DetailedPatient } from "@/lib/detailed-patients";
import { requirePresenter } from "@/lib/session";
import { DataTabs } from "../DataTabs";

export const dynamic = "force-dynamic";

const PAGE = 50;
type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const count = (n: number) => n.toLocaleString("en-GB");

/** The uploaded detailed synthetic patients: pick a disease, then a patient, and see the whole history. */
export default async function DetailedPatientsPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requirePresenter();
  const sp = await searchParams;
  const { index, groups } = await detailedGroups();
  const first = groups.find((g) => g.disease.id === "type-2-diabetes" && g.patients.length) ?? groups.find((g) => g.patients.length);
  const d = (await detailedPatient(one(sp.patient))) ?? (first ? await detailedPatient(first.disease.id) : null);
  return (
    <div className="dp" data-testid="dp-page">
      <PageBand eyebrow="Demos" icon="data" title="Detailed patients" actions={<SyntheticLabel />}>
        <p>Synthetic patients with their whole medical history. Pick a disease, then a patient.</p>
      </PageBand>
      <DataTabs current="patients" />
      {!d || !index ? (
        <div className="card" data-testid="dp-none">
          <h2>No patients uploaded yet</h2>
          <p>
            An admin can upload the file with the synthetic patients on <Link href="/admin/uploads#detailed-patients">Admin uploads</Link>. Everything else in the hub works without it.
          </p>
        </div>
      ) : (
        <div className="dp-grid">
          <Diseases groups={groups} chosen={d.group.disease.id} patients={index.patients.length} />
          <Patient d={d} test={one(sp.test)} kind={one(sp.kind)} page={Number(one(sp.page)) || 1} />
        </div>
      )}
    </div>
  );
}

function Diseases({ groups, chosen, patients }: { groups: DiseaseGroup[]; chosen: string; patients: number }) {
  return (
    <aside className="card dp-diseases" aria-label="Diseases" data-testid="dp-diseases">
      <InView />
      <h2>
        Diseases <AboutDetailed />
      </h2>
      <p className="small muted">{patients} patients. The number is how many have the disease.</p>
      {detailedDiseases().areas.map((area) => (
        <section key={area}>
          <h3>{area}</h3>
          <ul>
            {groups
              .filter((g) => g.disease.area === area)
              .map((g) => (
                <li key={g.disease.id}>
                  {g.patients.length ? (
                    <Link href={`/data/patients?patient=${g.disease.id}`} aria-current={g.disease.id === chosen ? "true" : undefined} scroll={false}>
                      {g.disease.name} <span>{g.patients.length}</span>
                    </Link>
                  ) : (
                    <span className="dp-zero">
                      {g.disease.name} <span>0</span>
                    </span>
                  )}
                </li>
              ))}
          </ul>
        </section>
      ))}
    </aside>
  );
}

function Patient({ d, test, kind, page }: { d: DetailedPatient; test: string; kind: string; page: number }) {
  const { entry: e, patient: p, group } = d;
  const x: DemoPatient = { patient: p, disease: group.disease, file: d.file, icd: d.index.icd, site: { name: "", country: "", countryName: "", dateFormat: "YYYY-MM-DD" } };
  const series = tests(p).filter((t) => t.values.some((r) => numberOf(r) !== null));
  const keys = keyTests(group.disease.id, series).map((t) => t.concept);
  const shown = series.find((t) => t.concept === test) ?? series.find((t) => keys.includes(t.concept) && t.values.length > 1) ?? [...series].sort((a, b) => telling(a) - telling(b))[0];
  const values = shown ? valuePoints(p, shown) : null;
  const current = medicines(p).filter((m) => m.status === "current").length;
  const facts: [string, string, RecordKind][] = [
    ["Diagnoses", count(e.distinct.condition), "diagnoses"],
    ["Medicines", `${count(e.distinct.drug)}${current ? `, ${current} current` : ""}`, "medicines"],
    ["Results", count(e.counts.measurement + e.counts.observation), "results"],
    ["Procedures", count(e.counts.procedure), "procedures"],
    ["Visits", count(e.counts.visit), "visits"],
    ["Allergies", count(allergies(p).length), "allergies"],
    ["Vaccinations", count(e.original.vaccination), "vaccinations"],
  ];
  const base = { patient: d.key };
  const young = tooYoung(e, group.disease, diseaseOf(d.file, d.index.icd));
  return (
    <div className="dp-main">
      <section className="card dp-head" data-testid="dp-head" data-patient={d.key}>
        <div className="dp-head-top">
          <div>
            <p className="dp-eyebrow">{group.disease.name}</p>
            <h2>{whoIs(e)}</h2>
            <p className="small muted">
              {`SYN-D${String(p.no).padStart(4, "0")} · born ${p.born} · history from ${day(p.from)} to ${day(p.died ?? p.to)}`}
            </p>
          </div>
          <div className="dp-actions">
            <PatientMenu label={group.patients.length === 1 ? "The only patient" : `${group.patients.length} patients`} name="patient" value={d.key} query={{}} options={samePicker(d)} testId="dp-pick" />
            <Link className="btn" href={`/unify?patient=${d.key}`} data-testid="dp-to-unify">
              Open in BC Unify
            </Link>
            <Link className="btn secondary" href={`/ehds/primary-use/patient-summary?patient=${d.key}`} data-testid="dp-to-summary">
              Patient summary (roadmap)
            </Link>
          </div>
        </div>
        {young && (
          <p className="dp-flag" role="note" data-testid="dp-young">
            Not plausible: this patient first has {group.disease.name.toLowerCase()} at the age of {Math.max(0, Number(e.conditions.filter(([c]) => diseaseOf(d.file, d.index.icd)(c)?.id === group.disease.id).map(([, f]) => f).sort()[0].slice(0, 4)) - p.born)}. Better show another
            patient.
          </p>
        )}
        <dl className="dp-facts">
          {facts.map(([name, n, k]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>
                <Link href={`/data/patients?${new URLSearchParams({ ...base, kind: k })}#record`} scroll>
                  {n}
                </Link>
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="card" aria-labelledby="dp-tl-h">
        <h2 id="dp-tl-h">The history</h2>
        <Timeline key={d.key} lanes={lanes(x)} from={p.from} to={p.died ?? p.to} died={!!p.died} disease={group.disease.rest ? "" : group.disease.name} />
      </section>

      {shown && values && (
        <section className="card" aria-labelledby="dp-val-h">
          <div className="dp-sec-head">
            <h2 id="dp-val-h">
              {shown.name}
              {values.unit && <span className="muted"> {values.unit}</span>}
            </h2>
            <PatientMenu
              label="Test"
              name="test"
              value={shown.concept}
              query={{ ...base, ...(kind ? { kind } : {}) }}
              testId="dp-test"
              options={(["lab", "vital", "score"] as const).flatMap((g) => series.filter((t) => t.kind === g).sort((a, b) => a.name.localeCompare(b.name)).map((t) => ({ id: t.concept, name: `${t.name} (${count(t.values.length)})`, group: { lab: "Laboratory", vital: "Vital signs", score: "Scores" }[g] })))}
            />
          </div>
          <ValueChart key={`${d.key}-${shown.concept}`} name={shown.name} unit={values.unit} points={values.points} />
        </section>
      )}

      <Records x={x} base={{ ...base, ...(test ? { test } : {}) }} kind={kind} page={page} />
    </div>
  );
}

function Records({ x, base, kind, page }: { x: DemoPatient; base: Record<string, string>; kind: string; page: number }) {
  const chosen = RECORD_KINDS.find((k) => k.id === kind) ?? RECORD_KINDS[0];
  const total = recordCount(x, chosen.id);
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const at = Math.min(Math.max(1, page), pages);
  const t = chosen;
  const rows = recordTable(x, chosen.id, (at - 1) * PAGE, at * PAGE);
  const has = { end: rows.some((r) => r.end), value: rows.some((r) => r.value), note: rows.some((r) => r.note), code: rows.some((r) => r.code) };
  const href = (q: Record<string, string>) => `/data/patients?${new URLSearchParams({ ...base, ...q })}#record`;
  const noteName: Partial<Record<RecordKind, string>> = { diagnoses: "Category", medicines: "For", procedures: "For", stays: "Reason", allergies: "Reaction", plans: "For", aside: "Kind" };
  return (
    <section className="card" id="record" aria-labelledby="dp-rec-h" data-testid="dp-record">
      <h2 id="dp-rec-h">Every record</h2>
      <nav className="dp-kinds" aria-label="Kind of record">
        {RECORD_KINDS.map((k) => ({ ...k, n: recordCount(x, k.id) })).map((k) => (
          <Link key={k.id} href={href({ kind: k.id })} aria-current={k.id === t.id ? "true" : undefined} data-zero={k.n ? undefined : ""} scroll={false} data-testid={`dp-kind-${k.id}`}>
            {k.title} <span>{count(k.n)}</span>
          </Link>
        ))}
      </nav>
      {t.id === "aside" && <p className="small muted">Kept as Synthea wrote them: the conversion to OMOP found no standard code for these. One row per code.</p>}
      {rows.length ? (
        <div className="table-scroll">
          <table className="ev-table dp-table">
            <thead>
              <tr>
                <th scope="col">Date</th>
                {has.end && <th scope="col">Until</th>}
                <th scope="col">{t.title}</th>
                {has.value && <th scope="col">Value</th>}
                {has.note && <th scope="col">{noteName[t.id] ?? "Note"}</th>}
                {has.code && <th scope="col">Standard code</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td className="uf-nowrap">{r.date ? day(r.date) : ""}</td>
                  {has.end && <td className="uf-nowrap">{r.end ? day(r.end) : ""}</td>}
                  <td>{r.name}</td>
                  {has.value && <td>{r.value}</td>}
                  {has.note && <td>{r.note}</td>}
                  {has.code && <td className="uf-nowrap muted">{r.code}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted">Nothing recorded.</p>
      )}
      {pages > 1 && (
        <p className="dp-pages small">
          {at > 1 && (
            <Link href={href({ kind: t.id, page: String(at - 1) })} scroll={false}>
              ← Newer
            </Link>
          )}
          <span>
            {count((at - 1) * PAGE + 1)} to {count(Math.min(at * PAGE, total))} of {count(total)}
          </span>
          {at < pages && (
            <Link href={href({ kind: t.id, page: String(at + 1) })} scroll={false} data-testid="dp-older">
              Older →
            </Link>
          )}
        </p>
      )}
    </section>
  );
}
