/**
 * The BC Unify walkthrough model: pure functions, no database access (unit-tested).
 *
 * Starting point: one synthetic patient's OMOP rows from the extract (the harmonized truth).
 * From them we write the "raw" records five source systems at a synthetic hospital would hold,
 * each in its own format, then show each harmonization stage taking them back to exactly those
 * OMOP rows. Nothing here says how BC Unify performs a step.
 */

export type DateFormat = "DD.MM.YYYY" | "YYYY/MM/DD" | "MM/DD/YYYY" | "DD/MM/YYYY" | "YYYY-MM-DD" | "DD-MM-YYYY" | "YYYYMMDD";

export function formatDate(iso: string, f: DateFormat): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  switch (f) {
    case "DD.MM.YYYY":
      return `${d}.${m}.${y}`;
    case "YYYY/MM/DD":
      return `${y}/${m}/${d}`;
    case "MM/DD/YYYY":
      return `${m}/${d}/${y}`;
    case "DD/MM/YYYY":
      return `${d}/${m}/${y}`;
    case "DD-MM-YYYY":
      return `${d}-${m}-${y}`;
    case "YYYYMMDD":
      return `${y}${m}${d}`;
    default:
      return `${y}-${m}-${d}`;
  }
}

export interface OmopEvent {
  table: "condition_occurrence" | "measurement" | "drug_exposure" | "procedure_occurrence" | "observation" | "device_exposure" | "visit_occurrence" | "death";
  date: string;
  conceptId: number | null;
  concept: string;
  valueId: number | null;
  value: string;
}

export interface UnifyInput {
  indication: {
    id: string;
    name: string;
    conceptId: number;
    biomarkers: { id: string; name: string; conceptId: number; labels: { positive: string; negative: string } }[];
    treatments: { id: string; name: string; conceptId: number }[];
    subtypeName: string | null;
    hasStages: boolean;
  };
  diagnosis: { code: string; text: string };
  site: { name: string; country: string; countryName: string; dateFormat: DateFormat };
  person: { id: number; sex: "M" | "F"; yearOfBirth: number; ageAtDx: number; dxDate: string; treatment: string; died: boolean | null };
  /** The person's OMOP rows, from the extract. */
  events: OmopEvent[];
  /** OMOP gender concept for the person, from the extract's vocabulary. */
  gender: { id: number; name: string };
  /** Synthetic concept ids for the stage and subtype measurements, when the indication has them. */
  stageConcept: string | null;
}

export type SystemId = "ehr" | "lab" | "treatments" | "note" | "registry";

export interface SourceSystem {
  id: SystemId;
  name: string;
  kind: "structured" | "unstructured";
  /** The identifier this system uses for the person. */
  idLabel: string;
  idValue: string;
  dateFormat: DateFormat | null;
  columns: string[];
  rows: string[][];
  /** Records in all, when only the latest are listed; `shown` says so, `also` names what else the system holds. */
  total?: number;
  shown?: string;
  also?: string;
  /** Free text, for the unstructured source. */
  text?: string;
}

export interface Extracted {
  field: string;
  /** The exact words in the note. */
  span: string;
  start: number;
  end: number;
  value: string;
  /** Where it lands in OMOP. */
  target: string;
  /** "new": only in the note; "duplicate": also in a structured source, loaded once; "aside": no standard code, so not loaded. */
  status: "new" | "duplicate" | "aside";
}

export type MappingKind = "code" | "value" | "format";
export interface Mapping {
  key: string;
  system: SystemId;
  systemName: string;
  kind: MappingKind;
  field: string;
  raw: string;
  /** The standard form: concept with its synthetic id, or the standardised value. */
  standard: string;
  table: string;
  /** Suggestions from free text and new local codes wait for a reviewer. */
  review: boolean;
  /** No standard concept: kept aside, not loaded. */
  aside?: boolean;
}

export interface Lineage {
  key: string;
  table: string;
  row: string;
  date: string;
  system: SystemId;
  systemName: string;
  raw: string;
  steps: string[];
  /** Mapping keys that must be approved before this row is loaded. */
  needs: string[];
}

