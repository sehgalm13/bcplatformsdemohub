import assert from "node:assert/strict";
import { test } from "node:test";
import { allWordsIn, conditionIcd, hasIcd, naming, spellings } from "../src/lib/disease-names";
import { ctgovCondition, ctgovNames, ctgovOwnWords, ctisNames, type CtStudy } from "../src/lib/site-intel-model";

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
  ])
    assert.equal(naming([name], text), "other", `${name} in ${text}`);
  // Words of the name that belong to different things.
  for (const [name, text] of [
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
});
