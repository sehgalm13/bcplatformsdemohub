import "server-only";
import { loadFeasibilitySample, loadHospitalQuestions } from "@demo-hub/content";
import { db } from "./db";
import { loadStudy } from "./feasibility";
import type { StudyType } from "./feasibility-model";
import { freezeItems, packMetrics } from "./feasibility-partner-model";
import { feasibilityTerms } from "./feasibility";
import type { PublicSnapshot } from "./feasibility-public-model";
import { draftReports } from "./feasibility-report";
import { withStandard, type QuestionSet } from "./hospital-questions-model";
import type { StudyRanking } from "./study-ranking-model";

/**
 * The fictional sample study (content/feasibility/sample-study.yaml), created on first use in every
 * database: a finished study, its first report on public data and its second with the answers, for training and demos. View-only.
 */
let building: Promise<void> | null = null;
export async function ensureSampleStudy(): Promise<void> {
  const there = await db.feasibilityStudy.findFirst({ where: { sample: true }, select: { id: true, runs: { select: { ranking: true } } } });
  if (there?.runs.some((r) => r.ranking)) return;
  // One from before a part existed is made anew: everything in it comes from the file.
  building ??= (there ? db.feasibilityStudy.deleteMany({ where: { id: there.id, sample: true } }).then(build) : build()).finally(() => {
    building = null;
  });
  return building;
}

const BY = "sample";