export interface RecordIssue {
  issue: string;
  resolution: string;
}

export interface UnifyModel {
  sources: SourceSystem[];
  note: { text: string; extracted: Extracted[] };
  links: { system: SystemId; systemName: string; idLabel: string; idValue: string; via: string }[];
  personId: string;
  mappings: Mapping[];
  issues: RecordIssue[];
  lineage: Lineage[];
}

/** Deterministic pseudo-identifiers per system, derived from the synthetic person id. */
function ids(pid: number, cc: string) {
  const lab = 100000 + ((pid * 7919) % 900000);
  const reg = ((pid * 2654435761) >>> 0).toString(16).toUpperCase().padStart(8, "0");
  return { mrn: `${cc}-H${String(pid % 1000000).padStart(6, "0")}`, lab: `L${lab}`, registry: `R-${reg}` };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** How the lab system writes a result: every other site uses POS/NEG for positive/negative results. */
export function rawResult(label: string, positive: boolean, shortForm: boolean): string {
  return shortForm ? (positive ? "POS" : "NEG") : label.toUpperCase();
}

export function buildUnifyModel(x: UnifyInput): UnifyModel {
  const { indication: ind, site, person } = x;
  const cc = site.country;
  const id = ids(person.id, cc);
  const fLocal = site.dateFormat;
  const fLab: DateFormat = "YYYYMMDD";
  const fReg: DateFormat = "YYYY-MM-DD";
  const shortForm = cc.charCodeAt(0) % 2 === 1;

  const condition = x.events.find((e) => e.table === "condition_occurrence");
  const biomarkerEvents = x.events.filter((e) => e.table === "measurement" && ind.biomarkers.some((b) => b.name === e.concept));
  const stageEvent = x.events.find((e) => e.table === "measurement" && x.stageConcept && e.concept === x.stageConcept);
  const subtypeEvent = x.events.find((e) => e.table === "measurement" && ind.subtypeName && e.concept === ind.subtypeName);
  const treatmentEvent = x.events.find((e) => e.table === "drug_exposure" || e.table === "procedure_occurrence");
  const death = x.events.find((e) => e.table === "death");

  // Oncology: the note carries stage and subtype (new) and repeats the first result (duplicate).
  // Other indications: the first result exists only in the note (for example an external lab letter).
  const noteOnlyResult = !stageEvent && !subtypeEvent ? biomarkerEvents[0] : undefined;
  const labResults = biomarkerEvents.filter((e) => e !== noteOnlyResult);
  const repeated = stageEvent || subtypeEvent ? biomarkerEvents[0] : undefined;

  // ---- Clinical note, with the spans extraction finds ----
  let text = "";
  const extracted: Extracted[] = [];
  const add = (s: string) => (text += s);
  const mark = (field: string, span: string, value: string, target: string, status: Extracted["status"]) => {
    const start = text.length;
    add(span);
    extracted.push({ field, span, start, end: start + span.length, value, target, status });
  };
  add(`${person.sex === "M" ? "Male" : "Female"} patient, ${person.ageAtDx} years at diagnosis. `);
  add(`${cap(ind.name.toLowerCase())} confirmed on ${formatDate(person.dxDate, fLocal)}. `);
  if (subtypeEvent) {
    add(`${ind.subtypeName}: `);
    mark(ind.subtypeName!, subtypeEvent.value.toLowerCase(), subtypeEvent.value, `measurement · ${ind.subtypeName} = ${subtypeEvent.value}`, "new");
    add(". ");
  }
  if (stageEvent) {
    add("Clinical ");
    mark("Stage", `stage ${subtypeOrStage(stageEvent.value)}`, stageEvent.value, `measurement · ${x.stageConcept} = ${stageEvent.value}`, "new");
    add(". ");
  }
  const noteResult = noteOnlyResult ?? repeated;
  if (noteResult) {
    const span = `${noteResult.concept} ${noteResult.value.toLowerCase()}`;
    mark(noteResult.concept, span, noteResult.value, `measurement · ${noteResult.concept} = ${noteResult.value}`, noteOnlyResult ? "new" : "duplicate");
    add(noteOnlyResult ? " (external laboratory letter). " : ". ");
  }
  if (treatmentEvent) add(`Plan: ${treatmentEvent.concept.toLowerCase()}.`);

  // ---- The five source systems ----
  const sex = person.sex;
  const sources: SourceSystem[] = [
    {
      id: "ehr",
      name: "Hospital EHR: diagnoses",
      kind: "structured",
      idLabel: "Hospital patient number",
      idValue: id.mrn,
      dateFormat: fLocal,
      columns: ["patient_no", "diag_date", "sex", "code_system", "code", "diagnosis"],
      rows: condition ? [[id.mrn, formatDate(condition.date, fLocal), sex, "ICD-10", x.diagnosis.code, x.diagnosis.text]] : [],
    },
    {
      id: "lab",
      name: "Laboratory system",
      kind: "structured",
      idLabel: "Lab ID",
      idValue: id.lab,
      dateFormat: fLab,
      columns: ["lab_id", "sample_date", "sex", "test_code", "test", "result"],
      rows: labResults.map((e) => {
        const b = ind.biomarkers.find((bb) => bb.name === e.concept)!;
        const positive = e.value.toLowerCase() === b.labels.positive.toLowerCase();
        return [id.lab, formatDate(e.date, fLab), sex === "M" ? "1" : "2", labCode(b.id), b.name, rawResult(b.labels[positive ? "positive" : "negative"], positive, shortForm)];
      }),
    },
    {
      id: "treatments",
      name: "Treatment records",
      kind: "structured",
      idLabel: "Hospital patient number",
      idValue: id.mrn,
      dateFormat: fLocal,
      columns: ["patient_no", "start_date", "local_code", "entry"],
      rows: treatmentEvent ? [[id.mrn, formatDate(treatmentEvent.date, fLocal), localCode(treatmentEvent), treatmentEvent.concept.toLowerCase()]] : [],
    },
    { id: "note", name: "Clinical note", kind: "unstructured", idLabel: "Hospital patient number", idValue: id.mrn, dateFormat: fLocal, columns: [], rows: [], text },
    {
      id: "registry",
      name: "National death registry",
      kind: "structured",
      idLabel: "Registry link key",
      idValue: id.registry,
      dateFormat: fReg,
      columns: ["link_key", "date_of_death"],
      rows: death ? [[id.registry, formatDate(death.date, fReg)]] : [],
    },
  ];

  const sysName = (s: SystemId) => sources.find((q) => q.id === s)!.name;
  const personId = `SYN-${person.id}`;
  const links = [
    { system: "ehr" as const, systemName: sysName("ehr"), idLabel: "Hospital patient number", idValue: id.mrn, via: "Same number" },
    { system: "treatments" as const, systemName: sysName("treatments"), idLabel: "Hospital patient number", idValue: id.mrn, via: "Same number" },
    { system: "note" as const, systemName: sysName("note"), idLabel: "Hospital patient number", idValue: id.mrn, via: "Same number" },
    ...(labResults.length ? [{ system: "lab" as const, systemName: sysName("lab"), idLabel: "Lab ID", idValue: id.lab, via: "Lab cross-reference table" }] : []),
    ...(person.died !== null
      ? [{ system: "registry" as const, systemName: sysName("registry"), idLabel: "Registry link key", idValue: id.registry, via: "Pseudonymised link key" }]
      : []),
  ];

  // ---- Mappings: codes and values to standard concepts, formats to one standard ----
  const concept = (name: string, cid: number | null) => (cid ? `${name} (synthetic concept ${cid})` : name);
  const mappings: Mapping[] = [];
  const m = (mp: Omit<Mapping, "systemName">) => mappings.push({ ...mp, systemName: sysName(mp.system) });
  if (condition) {
    m({ key: "dx-code", system: "ehr", kind: "code", field: "code", raw: `ICD-10 ${x.diagnosis.code}`, standard: concept(condition.concept, condition.conceptId), table: "condition_occurrence", review: false });
    m({ key: "dx-date", system: "ehr", kind: "format", field: "diag_date", raw: formatDate(condition.date, fLocal), standard: condition.date, table: "condition_occurrence", review: false });
  }
  m({ key: "sex-ehr", system: "ehr", kind: "format", field: "sex", raw: sex, standard: concept(x.gender.name, x.gender.id), table: "person", review: false });
  if (labResults.length) m({ key: "sex-lab", system: "lab", kind: "format", field: "sex", raw: sex === "M" ? "1" : "2", standard: concept(x.gender.name, x.gender.id), table: "person", review: false });
  labResults.forEach((e) => {
    const b = ind.biomarkers.find((bb) => bb.name === e.concept)!;
    const positive = e.value.toLowerCase() === b.labels.positive.toLowerCase();
    m({ key: `lab-code-${b.id}`, system: "lab", kind: "code", field: "test_code", raw: labCode(b.id), standard: concept(e.concept, e.conceptId), table: "measurement", review: false });
    m({ key: `lab-value-${b.id}`, system: "lab", kind: "value", field: "result", raw: rawResult(b.labels[positive ? "positive" : "negative"], positive, shortForm), standard: concept(e.value, e.valueId), table: "measurement", review: false });
    m({ key: `lab-date-${b.id}`, system: "lab", kind: "format", field: "sample_date", raw: formatDate(e.date, fLab), standard: e.date, table: "measurement", review: false });
  });
  if (treatmentEvent) {
    // A local code seen for the first time: the suggested mapping waits for a reviewer.
    m({ key: "tx-code", system: "treatments", kind: "code", field: "local_code", raw: localCode(treatmentEvent), standard: concept(treatmentEvent.concept, treatmentEvent.conceptId), table: treatmentEvent.table, review: true });
    m({ key: "tx-date", system: "treatments", kind: "format", field: "start_date", raw: formatDate(treatmentEvent.date, fLocal), standard: treatmentEvent.date, table: treatmentEvent.table, review: false });
  }
  const noteKey = (f: string) => `note-${f.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  for (const ex of extracted.filter((e) => e.status === "new")) {
    const ev = [stageEvent, subtypeEvent, noteOnlyResult].find((e) => e && e.concept === (ex.field === "Stage" ? x.stageConcept : ex.field));
    m({ key: noteKey(ex.field), system: "note", kind: "value", field: ex.field, raw: `"${ex.span}"`, standard: concept(`${ev?.concept ?? ex.field} = ${ex.value}`, ev?.valueId ?? null), table: "measurement", review: true });
  }
  if (death) m({ key: "death-date", system: "registry", kind: "format", field: "date_of_death", raw: formatDate(death.date, fReg), standard: death.date, table: "death", review: false });

  // ---- What was found in this person's records, and what was done ----
  const formats = new Set(sources.filter((s) => s.rows.length || s.text).map((s) => s.dateFormat).filter(Boolean));
  const issues: RecordIssue[] = [
    { issue: `Dates written in ${formats.size} formats across the source systems`, resolution: "Standardised to ISO 8601 (YYYY-MM-DD)" },
    ...(labResults.length ? [{ issue: `Sex coded as "${sex}" in the EHR and "${sex === "M" ? "1" : "2"}" in the lab system`, resolution: `Both mapped to one OMOP gender concept (${x.gender.name})` }] : []),
    ...(labResults.length ? [{ issue: "The lab system uses its own patient ID", resolution: "Linked to the hospital patient number through the lab cross-reference table" }] : []),
    ...(labResults.length && shortForm ? [{ issue: 'Results written as "POS" and "NEG"', resolution: "Mapped to the result concepts for each test" }] : []),
    ...(stageEvent || subtypeEvent ? [{ issue: `${[subtypeEvent && ind.subtypeName, stageEvent && "Stage"].filter(Boolean).join(" and ")} recorded only in the clinical note`, resolution: "Extracted from the text; waits for review" }] : []),
    ...(repeated ? [{ issue: `${repeated.concept} result in both the lab system and the note`, resolution: "Loaded once, from the lab system" }] : []),
    ...(noteOnlyResult ? [{ issue: `${noteOnlyResult.concept} result only in the note (external laboratory letter)`, resolution: "Extracted from the text; waits for review" }] : []),
    ...(treatmentEvent ? [{ issue: `Local code ${localCode(treatmentEvent)} not seen before`, resolution: "Mapping suggested; waits for review" }] : []),
    ...(person.died === null ? [{ issue: "No death registry linkage for this person", resolution: "Vital status left unknown; never assumed alive" }] : []),
  ];

  // ---- Lineage: every OMOP row traced back to its source ----
  const lineage: Lineage[] = [];
  lineage.push({
    key: "person",
    table: "person",
    row: `${personId} · ${x.gender.name} · born ${person.yearOfBirth}`,
    date: "",
    system: "ehr",
    systemName: sysName("ehr"),
    raw: `${id.mrn}, sex ${sex}`,
    steps: ["Linked all source IDs to one person", `Sex "${sex}" mapped to ${x.gender.name}`],
    needs: [],
  });
  for (const e of x.events) {
    const base = { table: e.table, date: e.date, row: e.value ? `${e.concept} = ${e.value}` : e.concept };
    if (e.table === "condition_occurrence")
      lineage.push({ ...base, key: "dx", system: "ehr", systemName: sysName("ehr"), raw: `ICD-10 ${x.diagnosis.code} "${x.diagnosis.text}", ${formatDate(e.date, fLocal)}`, steps: [`Date ${fLocal} to ISO`, `ICD-10 ${x.diagnosis.code} mapped to ${concept(e.concept, e.conceptId)}`], needs: [] });
    else if (e.table === "death")
      lineage.push({ ...base, key: "death", system: "registry", systemName: sysName("registry"), raw: `${id.registry}, ${formatDate(e.date, fReg)}`, steps: ["Linked by pseudonymised link key", "Date checked against all other events"], needs: [] });
    else if (e.table === "drug_exposure" || e.table === "procedure_occurrence")
      lineage.push({ ...base, key: "tx", system: "treatments", systemName: sysName("treatments"), raw: `${localCode(e)} "${e.concept.toLowerCase()}", ${formatDate(e.date, fLocal)}`, steps: [`Date ${fLocal} to ISO`, `Local code ${localCode(e)} mapped to ${concept(e.concept, e.conceptId)}`], needs: ["tx-code"] });
    else if (e === stageEvent || e === subtypeEvent || e === noteOnlyResult) {
      const ex = extracted.find((q) => q.status === "new" && (q.field === e.concept || (q.field === "Stage" && e === stageEvent)))!;
      lineage.push({ ...base, key: `m-${e.concept}`, system: "note", systemName: sysName("note"), raw: `"…${ex.span}…"`, steps: ["Extracted from the clinical note", `Mapped to ${concept(e.concept, e.conceptId)} = ${e.value}`], needs: [noteKey(ex.field)] });
    } else {
      const b = ind.biomarkers.find((bb) => bb.name === e.concept)!;
      const positive = e.value.toLowerCase() === b.labels.positive.toLowerCase();
      lineage.push({
        ...base,
        key: `m-${e.concept}`,
        system: "lab",
        systemName: sysName("lab"),
        raw: `${labCode(b.id)} ${rawResult(b.labels[positive ? "positive" : "negative"], positive, shortForm)}, ${formatDate(e.date, fLab)}`,
        steps: ["Linked by lab cross-reference", "Date YYYYMMDD to ISO", `Result mapped to ${concept(e.value, e.valueId)}`, ...(e === repeated ? ["Same result in the note: not loaded twice"] : [])],
        needs: [],
      });
    }
  }

  return { sources, note: { text, extracted }, links, personId, mappings, issues, lineage };
}

function subtypeOrStage(v: string) {
  return v.replace(/^Stage\s+/i, "");
}

export function labCode(biomarkerId: string) {
  return `LAB-${biomarkerId.toUpperCase().replace(/-/g, "")}`;
}

function localCode(e: OmopEvent) {
  const slug = e.concept.toUpperCase().replace(/[^A-Z0-9]+/g, "").slice(0, 8);
  return `${e.table === "procedure_occurrence" ? "OP" : "TX"}-${slug}`;
}
