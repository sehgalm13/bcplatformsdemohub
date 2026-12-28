import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSiteEpidemiology } from "@demo-hub/content";
import { allWordsIn, collectionIcd, conditionIcd, diseaseNames, hasIcd, isShortForm, namedInWords, naming, shortestNames, spellings } from "../src/lib/disease-names";
import { ctgovCondition, ctgovNames, ctgovOwnWords, ctisNames, drksMatches, openalexSearch, parseSiteQuery, withNames, type CtStudy, type DrksRecord } from "../src/lib/site-intel-model";

test("a name is found in every usual spelling and word order", () => {
  for (const [name, text] of [
    ["Hodgkin's lymphoma", "Classical Hodgkin Lymphoma"],
    ["Hodgkin lymphoma", "Relapsed Hodgkin´s lymphoma"],
    ["Parkinson's disease", "GBA1-associated Parkinson’s Disease (PD)"],
    ["Crohn disease", "Crohns disease and ulcerative colitis"],
    ["chronic lymphocytic leukemia", "Chronische; chronic lymphocytic leukaemia"],
    ["chronic lymphocytic leukemia", "Relapsed CLL"],
    ["breast cancer", "Malignant neoplasm of breast"],
    ["type 1 diabetes", "Type 1 and Type 2 Diabetes Mellitus"],
    ["type 2 diabetes", "Synaptopathy in participants with type2 diabetes"],
    ["acute myeloid leukemia", "Leukemia, Myelogenous, Acute"],
    ["non-small cell lung cancer", "Carcinoma, Non-Small-Cell Lung"],
    ["non-small cell lung cancer", "Metastatic Non–Small Cell Lung Cancer"],
    ["non-small cell lung cancer", "non-smallcell lung cancer"],
    ["NASH", "Steatohepatitis, Nonalcoholic"],
    ["amyotrophic lateral sclerosis", "A fictional drug in patients with ALS"],
    ["post-traumatic stress disorder", "Posttraumatic Stress Disorder"],
    ["graft versus host disease", "Steroid-refractory acute graft vs. host disease"],
    ["graft versus host disease", "Prophylaxis of GvHD"],
    ["idiopathic thrombocytopenic purpura", "Purpura, Thrombocytopaenic, Idiopathic"],
    ["thrombotic thrombocytopenic purpura", "Acquired Thrombotic Thrombocytopenic Purpura"],
    ["pulmonary arterial hypertension", "Hypertension, Pulmonary Arterial"],
    ["pulmonary hypertension", "Pulmonary arterial hypertension (PAH)"],
    ["hypertension", "Arterial hypertension and pulmonary hypertension"],
    ["chronic kidney disease", "Anaemia of CKD"],
    ["chronic kidney disease", "Moderate Renal Impairment (CKD 3A)"],
    ["Alzheimer's disease", "Dementia of Alzheimer Type"],
    ["haemophilia A", "Hemophilia A and B"],
    ["haemophilia B", "Hemophilia A and B"],
    ["Hodgkin lymphoma", "Hodgkin and non-Hodgkin lymphoma"],
    ["melanoma", "Melanoma and nonmelanoma skin cancer"],
    ["breast cancer", "Non-metastatic breast cancer"],
  ])
    assert.equal(naming([name], text), "named", `${name} in ${text}`);
});

test("the opposite of a disease, or its other type, is not the disease", () => {
  for (const [name, text] of [
    ["small cell lung cancer", "Advanced NSCLC | Non-Small Cell Lung Cancer"],
    ["small cell lung cancer", "nonsmall-cell lung cancer"],
    ["small cell lung cancer", "RESECTED NON\uf02dSMALL CELL LUNG CANCER"],
    ["non-small cell lung cancer", "Limited-Stage Small-Cell Lung Cancer (LS-SCLC)"],
    ["Hodgkin's lymphoma", "B-cell Non Hodgkins Lymphoma (NHL)"],
    ["cystic fibrosis", "Non-cystic Fibrosis Bronchiectasis"],
    ["tuberculosis", "Non-tuberculous mycobacteria"],
    ["melanoma", "Resection of a Non Melanoma Skin Cancer"],
    ["epilepsy", "Psychogenic non-epilepsy seizures"],
    ["type 1 diabetes", "Phase 1 trial | Type 2 Diabetes Mellitus"],
    ["haemophilia A", "Severe Hemophilia B"],
    ["hypertension", "Pulmonary Arterial Hypertension"],
    ["hypertension", "Hypertension, Portal"],
  ])
    assert.equal(naming([name], text), "other", `${name} in ${text}`);
  assert.equal(naming(["hypertension", "high blood pressure"], "People with high blood pressure in the blood vessels from the heart to the lungs"), "other");
  // Words of the name that belong to different things, short forms with another meaning, another disease with the same last words.
  for (const [name, text] of [
    ["chronic kidney disease", "A fictional study of CKD-704 in healthy volunteers"],
    ["glioblastoma", "Fictional treatment of anti-GBM antibody disease"],
    ["immune thrombocytopenia", "The ITP block for minor surgery"],
    ["immune thrombocytopenic purpura", "Immune-mediated Thrombotic Thrombocytopenic Purpura"],
    ["heart failure", "Acute renal failure after surgery with a heart-lung machine"],
    ["colorectal cancer", "Movement patterns in hand motion (CRC EmpkinS)"],
    ["Parkinson disease", "Cervical Cancer | Programmed Cell Death-1 (PD1, PD-1)"],
    ["kidney failure", "Heart failure; Chronic kidney disease"],
  ])
    assert.equal(naming([name], text.replace(";", " |")), "unnamed", `${name} in ${text}`);
});

