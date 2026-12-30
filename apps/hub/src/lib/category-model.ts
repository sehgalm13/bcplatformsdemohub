/**
 * Synthetic examples for the other five priority categories (EHDS Primary use, roadmap): pure
 * functions, no database access (unit-tested).
 *
 * Built from the same synthetic patient as the patient summary walkthrough (its PsInput): the
 * extract's diagnoses, medicines, procedures and results, plus seeded synthetic details (staff
 * identifiers, times, length of stay). Coherence rules: nothing before birth or after the summary
 * date; dispensed on or after the prescription; discharge on or after admission; a report on or
 * after its study. No dose is ever given. Illustrative only: not a product interface and not the
 * European electronic health record exchange format.
 */
import type { CategoryExampleId, PrimaryUseContent } from "@demo-hub/content";
import { addDays, NOT_MEDICINES, pseudonymFor, rng, supplementsFor, systemIdFor, type PsEvent, type PsInput } from "./patient-summary-model";
import { formatDate } from "./unify-model";

type Examples = PrimaryUseContent["examples"];

export interface CxSource {
  system: string;
  name: string;
  idLabel: string;
  idValue: string;
  rows: string[];
}

export interface CxField {
  key: string;
  label: string;
  value: string;
  system: string;
  /** As stored in the source system. */
  raw: string;
  code: { local: string; conceptId: number; name: string; standard?: string } | null;
  /** Who registered it and when (synthetic). */
  author: string | null;
  at: string | null;
  /** Derived from free text in the source and confirmed by its author. */
  fromText?: boolean;
}

export interface CxGroup {
  heading: string;
  fields: CxField[];
}

export interface CxCheck {
  check: string;
  status: "pass" | "flag";
  note: string;
}

export interface CategoryExample {
  id: Exclude<CategoryExampleId, "patient-summary">;
  available: boolean;
  empty: string | null;
  patient: { pseudonym: string; site: string };
  sources: CxSource[];
  groups: CxGroup[];
  checks: CxCheck[];
  exchange: string[];
  /** The dates the coherence rules compare (ISO). */
  dates: Record<string, string>;
}

const ROLE = {
  prescriber: "Prescribing physician",
  pharmacist: "Pharmacist",
  radiologist: "Radiologist",
  lab: "Laboratory specialist",
  pathologist: "Pathologist",
  physician: "Discharging physician",
} as const;

const SYNTHETIC_PRODUCT_BASE = 2000002000;
const SYNTHETIC_IMAGING_BASE = 2000003000;

