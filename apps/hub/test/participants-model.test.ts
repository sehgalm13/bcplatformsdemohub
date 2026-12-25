import assert from "node:assert/strict";
import { test } from "node:test";
import { abstractParts, numberOf, peopleIn, shortForms } from "../src/lib/participants-model";

const n = (...text: string[]) => peopleIn("", text)?.counts ?? null;

test("numbers in figures and words", () => {
  assert.equal(numberOf("1,234"), 1234);
  assert.equal(numberOf("35 583"), 35583);
  assert.equal(numberOf("Sixty-five"), 65);
  assert.equal(numberOf("one hundred and sixty-one"), 161);
  assert.equal(numberOf("thirty seven thousand and nine hundred and thirty eight"), 37938);
});

test("the people of a study, in the wordings abstracts use", () => {
  assert.deepEqual(n("A total of 398 patients (60% with severe disease) were included."), [398]);
  assert.deepEqual(n("We retrospectively analysed data of 550 patients with fictional disease."), [550]);
  assert.deepEqual(n("Sixty-five consecutive patients treated at our centre were retrospectively analyzed."), [65]);
  assert.deepEqual(n("In our study population of 342 NSCLC patients, survival was 6.8 months."), [342]);
  assert.deepEqual(n("One hundred and sixty-one children of 139 mothers were included."), [161]);
  assert.deepEqual(n("Participants (n = 577, 81% women) were randomised to two groups."), [577]);
  assert.deepEqual(n("We recruited 14 participants (50% women, 100% White)."), [14]);
  // Years are no second group; parts that add up confirm the whole.
  assert.deepEqual(n("We reviewed the charts of 66 patients with lupus between 2004 and 2013 in France."), [66]);
  assert.deepEqual(n("Our study included 85 patients, 54 men (63.5%) and 31 women (36.5%), with psoriasis."), [85]);
  assert.deepEqual(n("In total, 325 patients were included: 234 (72%) plantar, 69 (21%) subungual and 22 (7%) palmar."), [325]);
  assert.deepEqual(n("Of 5205 patients treated since 1991, those with follow-up were studied. A total of 865 patients were included."), [865]);
  assert.deepEqual(n("We analyzed CD36 expression in 1250 blood donors of diverse ancestry."), [1250]);
  assert.deepEqual(n("The randomized phase 3 FICTION study (N=929) compared two treatments."), [929]);
  assert.deepEqual(n("From 1 May 2019 to 24 September, 2019, 328 patients were included."), [328]);
  assert.deepEqual(peopleIn("Outcomes in 181 people with a fictional disease", ["We report outcomes."])?.counts, [181]);
});

test("groups counted side by side are both given, never added up; healthy controls are left out", () => {
  assert.deepEqual(n("A total of 627 CD and 546 UC patients were enrolled."), [627, 546]);
  assert.deepEqual(n("In all, 328 patients with Crohn's disease (CD) and 150 patients with ulcerative colitis (UC) were included in the study."), [328, 150]);
  assert.deepEqual(n("A total of 6,580 patients were included in the first group, and 11,878 in the second group."), [6580, 11878]);
  assert.deepEqual(n("A total of 353 patients were assigned to receive nivolumab and 356 to receive placebo."), [353, 356]);
  assert.deepEqual(n("Four subjects received 0.09 mg SC ABCD212, five received 0.29 mg SC ABCD212, and two received placebo."), [4, 5, 2]);
  assert.deepEqual(n("Ninety-three patients for one comparison, and forty-two patients for the other were enrolled."), [93, 42]);
  assert.deepEqual(n("16 PD, 11 PDD and 16 DLB patients were recruited."), [16, 11, 16]);
  assert.deepEqual(n("We enrolled 71 patients and 32 age-matched healthy controls."), [71]);
  assert.deepEqual(n("Patients with a (n = 204) and patients with b (n = 78) were included."), [204, 78]);
  assert.deepEqual(n("55 patients were enrolled, including 21 men and 34 women."), [55]);
});

test("a part of the study is not taken for the study", () => {
  assert.deepEqual(n("Of 503 patients enrolled in the trial, 165 with suitable data were included in this analysis."), [165]);
  assert.deepEqual(n("We included 300 patients. Relapse was found in 45 patients (15%)."), [300]);
  assert.deepEqual(n("Biopsies were obtained from 108 individuals. Expression was then studied in 22 individuals."), [108]);
  for (const text of [
    "Seven of 31 patients (22.6%) stopped treatment.",
    "Second tumours were diagnosed in 6,396 men.",
    "487 patients were enrolled in the first trial; 473 patients were enrolled in the second.",
    "Each group included 492 participants.",
    "The test was developed in 273 patients and externally validated in 58 patients.",
  ])
    assert.equal(n(text), null, text);
});

test("numbers that are not the study's people are left alone", () => {
  for (const text of [
    "The disease affects about one in 100 people.",
    "Recruiting 728 patients would yield 90% power.",
    "We aim to recruit 108 participants.",
    "N = 158 patients were assessed for eligibility.",
    "A sample size of 492 children was calculated.",
    "Eighty patients were invited to participate.",
    "In a previous study, 200 patients were included.",
    "About 1485 patients were analysed.",
    "They were followed for 1116 patient-years.",
    "Patients received 50 mg for 12 weeks.",
    "",
  ])
    assert.equal(n(text), null, text);
});

test("the words around the number are kept, not the abstract", () => {
  const said = peopleIn("", [`Neverfirst sentence. ${"Long words before ".repeat(12)} we included 240 patients with a fictional disease ${"and long words after ".repeat(12)}. Neverlast sentence.`])!.said;
  assert.match(said, /included 240 patients/);
  assert.doesNotMatch(said, /Neverfirst|Neverlast/);
  assert.ok(said.length < 300);
});

test("sections about others' work are not read; labels glued to a word do not hide it", () => {
  assert.deepEqual(abstractParts('<AbstractText Label="BACKGROUND">Old: 900 patients were included.</AbstractText><AbstractText Label="RESULTS">We included 12 patients.</AbstractText>'), ["We included 12 patients."]);
  assert.deepEqual(n("MethodsThirty-eight adults completed the questionnaire."), [38]);
});

test("reading is quick whatever the text looks like (it once hung on nested lists)", () => {
  const start = performance.now();
  for (const text of ["12 a b c d e f g h i j k l m n o p q r s t u v w x y z, ".repeat(25), "We studied (a (b (c ".repeat(60), "5 patients and ".repeat(90), "n = 5 (".repeat(150)]) n(text);
  assert.ok(performance.now() - start < 1000, `${performance.now() - start} ms`);
});

test("short forms a paper gives for its people count as people; those of a disease do not", () => {
  assert.deepEqual(shortForms("symptoms; in women and girls (W&Gs), bleeding is common"), ["W&G"]);
  assert.deepEqual(shortForms("people with Huntington's disease (PwHD) and people with MS (pwMS)"), ["PwHD", "pwMS"]);
  assert.deepEqual(shortForms("patients with ulcerative colitis (UC), patients with pulmonary hypertension (PH), adults with severe asthma (SA)"), []);
  const found = peopleIn("Outcomes in Women and Girls", ["Data regarding 38 W&Gs with a fictional disorder were analysed from a registry."], "In women and girls (W&Gs), bleeding is common. Data regarding 38 W&Gs with a fictional disorder were analysed from a registry.");
  assert.deepEqual(found, { counts: [38], said: "Data regarding 38 W&Gs with a fictional disorder were analysed from a registry." });
  assert.deepEqual(peopleIn("", ["We compared people with HD (PwHD). In all, 72 PwHD were included."])?.counts, [72]);
});