test("a bare list of words is matched word by word, in any spelling", () => {
  assert.ok(allWordsIn("Crohn's disease", "disease crohn patients"));
  assert.ok(allWordsIn("anaemia", "iron anemia"));
  assert.ok(allWordsIn("pulmonary hypertension", "artery hypertension lung pulmonary") && allWordsIn("hypertension", "hypertension pulmonary"));
  assert.ok(!allWordsIn("lung cancer", "lung function"));
  assert.deepEqual(conditionIcd("Hodgkin's lymphoma"), ["C81"]);
  assert.deepEqual(conditionIcd("non-Hodgkin lymphoma"), []);
  assert.deepEqual(conditionIcd("small cell lung cancer"), []);
  // A block of categories is not one of them.
  assert.ok(hasIcd(["C81.1"], ["C81"]) && hasIcd(["C81"], ["C81"]) && hasIcd(["C90.00"], ["C90.0"]));
  assert.ok(!hasIcd(["C81-C96"], ["C81"]) && !hasIcd(["C90.1"], ["C90.0"]) && !hasIcd(["G12.8"], conditionIcd("amyotrophic lateral sclerosis")));
  assert.ok(spellings("Crohn's disease").includes("Crohn disease"));
});

test("a trial counts when its own words name the disease", () => {
  const trial = (briefTitle: string, conditions: string[], keywords: string[] = []): CtStudy => ({ protocolSection: { identificationModule: { nctId: "NCT90000099", briefTitle }, conditionsModule: { conditions, keywords } } });
  assert.ok(ctgovNames(trial("Fictional trial", ["Small Cell Lung Cancer"]), "small cell lung cancer", true));
  assert.ok(!ctgovNames(trial("Fictional trial", ["Non-small Cell Lung Cancer"]), "small cell lung cancer", true));
  // Found only through headings a program assigned.
  assert.ok(!ctgovNames(trial("Fictional cancer trial", ["Cervical Cancer"], ["PD-1"]), "Parkinson's disease", false));
  // A synonym the registry knows, in the trial's own words.
  assert.ok(ctgovNames(trial("Fictional trial", ["Mucoviscidosis"]), "cystic fibrosis", true));
  assert.equal(ctgovCondition("asthma"), "asthma");
  assert.equal(ctgovCondition("Crohn's disease"), "(Crohn's disease) OR (Crohn disease) OR (Crohns disease)");
  assert.equal(ctgovCondition('"heart failure" AND diabetes'), '"heart failure" AND diabetes');
  assert.equal(ctgovOwnWords("a OR b"), null);
  assert.ok(ctisNames({ ctNumber: "x", ctTitle: "Fictional", conditions: "Parkinson’s Disease" }, "Parkinson disease"));
  assert.ok(!ctisNames({ ctNumber: "x", ctTitle: "Fictional", conditions: "Non-Hodgkin lymphoma" }, "Hodgkin lymphoma"));
  assert.ok(ctisNames({ ctNumber: "x", ctTitle: "Fictional" }, "Hodgkin lymphoma"));
  assert.ok(ctisNames({ ctNumber: "x", ctTitle: "Fictional", conditions: "Cardiomyopathy despite treatment for heart\nfailure" }, "heart failure"));
});

