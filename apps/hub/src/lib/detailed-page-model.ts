/** What the "Detailed patients" page draws of one patient: the lanes of the timeline, one test over time, and every record as a table. Pure (unit-tested). */
import {
  allergies, carePlans, devices, diagnoses, diseaseOf, icd10Of, imagingStudies, medicines, nameOf, numberOf, procedures, stays, testName, unitOf, unmapped, vaccines, valueOf, capital,
  type DpPatient, type DpRecord, type TestSeries,
} from "./detailed-patients-model";
import { codeText, type DemoPatient } from "./detailed-demos-model";

export interface LaneRow {
  key: string;
  name: string;
  /** What the pointer says: "since 2005", "23 times". */
  note: string;
  own: boolean;
  /** From, to (null: still going on). A point has the same day twice. */
  spans: [string, string | null][];
}
export interface Lane {
  id: "diagnoses" | "medicines" | "procedures" | "care";
  title: string;
  /** Rows shown before "Show all". */
  first: number;
  rows: LaneRow[];
}

const DAY = 86400000;
/** Renewals that follow one another are one stretch. */
export function joinSpans(spans: [string, string | null][], gapDays = 45): [string, string | null][] {
  const out: [string, string | null][] = [];
  for (const [a, b] of [...spans].sort((x, y) => x[0].localeCompare(y[0]))) {
    const last = out[out.length - 1];
    if (last && (last[1] === null || Date.parse(a) - Date.parse(last[1]) <= gapDays * DAY)) {
      if (b === null || last[1] === null) last[1] = null;
      else if (b > last[1]) last[1] = b;
    } else out.push([a, b]);
  }
  return out;
}

const points = (days: string[]): [string, string][] => [...new Set(days)].sort().map((d) => [d, d]);
const year = (d: string) => d.slice(0, 4);
const times = (n: number) => (n === 1 ? "once" : `${n.toLocaleString("en-GB")} times`);