export function categoryExamples(input: PsInput, ex: Examples): Record<CategoryExample["id"], CategoryExample> {
  const pid = input.person.id;
  const r = rng(pid * 40503 + 1013);
  const sup = supplementsFor(input);
  const df = input.person.dateFormat;
  const d = (iso: string) => formatDate(iso, df);
  const clamp = (iso: string) => (iso < sup.birthDate ? sup.birthDate : iso > input.summaryDate ? input.summaryDate : iso);
  const time = () => `${String(8 + Math.floor(r() * 9)).padStart(2, "0")}:${String(Math.floor(r() * 60)).padStart(2, "0")}`;
  const staff = (role: keyof typeof ROLE) => `${ROLE[role]} HP-${String(10000 + Math.floor(r() * 89999))}`;
  const sys = new Map(ex.systems.map((s) => [s.id, { ...s, idValue: systemIdFor(s.prefix, pid) }]));
  const patient = { pseudonym: pseudonymFor(pid), site: input.person.site };
  const source = (id: string, rows: string[]): CxSource => {
    const s = sys.get(id)!;
    return { system: id, name: s.name, idLabel: s.id_label, idValue: s.idValue, rows };
  };
  let seq = 0;
  const field = (f: Omit<CxField, "key">): CxField => ({ ...f, key: `f${++seq}` });

  const dx = [...input.diagnoses].sort((a, b) => a.date.localeCompare(b.date));
  const focus = dx.find((x) => x.focus) ?? dx[0];
  const dxOf = (e: PsEvent) => dx.find((x) => x.indication === e.indication);
  const meds = input.events.filter((e) => e.table === "drug_exposure" && !NOT_MEDICINES.test(e.concept));
  const procs = input.events.filter((e) => e.table === "procedure_occurrence");
  const route = (name: string) => ex.routes.find((x) => new RegExp(x.match, "i").test(name))!;
  const focusFirst = <T extends PsEvent>(list: T[]) => [...list].sort((a, b) => Number(b.indication === focus?.indication) - Number(a.indication === focus?.indication) || a.date.localeCompare(b.date));

  // ---- the inpatient stay (discharge report): around a procedure, else the start of treatment in hospital.
  const proc = focusFirst(procs)[0];
  const hospitalMed = focusFirst(meds.filter((m) => route(m.concept).route === "hospital"))[0];
  const los = ex.stay.min_days + Math.floor(r() * (ex.stay.max_days - ex.stay.min_days + 1));
  const stayFor = proc ?? hospitalMed;
  const admission = stayFor ? clamp(proc ? addDays(proc.date, -1) : stayFor.date) : null;
  const discharge = admission ? clamp(addDays(admission, los - 1)) : null;

  // ---- the prescription: a medicine taken at home, else a supportive medicine at discharge.
  const homeMed = focusFirst(meds.filter((m) => route(m.concept).route !== "hospital"))[0];
  const rx = homeMed
    ? (() => {
        const rt = route(homeMed.concept);
        return {
          name: `${homeMed.concept} (synthetic product)`,
          code: `SYN-MP-${homeMed.conceptId % 1000}`,
          conceptId: SYNTHETIC_PRODUCT_BASE + (homeMed.conceptId % 1000),
          form: rt.form,
          quantity: rt.quantity,
          date: clamp(homeMed.date),
          forDx: dxOf(homeMed)?.name ?? null,
          supportive: false,
        };
      })()
    : hospitalMed && dxOf(hospitalMed)?.area === "Oncology"
      ? {
          // Supports the treatment given in hospital: prescribed when that treatment starts.
          name: `${ex.supportive.name} (synthetic product)`,
          code: ex.supportive.code,
          conceptId: SYNTHETIC_PRODUCT_BASE + 901,
          form: ex.supportive.form,
          quantity: ex.supportive.quantity,
          date: clamp(hospitalMed.date),
          forDx: dxOf(hospitalMed)?.name ?? null,
          supportive: true,
        }
      : null;
  const rxDx = rx ? dx.find((v) => v.name === rx.forDx) : undefined;
  const rxId = rx ? `RX-${String((pid * 7919 + 17) % 1000000).padStart(6, "0")}` : "";
  const dispensed = rx ? clamp(addDays(rx.date, Math.floor(r() * 3))) : null;

  const common = (extra: string[] = []) => [
    "Issued in a structured form (illustrative)",
    ...extra,
    "Sent to the national contact point for digital health (simulated)",
    "Available to the patient through an access service (simulated)",
  ];
  const baseChecks = (dates: string[], fields: CxField[]): CxCheck[] => {
    const coded = fields.filter((f) => f.code);
    const authored = fields.filter((f) => f.author && f.at);
    return [
      { check: "Linked to one patient", status: "pass", note: `Every system's identifier matched to ${patient.pseudonym}` },
      {
        check: "Who registered it, and when",
        status: authored.length === fields.length ? "pass" : "flag",
        note: `${authored.length} of ${fields.length} items carry a health professional and a time`,
      },
      { check: "Coded", status: coded.length && coded.every((f) => f.code!.conceptId > 0) ? "pass" : "flag", note: `${coded.length} coded ${coded.length === 1 ? "item" : "items"}, local to synthetic standard codes` },
      {
        check: "Dates within the record",
        status: dates.every((x) => x >= sup.birthDate && x <= input.summaryDate) ? "pass" : "flag",
        note: "Nothing before birth or after the summary date",
      },
    ];
  };
  const none = (id: CategoryExample["id"], text: string): CategoryExample => ({ id, available: false, empty: text, patient, sources: [], groups: [], checks: [], exchange: [], dates: {} });

  // ---- e-prescription
  const ePrescription: CategoryExample = (() => {
    if (!rx) return none("e-prescription", "No medicine taken at home is recorded for this synthetic patient. Choose another indication.");
    const at = `${d(rx.date)} ${time()}`;
    const by = staff("prescriber");
    const f = [
      field({ label: "Medicine", value: rx.name, system: "prescribing", raw: `${rx.code} | ${rx.name.toUpperCase()}`, code: { local: rx.code, conceptId: rx.conceptId, name: rx.name }, author: by, at }),
      field({ label: "Form and quantity", value: `${rx.form}, ${rx.quantity}`, system: "prescribing", raw: `${rx.form} | ${rx.quantity}`, code: null, author: by, at }),
      field({ label: "Instructions", value: "As directed by the prescriber (no dose shown in this synthetic example)", system: "prescribing", raw: "SIG: as directed", code: null, author: by, at }),
      field({ label: "Reason", value: rx.forDx ?? "Not recorded", system: "ehr", raw: rx.forDx ?? "", code: null, author: by, at }),
      field({ label: "Prescription", value: `${rxId}, issued ${d(rx.date)}`, system: "prescribing", raw: `${rxId} | ${d(rx.date)}`, code: null, author: by, at }),
    ];
    return {
      id: "e-prescription",
      available: true,
      empty: null,
      patient,
      sources: [source("prescribing", [`${rxId} | ${rx.code} | ${rx.name.toUpperCase()} | ${rx.quantity || "-"} | ${d(rx.date)}`]), source("ehr", [`Medication order | ${rx.name} | ${d(rx.date)}`])],
      groups: [
        { heading: "Prescription", fields: f.slice(0, 3) },
        { heading: "Context", fields: f.slice(3) },
      ],
      checks: [
        ...baseChecks([rx.date], f),
        {
          check: rx.supportive ? "Supports a treatment given in hospital" : "Matches a medicine in the record",
          status: "pass",
          note: rx.supportive ? "The patient's other medicines are given in hospital, not dispensed by a pharmacy" : "The same medicine is in the EHR medication list",
        },
        { check: "Prescribed after the diagnosis it treats", status: !rxDx || rx.date >= rxDx.date ? "pass" : "flag", note: rxDx ? `${rxDx.name} diagnosed ${d(rxDx.date)}` : "No reason recorded" },
      ],
      exchange: common(),
      dates: { prescribed: rx.date },
    };
  })();

  // ---- e-dispensation
  const eDispensation: CategoryExample = (() => {
    if (!rx || !dispensed) return none("e-dispensation", "No e-prescription to dispense for this synthetic patient. Choose another indication.");
    const at = `${d(dispensed)} ${time()}`;
    const by = staff("pharmacist");
    const f = [
      field({ label: "Prescription it is based on", value: `${rxId}, issued ${d(rx.date)}`, system: "pharmacy", raw: `REF ${rxId}`, code: null, author: by, at }),
      field({ label: "Medicine supplied", value: rx.name, system: "pharmacy", raw: `${rx.code.replace("SYN-MP", "DISP")} | ${rx.name.toUpperCase()}`, code: { local: rx.code, conceptId: rx.conceptId, name: rx.name }, author: by, at }),
      field({ label: "Quantity", value: rx.quantity, system: "pharmacy", raw: rx.quantity, code: null, author: by, at }),
      field({ label: "Pharmacy and date", value: `Hospital pharmacy, ${input.person.site}, ${d(dispensed)}`, system: "pharmacy", raw: d(dispensed), code: null, author: by, at }),
    ];
    return {
      id: "e-dispensation",
      available: true,
      empty: null,
      patient,
      sources: [source("pharmacy", [`DISP | REF ${rxId} | ${rx.name.toUpperCase()} | ${rx.quantity} | ${d(dispensed)}`])],
      groups: [{ heading: "Dispensation", fields: f }],
      checks: [
        ...baseChecks([rx.date, dispensed], f),
        { check: "Dispensed on or after the prescription", status: dispensed >= rx.date ? "pass" : "flag", note: `Prescribed ${d(rx.date)}, dispensed ${d(dispensed)}` },
      ],
      exchange: common(["Linked back to the prescription it is based on"]),
      dates: { prescribed: rx.date, dispensed },
    };
  })();

  // ---- imaging: one study per diagnosis, at its staging date where there is one.
  const imaging: CategoryExample = (() => {
    // The chosen indication's study first, then one other diagnosis.
    const order = [...dx].sort((a, b) => Number(b.focus) - Number(a.focus) || a.date.localeCompare(b.date));
    const studies = order.slice(0, 2).map((v, i) => {
      const cfg = ex.imaging.by_indication[v.indication] ?? ex.imaging.default;
      const stage = input.events.find((e) => e.table === "measurement" && e.indication === v.indication && e.concept === "Tumour stage");
      const study = clamp(stage ? stage.date : addDays(v.date, 14));
      const report = clamp(addDays(study, Math.floor(r() * 3)));
      const sid = `${sys.get("pacs")!.prefix}-ST-${String((pid * 31 + i * 977) % 100000).padStart(5, "0")}`;
      const local = `RAD-${cfg.modality.replace(/[^A-Za-z]/g, "").slice(0, 4).toUpperCase()}`;
      const conceptId = SYNTHETIC_IMAGING_BASE + ([...`${cfg.modality}|${cfg.region}`].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) % 997, 7));
      return { v, cfg, stage, study, report, sid, local, conceptId, by: staff("radiologist"), at: `${d(report)} ${time()}` };
    });
    if (!studies.length) return none("imaging", "No imaging is recorded for this synthetic patient.");
    const groups: CxGroup[] = studies.map((s) => {
      const conclusion = s.stage ? `${s.cfg.purpose} for ${s.v.name.toLowerCase()}; stage recorded in the clinical record: ${s.stage.value}` : `${s.cfg.purpose} for ${s.v.name.toLowerCase()}; reported to the treating team`;
      return {
        heading: `${s.cfg.modality}, ${s.cfg.region.toLowerCase()}`,
        fields: [
          field({
            label: "Study",
            value: `${s.cfg.modality}, ${s.cfg.region.toLowerCase()}, ${d(s.study)}`,
            system: "pacs",
            raw: `${s.sid} | ${s.local} | ${d(s.study)}`,
            code: { local: s.local, conceptId: s.conceptId, name: `${s.cfg.modality}, ${s.cfg.region.toLowerCase()}` },
            author: s.by,
            at: s.at,
          }),
          field({ label: "Report conclusion", value: `${conclusion} (synthetic report)`, system: "pacs", raw: `"…${conclusion.toLowerCase()}…"`, code: null, author: s.by, at: s.at, fromText: true }),
          field({ label: "Images", value: `Referenced by study ${s.sid}; the images stay in the imaging system`, system: "pacs", raw: s.sid, code: null, author: s.by, at: s.at }),
        ],
      };
    });
    const fields = groups.flatMap((g) => g.fields);
    return {
      id: "imaging",
      available: true,
      empty: null,
      patient,
      sources: [source("pacs", studies.map((s) => `${s.sid} | ${s.cfg.modality.toUpperCase()} ${s.cfg.region.toUpperCase()} | ${d(s.study)} | REPORT ${d(s.report)}`))],
      groups,
      checks: [
        ...baseChecks(studies.flatMap((s) => [s.study, s.report]), fields),
        { check: "Report on or after its study", status: studies.every((s) => s.report >= s.study) ? "pass" : "flag", note: studies.map((s) => `${s.sid}: ${d(s.study)} to ${d(s.report)}`).join("; ") },
        { check: "Free-text conclusion confirmed", status: "pass", note: "Taken from the report text; the reporting radiologist signed it" },
      ],
      exchange: common(["Only the report and a reference to the images are sent; the images stay in the imaging system"]),
      dates: Object.fromEntries(studies.flatMap((s, i) => [[`study${i + 1}`, s.study], [`report${i + 1}`, s.report]])),
    };
  })();

  // ---- test results: laboratory results and the pathology report (histology) from the extract.
  const testResults: CategoryExample = (() => {
    const clinical = /^(Tumour stage|Tumour site|Lauren type)$/;
    const rows = input.events.filter((e) => e.table === "measurement" && !clinical.test(e.concept));
    if (!rows.length) return none("test-results", "No test results are recorded for this synthetic patient. Choose another indication.");
    const lab = rows.filter((e) => e.concept !== "Histology");
    const path = rows.filter((e) => e.concept === "Histology");
    const mk = (e: PsEvent, system: "lis" | "pathology") => {
      const local = `${system === "lis" ? "LAB" : "PAT"}-${e.conceptId % 1000}`;
      const by = staff(system === "lis" ? "lab" : "pathologist");
      const owner = dxOf(e);
      return field({
        label: e.concept,
        value: `${e.value}${owner && dx.length > 1 ? ` (${owner.name.toLowerCase()})` : ""}, ${d(e.date)}`,
        system,
        raw: `${local} | ${e.concept} | ${e.value} | ${d(e.date)}`,
        code: { local, conceptId: e.conceptId, name: e.concept },
        author: by,
        at: `${d(clamp(addDays(e.date, 1)))} ${time()}`,
        fromText: system === "pathology",
      });
    };
    const groups: CxGroup[] = [];
    if (lab.length) groups.push({ heading: "Laboratory results", fields: lab.map((e) => mk(e, "lis")) });
    if (path.length) groups.push({ heading: "Pathology report", fields: path.map((e) => mk(e, "pathology")) });
    const fields = groups.flatMap((g) => g.fields);
    const sources = [
      ...(lab.length ? [source("lis", lab.map((e) => `LAB-${e.conceptId % 1000} | ${e.concept} | ${e.value} | ${formatDate(e.date, "YYYYMMDD")}`))] : []),
      ...(path.length ? [source("pathology", path.map((e) => `"…histology: ${e.value.toLowerCase()}…" | ${d(e.date)}`))] : []),
    ];
    return {
      id: "test-results",
      available: true,
      empty: null,
      patient,
      sources,
      groups,
      checks: [
        ...baseChecks(rows.map((e) => e.date), fields),
        { check: "Every result validated", status: "pass", note: "Each result carries the specialist who validated it" },
        ...(path.length ? [{ check: "Free-text pathology report confirmed", status: "pass" as const, note: "Histology taken from the report text; the pathologist signed it" }] : []),
      ],
      exchange: common(),
      dates: Object.fromEntries(rows.map((e, i) => [`result${i + 1}`, e.date])),
    };
  })();

  // ---- discharge report
  const dischargeReport: CategoryExample = (() => {
    if (!stayFor || !admission || !discharge) return none("discharge-report", "No inpatient stay is recorded for this synthetic patient. Choose another indication.");
    const stayDx = dxOf(stayFor) ?? focus;
    const by = staff("physician");
    const at = `${d(discharge)} ${time()}`;
    const plans = sup.plans.filter((p) => p.date > discharge);
    const groups: CxGroup[] = [
      {
        heading: "Admission",
        fields: [
          field({ label: "Dates", value: `Admitted ${d(admission)}, discharged ${d(discharge)}`, system: "ehr", raw: `ADM ${d(admission)} | DIS ${d(discharge)}`, code: null, author: by, at }),
          field({ label: "Reason", value: stayDx.name, system: "ehr", raw: `${stayDx.icd.code} | ${stayDx.icd.text}`, code: { local: stayDx.icd.code, conceptId: stayDx.conceptId, name: stayDx.name }, author: by, at }),
        ],
      },
      {
        heading: "Treatment",
        fields: [
          field({
            label: proc ? "Procedure" : "Treatment started",
            value: `${stayFor.concept}, ${d(proc ? stayFor.date : admission)}`,
            system: "ehr",
            raw: `${proc ? "PROC" : "MED"}-${stayFor.conceptId % 1000} | ${stayFor.concept} | ${d(stayFor.date)}`,
            code: { local: `${proc ? "PROC" : "MED"}-${stayFor.conceptId % 1000}`, conceptId: stayFor.conceptId, name: stayFor.concept },
            author: by,
            at,
          }),
        ],
      },
      {
        heading: "Medicines at discharge",
        fields:
          rx && rx.date >= admission && rx.date <= discharge
            ? [field({ label: "Prescribed", value: `${rx.name}, prescription ${rxId}`, system: "prescribing", raw: `${rxId} | ${rx.code}`, code: { local: rx.code, conceptId: rx.conceptId, name: rx.name }, author: by, at })]
            : [field({ label: "Prescribed", value: "No new prescription at discharge", system: "ehr", raw: "-", code: null, author: by, at })],
      },
      {
        heading: "Follow-up",
        fields: plans.length
          ? plans.map((p) => field({ label: "Plan of care", value: `${p.name}, planned for ${d(p.date)}`, system: "ehr", raw: `${p.code} | ${d(p.date)}`, code: { local: p.code, conceptId: p.concept, name: p.name }, author: by, at }))
          : [field({ label: "Plan of care", value: "Follow-up with the treating team", system: "letters", raw: '"…follow-up with the treating team…"', code: null, author: by, at, fromText: true })],
      },
    ];
    const fields = groups.flatMap((g) => g.fields);
    return {
      id: "discharge-report",
      available: true,
      empty: null,
      patient,
      sources: [
        source("ehr", [`ADM ${d(admission)} | DIS ${d(discharge)} | ${stayDx.icd.code}`, `${proc ? "PROC" : "MED"}-${stayFor.conceptId % 1000} | ${stayFor.concept} | ${d(stayFor.date)}`]),
        source("letters", [`Discharge letter | ${d(discharge)} | "…admitted for ${stayDx.name.toLowerCase()}…"`]),
      ],
      groups,
      checks: [
        ...baseChecks([admission, discharge], fields),
        { check: "Discharge on or after admission", status: discharge >= admission ? "pass" : "flag", note: `${los} days, ${d(admission)} to ${d(discharge)}` },
        { check: "Medicines at discharge linked", status: "pass", note: rx && rx.date >= admission && rx.date <= discharge ? `To e-prescription ${rxId}` : "No new prescription at discharge" },
      ],
      exchange: common(),
      dates: { admission, discharge },
    };
  })();

  return { "e-prescription": ePrescription, "e-dispensation": eDispensation, imaging, "test-results": testResults, "discharge-report": dischargeReport };
}