test("every name of a disease gives the same names, the full one first", () => {
  const groups = loadSiteEpidemiology().title_names;
  const all = (typed: string) => diseaseNames(typed, groups);
  const same = (...typed: string[]) => typed.forEach((t) => assert.deepEqual(all(t), all(typed[0]), t));
  same("FNAIT", "fnait", "fetal and neonatal alloimmune thrombocytopenia", "Foetal and neonatal alloimmune thrombocytopaenia", "neonatal alloimmune thrombocytopenia");
  assert.equal(all("FNAIT")[0], "fetal and neonatal alloimmune thrombocytopenia");
  same("ALS", "als", "amyotrophic lateral sclerosis", "Amyotrophic Lateral Sclerosis");
  assert.deepEqual(all("ALS"), ["amyotrophic lateral sclerosis", "ALS"]);
  same("NSCLC", "non-small cell lung cancer", "non small cell lung cancer");
  same("COPD", "chronic obstructive pulmonary disease");
  same("GVHD", "graft versus host disease");
  same("CKD", "chronic kidney disease");
  // Understood when typed, but no name to look for: CRC is also a research centre.
  assert.deepEqual(all("CRC"), all("colorectal cancer"));
  assert.ok(!all("CRC").includes("CRC"));
  assert.deepEqual(all("ITP"), all("immune thrombocytopenia"));
  // A narrower disease stays narrower, and one without other names stands alone.
  assert.deepEqual(all("chronic hepatitis B"), ["chronic hepatitis B"]);
  assert.deepEqual(all("Example syndrome"), ["Example syndrome"]);
  // Every name of every group leads to its group, with a full name first.
  for (const g of groups) for (const n of g) assert.deepEqual(all(n), all(g[0]), n);
  for (const g of groups) assert.ok(!isShortForm(all(g[0])[0]), g[0]);
  assert.deepEqual(shortestNames(["type 2 diabetes", "type 2 diabetes mellitus", "T2DM"]), ["type 2 diabetes", "T2DM"]);
});

test("the registries are asked for all names; synonyms only for the full one", () => {
  const groups = loadSiteEpidemiology().title_names;
  const q = withNames(parseSiteQuery({ condition: "FNAIT", countries: "Germany" })!, groups);
  assert.match(ctgovCondition(q.names!), /^\(fetal and neonatal alloimmune thrombocytopenia\) OR .*\(neonatal alloimmune thrombocytopenia\).*\(FNAIT\)/);
  assert.match(ctgovOwnWords(q.names!)!, /^\(.*"fetal and neonatal .*\) AND \(.*\)$/);
  assert.ok(!/FNAIT/.test(ctgovOwnWords(q.names!)!));
  assert.deepEqual(withNames(parseSiteQuery({ condition: "asthma (severe)" })!, groups).names, ["asthma (severe)"]);
  // The German word "als" is not the disease.
  const drks = (title: string): DrksRecord => ({ id: "DRKS90000099", title, open: true, type: "OBSERVATIONAL", phase: "", status: "Recruiting ongoing", start: "2025-01-01", sponsor: "", icd: [], conditions: "", countries: ["DE"], sites: [] }) as unknown as DrksRecord;
  const als = withNames(parseSiteQuery({ condition: "ALS", countries: "Germany" })!, groups);
  assert.ok(drksMatches(drks("Fictional study of ALS"), als) && !drksMatches(drks("Musik als Therapie bei Schmerzen"), als));
  assert.equal(openalexSearch(als.names!), openalexSearch("amyotrophic lateral sclerosis"));
  assert.match(openalexSearch(q.names!), /^\("neonatal alloimmune thrombocytopenia" OR "fetal alloimmune .*"\) AND /);
});

test("a list of words names a disease only when its words stand together", () => {
  assert.ok(namedInWords(["kidney cancer", "renal cancer"], "Patients with metastatic renal cell carcinoma"));
  assert.ok(!namedInWords(["kidney cancer", "renal cancer"], "Heart failure renal disease excluded active cancer"));
  // Apart, they are a weak match only.
  assert.ok(allWordsIn(["kidney cancer", "renal cancer"], "Heart failure renal disease excluded active cancer"));
  assert.ok(namedInWords(["systemic lupus erythematosus"], "Adults with SLE") && allWordsIn("SLE", "Adults with systemic lupus erythematosus"));
  assert.ok(!allWordsIn(["type 1 diabetes"], "Asthma in children"));
  assert.deepEqual(collectionIcd(["renal cancer"]), ["C64"]);
  assert.deepEqual(collectionIcd(["lung cancer"]), ["C34"]);
});