async function build() {
  const y = loadFeasibilitySample();
  const account = await db.account.upsert({ where: { name: y.study.customer }, update: {}, create: { name: y.study.customer, createdBy: BY } });
  const study = await db.feasibilityStudy.create({
    data: {
      accountId: account.id,
      title: y.study.title,
      protocolRef: y.study.protocol_ref,
      lead: y.study.lead,
      studyTypes: y.study.study_types,
      protocolText: y.study.protocol.trim(),
      protocolSource: "paste",
      condition: y.study.condition,
      countries: y.study.countries,
      sample: true,
      createdBy: BY,
    },
  });
  const ids = new Map<string, string>();
  let order = 1;
  for (const it of y.items) {
    const row = await db.feasibilityItem.create({
      data: {
        studyId: study.id,
        order: order++,
        kind: it.kind,
        arm: it.arm ?? "",
        wording: it.wording,
        domain: it.domain,
        codes: (it.codes ?? []).map((c) => ({ ...c, origin: "user" })),
        values: it.values ?? {},
        quote: it.quote,
        origin: "manual",
        confirmedBy: BY,
      },
    });
    ids.set(it.key, row.id);
  }
  const at = new Date().toISOString();
  const snapshot: PublicSnapshot = {
    ranAt: at,
    params: { condition: y.study.condition, countries: y.study.countries, since: 2016, sinceFrom: "Diagnosed 2016 to 2023" },
    registries: {
      studies: y.public.institutions.reduce((n, i) => n + i.studies, 0),
      shown: y.public.institutions.length,
      institutions: y.public.institutions.map((i) => ({ ...i, ror: null, latestStart: "", registries: ["CT.gov"], sponsors: ["Sample Sponsor (fictional)"] })),
      notes: [],
      sourceLines: ["Fictional trial registry records for the sample study: not live data."],
    },
    rwd: {
      cards: [],
      records: y.public.records.map((r) => ({
        key: `${r.source}:${r.id}`,
        source: r.source,
        sourceLabel: r.label,
        id: r.id,
        title: r.title,
        holder: r.holder,
        url: "",
        size: r.size,
        strong: true,
        matchLabel: "Names it",
        meta: { countries: r.countries, conditionMatch: "strong", dataModel: r.dataModel, genomic: r.genomic, linkage: r.linkage, periodFrom: r.from, periodTo: null, ageMin: null, ageMax: null, size: r.size },
      })),
      institutions: [],
      summary: { headline: "Sample public search: fictional records, for training and demos.", points: [] },
      sourceLines: ["Fictional catalogue records for the sample study: not live data."],
    },
    claims: [],
  };
  const places = new Map(y.public.hospitals.asked.map((a) => [a.key, a.rank]));
  const index = Object.fromEntries(y.public.studies.map((st) => [st.key, { title: st.title, observational: st.type.includes("observational"), type: st.type, start: st.start, sponsor: "Sample Sponsor (fictional)", links: [] }]));
  const ranking: StudyRanking = {
    at,
    by: "sample",
    of: y.public.institutions.length,
    recruiting: y.public.institutions.filter((i) => i.recruiting).length,
    studies: snapshot.registries.studies,
    compared: snapshot.registries.studies,
    recentFrom: new Date().getUTCFullYear() - 4,
    rows: [...snapshot.registries.institutions]
      .sort((a, b) => (places.get(a.key) ?? 99) - (places.get(b.key) ?? 99))
      .map((i, n) => ({ ...i, place: places.get(i.key) ?? n + 1, tied: 0, own: 0, names: [], why: y.public.studies.filter((st) => st.at.includes(i.key)).map((st) => ({ key: st.key, words: st.words, own: false })) })),
    index,
    notes: [],
    sourceLines: snapshot.registries.sourceLines,
  };
  const run = await db.feasibilityPublicRun.create({ data: { studyId: study.id, params: snapshot.params as object, snapshot: snapshot as unknown as object, ranking: ranking as unknown as object, ranBy: BY } });
  for (const key of y.public.candidates) {
    const rec = snapshot.rwd.records.find((r) => r.id === key);
    const inst = snapshot.registries.institutions.find((i) => i.key === key);
    if (!rec && !inst) continue;
    const { candidateFromInstitution, candidateFromRecord } = await import("./feasibility-public-model");
    const data = rec ? candidateFromRecord(rec, snapshot.rwd.sourceLines) : candidateFromInstitution(inst!, snapshot.registries.sourceLines);
    await db.feasibilityCandidate.create({
      data: { studyId: study.id, runId: run.id, key: rec ? rec.key : `inst:${inst!.key}`, name: data.title, source: rec ? rec.sourceLabel : "Trial registries", country: rec ? rec.meta.countries.join(", ") : inst!.country, data: data as object, fit: y.public.fit[key] ?? {}, addedBy: BY },
    });
  }
  await db.feasibilityStudy.update({ where: { id: study.id }, data: { publicAssessment: { ...y.public.assessment, by: BY, at } } });
  const v1 = await draftReports(study.id, 1, at);
  if (v1) await db.feasibilityReport.create({ data: { studyId: study.id, version: 1, kind: "public", customer: v1.customer as object, internal: v1.internal as object, issuedBy: BY } });


  // Then the hospitals, and two data partners, are asked and answer.
  const l = await loadStudy(study.id);
  const metrics = packMetrics(l!.items, y.study.study_types as StudyType[], feasibilityTerms().biomarker_words);
  await db.feasibilityPack.create({ data: { studyId: study.id, version: 1, items: freezeItems(l!.items) as object, metrics: metrics as object, createdBy: BY } });
  const h = y.public.hospitals;
  const own = h.questions.map((q) => ({ ...q, origin: "ai" as const }));
  const text = { about: h.about.trim(), criteria: h.criteria, questions: withStandard(loadHospitalQuestions(), "advanced non-small cell lung cancer", own), due: "" };
  const set: QuestionSet = { draft: text, versions: [{ ...text, n: 1, at, by: BY, pack: 1 }] };
  await db.feasibilityStudy.update({ where: { id: study.id }, data: { hospitalQuestions: set as object } });
  const metricKey = (k: string) => k.replace(/^(attr|ev|cmp|bm|fu):([a-z0-9]+)/, (_, kind: string, item: string) => `${kind}:${ids.get(item) ?? item}`);
  type Gave = { dataAsOf?: string; governance?: object[]; fit?: object; counts?: Record<string, number | "small"> };
  const gave = (x: Gave) => ({ governance: x.governance ?? [], fit: x.fit ?? {}, dataAsOf: x.dataAsOf ?? "", countSource: x.counts ? "Fictional counts for the sample study" : "" });
  const count = async (hospitalId: string, x: Gave) => {
    for (const [k, v] of Object.entries(x.counts ?? {})) {
      const metric = metricKey(k);
      if (metrics.some((m) => m.key === metric)) await db.feasibilityCount.create({ data: { hospitalId, metric, value: v === "small" ? null : v, small: v === "small", packVersion: 1, enteredBy: BY } });
    }
  };
  for (const a of h.asked) {
    const c = await db.feasibilityCandidate.findUnique({ where: { studyId_key: { studyId: study.id, key: `inst:${a.key}` } } });
    if (!c) continue;
    await db.feasibilityCandidate.update({ where: { id: c.id }, data: { data: { ...(c.data as object), rank: { place: a.rank, tied: 0, of: y.public.institutions.length, on: at.slice(0, 10) } } } });
    const asked = await db.feasibilityHospital.create({ data: { studyId: study.id, candidateId: c.id, status: a.status, version: 1, packVersion: 1, sentAt: new Date(at), answers: a.answers, reason: a.reason ?? "", addedBy: BY, ...gave(a) } });
    await count(asked.id, a);
  }
  for (const p of y.partners) {
    const partner = await db.dataPartner.upsert({
      where: { name: p.name },
      update: {},
      create: { name: p.name, country: p.country, setting: p.setting ?? "", dataModel: p.dataModel ?? "", dataPeriod: p.dataPeriod ?? "", createdBy: BY },
    });
    const asked = await db.feasibilityHospital.create({
      data: { studyId: study.id, partnerId: partner.id, status: p.status === "received" ? "answered" : p.status, version: 1, packVersion: 1, sentAt: new Date(at), reason: p.reason ?? "", addedBy: BY, ...gave(p) },
    });
    await count(asked.id, p);
  }
  await db.feasibilityStudy.update({ where: { id: study.id }, data: { partnerAssessment: { ...y.assessment, by: BY, at } } });
  const v2 = await draftReports(study.id, 2, at);
  if (v2) await db.feasibilityReport.create({ data: { studyId: study.id, version: 2, kind: "partners", customer: v2.customer as object, internal: v2.internal as object, issuedBy: BY } });
  await db.feasibilityLog.create({ data: { studyId: study.id, by: BY, action: "sample study created", detail: "from content/feasibility/sample-study.yaml" } });
}