export function lanes(x: DemoPatient): Lane[] {
  const p = x.patient;
  const of = diseaseOf(x.file, x.icd);
  const isOwn = (c: string | null) => !!c && of(c)?.id === x.disease.id;
  const dx = diagnoses(p)
    .map((e) => ({ e, own: isOwn(e.concept) }))
    .sort((a, b) => Number(b.own) - Number(a.own) || Number(!!of(b.e.concept)) - Number(!!of(a.e.concept)) || Number(b.e.current) - Number(a.e.current) || a.e.first.localeCompare(b.e.first));
  const later = new Map(dx.map(({ e }) => [e.name, e.first]));
  const meds = medicines(p).sort((a, b) => Number(isOwn(b.reasonConcept)) - Number(isOwn(a.reasonConcept)) || Number(b.status === "current") - Number(a.status === "current") || b.last.localeCompare(a.last));
  const procs = procedures(p).sort((a, b) => Number(a.routine) - Number(b.routine) || Number(isOwn(b.reasonConcept)) - Number(isOwn(a.reasonConcept)) || b.last.localeCompare(a.last));
  const st = stays(p);
  const kindOf = { inpatient: "Hospital stays", emergency: "Emergency visits", hospice: "Hospice", nursing: "Nursing care" } as const;
  const care: LaneRow[] = (["inpatient", "emergency", "hospice", "nursing"] as const)
    .map((k) => ({ k, list: st.filter((s) => s.kind === k) }))
    .filter((g) => g.list.length)
    .map(({ k, list }) => ({ key: k, name: kindOf[k], note: times(list.length), own: false, spans: list.map((s) => [s.start, s.end] as [string, string]).sort((a, b) => a[0].localeCompare(b[0])) }));
  const visits = p.records.visit.map((v) => v.start);
  const jabs = p.original.vaccination.map((v) => v.start);
  const images = imagingStudies(p).map((i) => i.date);
  const extra: [string, string[]][] = [["All visits", visits], ["Vaccinations", jabs], ["Imaging", images]];
  for (const [name, days] of extra) if (days.length) care.push({ key: name, name, note: times(days.length), own: false, spans: points(days) });
  for (const d of devices(p)) care.push({ key: `d${d.concept}`, name: d.name, note: `device, since ${year(d.first)}`, own: false, spans: [[d.first, null]] });
  const all: Lane[] = [
    {
      id: "diagnoses", title: "Diagnoses", first: 10,
      rows: dx.map(({ e, own }) => ({
        key: e.concept, name: e.name, own,
        note: e.then ? `${year(e.first)}, then ${e.then.toLowerCase()}` : e.current ? `since ${year(e.first)}` : e.n > 1 ? times(e.n) : year(e.first),
        // An earlier stage ends where the later one starts; an event without an end is a day.
        spans: e.current ? joinSpans(e.spans) : joinSpans(e.spans.map(([a, b]) => [a, b ?? (e.then && later.get(e.then)! > a ? later.get(e.then)! : a)])),
      })),
    },
    {
      id: "medicines", title: "Medicines", first: 8,
      rows: meds.map((e) => ({
        key: e.concept, name: e.name, own: isOwn(e.reasonConcept),
        note: [e.reason ? `for ${e.reason.charAt(0).toLowerCase()}${e.reason.slice(1)}` : "", e.status === "given" ? `given ${times(e.n)}` : e.status === "current" ? `since ${year(e.first)}` : e.status === "no end" ? `from ${year(e.first)}, no end recorded` : year(e.first) === year(e.last) ? year(e.first) : `${year(e.first)} to ${year(e.last)}`].filter(Boolean).join(", "),
        spans: e.status === "given" ? points(e.spans.map((s) => s[0])) : e.status === "no end" ? points([e.first]) : joinSpans(e.spans),
      })),
    },
    { id: "procedures", title: "Procedures", first: 6, rows: procs.map((e) => ({ key: e.concept, name: e.name, own: isOwn(e.reasonConcept), note: [e.reason ? `for ${e.reason.charAt(0).toLowerCase()}${e.reason.slice(1)}` : "", times(e.n)].filter(Boolean).join(", "), spans: points(e.spans.map((s) => s[0])) })) },
    { id: "care", title: "Care", first: 8, rows: care },
  ];
  return all.filter((l) => l.rows.length);
}

export interface ValuePoint {
  date: string;
  value: number;
}
/** The numbers of one test, one per day (the last of the day), in the unit of the newest. */
export function valuePoints(p: DpPatient, t: TestSeries): { points: ValuePoint[]; unit: string } {
  const unit = unitOf(p, t.latest);
  const by = new Map<string, number>();
  for (const r of t.values) {
    const v = numberOf(r);
    if (v !== null && unitOf(p, r) === unit) by.set(r.start, v);
  }
  return { points: [...by].map(([date, value]) => ({ date, value })), unit };
}

export interface TableRow {
  date: string;
  end: string;
  name: string;
  value: string;
  note: string;
  code: string;
}
export const RECORD_KINDS = [
  { id: "diagnoses", title: "Diagnoses" },
  { id: "medicines", title: "Medicines" },
  { id: "results", title: "Results" },
  { id: "procedures", title: "Procedures" },
  { id: "visits", title: "Visits" },
  { id: "stays", title: "Stays" },
  { id: "vaccinations", title: "Vaccinations" },
  { id: "allergies", title: "Allergies" },
  { id: "devices", title: "Devices" },
  { id: "imaging", title: "Imaging" },
  { id: "plans", title: "Care plans" },
  { id: "aside", title: "Without a standard code" },
] as const;
export type RecordKind = (typeof RECORD_KINDS)[number]["id"];

/** How many records of one kind there are, without building the table. */
export function recordCount(x: DemoPatient, kind: RecordKind): number {
  const p = x.patient;
  const own: Partial<Record<RecordKind, number>> = {
    diagnoses: p.records.condition.length,
    medicines: p.records.drug.length,
    results: p.records.measurement.length + p.records.observation.length,
    procedures: p.records.procedure.length,
    visits: p.records.visit.length,
    devices: p.records.device.length,
    stays: p.original.stay.length,
    vaccinations: p.original.vaccination.length,
    imaging: p.original.imaging.length,
    plans: p.original["care plan"].length,
  };
  return own[kind] ?? recordTable(x, kind).length;
}

/** The records of one kind, the latest first: all of them, or only rows `from` to `to` (a history can hold 10,000 results). */
export function recordTable(x: DemoPatient, kind: RecordKind, from = 0, to = Infinity): TableRow[] {
  const p = x.patient;
  const icd = icd10Of(x.file, x.icd);
  // Sorted by their dates first and written out after, so that only the rows of the page are.
  const rows = (records: DpRecord[], write: (r: DpRecord) => Partial<TableRow>) =>
    [...records]
      .sort((a, b) => b.start.localeCompare(a.start) || a.concept.localeCompare(b.concept))
      .slice(from, to)
      .map((r) => ({ date: r.start, end: r.end && r.end >= r.start ? r.end : "", name: nameOf(p, r.concept), value: "", note: "", code: codeText(p, r.concept), ...write(r) }));
  const list = (entries: TableRow[]) => entries.sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name)).slice(from, to);
  switch (kind) {
    case "diagnoses":
      return rows(p.records.condition, (r) => ({ note: icd(r.concept) ? `ICD-10 ${icd(r.concept)!.code}` : "" }));
    case "medicines": {
      const why = new Map(medicines(p).map((m) => [m.concept, m.reason]));
      return rows(p.records.drug, (r) => ({ note: why.get(r.concept) ?? "" }));
    }
    case "results":
      return rows([...p.records.measurement, ...p.records.observation], (r) => (valueOf(p, r) ? { name: testName(p, r.concept), value: valueOf(p, r) } : {}));
    case "procedures": {
      const why = new Map(procedures(p).map((m) => [m.concept, m.reason]));
      return rows(p.records.procedure, (r) => ({ note: why.get(r.concept) ?? "" }));
    }
    case "visits":
      return rows(p.records.visit, () => ({ code: "" }));
    case "devices":
      return rows(p.records.device, () => ({}));
    case "stays":
      return list(stays(p).map((s) => ({ date: s.start, end: s.end === s.start ? "" : s.end, name: { inpatient: "Hospital stay", emergency: "Emergency visit", hospice: "Hospice", nursing: "Nursing care" }[s.kind], value: "", note: s.reason ?? "", code: "" })));
    case "vaccinations":
      return list(vaccines(p).flatMap((v) => v.doses.map((d) => ({ date: d, end: "", name: v.name, value: "", note: "", code: `CVX ${v.code}` }))));
    case "allergies":
      return list(allergies(p).map((a) => ({ date: a.date, end: "", name: a.name, value: "", note: [a.kind, ...a.reactions.map((r) => (r.severity ? `${r.name} (${r.severity})` : r.name))].join(", "), code: `${/medicine/.test(a.kind) ? "RxNorm" : "SNOMED CT"} ${a.code}` })));
    case "imaging":
      return list(imagingStudies(p).map((i) => ({ date: i.date, end: "", name: `${i.modality}, ${i.region}`, value: "", note: "", code: `DICOM ${i.code}` })));
    case "plans":
      return list(carePlans(p).map((c) => ({ date: c.start, end: c.end ?? "", name: c.name, value: "", note: c.reason ?? "", code: `SNOMED CT ${c.code}` })));
    case "aside":
      return list(unmapped(p).map((u) => ({ date: u.last, end: "", name: u.name, value: u.value, note: `${capital(u.kind)}, ${times(u.n)}`, code: /^\d+-\d$/.test(u.code) ? `LOINC ${u.code}` : /^\d+$/.test(u.code) ? `SNOMED CT ${u.code}` : u.code })));
  }
}
