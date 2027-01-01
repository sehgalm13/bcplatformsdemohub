import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { loadHospitalQuestions } from "@demo-hub/content";
import { hospitalsCsv } from "../src/lib/hospital-csv";
import { hospitalEmail } from "../src/lib/hospital-email";
import {
  addAmounts, amountWords, answerFigures, answersFrom, approvedAsIs, asAnswer, queryProblems, byRank, checkWritten, editedText, medicinesNamed, names, parseAmount, parseYesNo, plainText, readReply, rewritten, sameText, studyCodes, textProblems, withStandard,
  type AskedHospital, type HospitalText, type QuestionSet,
} from "../src/lib/hospital-questions-model";
import { zipStore } from "../src/lib/zip-store";

const std = loadHospitalQuestions();
const item = (wording: string, kind = "inclusion", quote = wording) => ({ kind: kind as "inclusion", wording, quote, window: "", values: {} });
const items = [item("Adults with fictional disease, aged 18 or older"), item("Marker X above 20 units"), item("Another cancer", "exclusion")];
const secret = { names: ["Fictional Pharma", "FICTIVE-3", "FICTIVE"] };
let n = 0;
const id = () => `q${++n}`;
const text = (): HospitalText => plainText(std, items, "fictional disease", ["Germany", "Italy"]);

test("without Claude the standard questions and the criteria in their own words stand", () => {
  const t = text();
  assert.match(t.about, /fictional disease is feasible in Germany and Italy\.$/);
  assert.deepEqual(t.criteria, ["Adults with fictional disease, aged 18 or older", "Marker X above 20 units", "Not: Another cancer"]);
  assert.equal(t.questions.length, std.before.length + std.after.length);
  assert.match(t.questions[0].text, /patients with fictional disease/);
});

test("what Claude writes is left out when a number, a name or its criterion is not right", () => {
  const raw = {
    about: "We follow adults with fictional disease. Fictional Pharma pays for it. Patients are followed for 99 weeks.",
    criteria: ["Adults, 18 or older", "Marker X above 25 units", "Not: another cancer"],
    questions: [
      { text: "Is marker X measured in routine?", short: "Marker X", answer: "yesno" as const, items: [2] },
      { text: "Do you know study FICTIVE-3?", short: "Known", answer: "yesno" as const, items: [2] },
      { text: "Is the coffee good?", short: "Coffee", answer: "yesno" as const, items: [] },
      { text: "Is the coffee good at 30 degrees?", short: "Coffee", answer: "yesno" as const, items: [1] },
      { text: "Would your hospital be interested in taking part?", short: "Interest", answer: "yesno" as const, items: [1] },
      { text: "Write to a@b.example, will you?", short: "Mail", answer: "text" as const, items: [1] },
    ],
  };
  const c = checkWritten(raw, items, "fictional disease", secret, withStandard(std, "fictional disease", []), id);
  assert.equal(c.about, "We follow adults with fictional disease.");
  assert.deepEqual(c.criteria, ["Adults, 18 or older", "Not: another cancer"]);
  assert.deepEqual(c.questions.map((q) => [q.text, q.items[0]]), [["Is marker X measured in routine?", "Marker X above 20 units"]]);
  assert.equal(c.dropped.length, 8);
  const t = rewritten(text(), [], c);
  assert.deepEqual(t.questions.slice(1, 4).map((q) => q.id), ["eligible", c.questions[0].id, "competing"]);
  // Written again: a question somebody reworded stays, Claude's other ones are replaced.
  const edited = editedText({ ...t, questions: t.questions.map((q) => (q.origin === "ai" ? { ...q, text: "Is marker X measured for everybody?" } : q)) }, t, id);
  assert.equal(edited.questions[2].origin, "user");
  assert.equal(edited.questions[0].origin, "standard");
  const again = rewritten(edited, [], { ...c, questions: [{ ...c.questions[0], id: "new", text: "Another one?" }] });
  assert.deepEqual(again.questions.filter((q) => q.origin !== "standard").map((q) => q.text).sort(), ["Another one?", "Is marker X measured for everybody?"]);
});

test("a study's codes are found in its reference and title, a test's name in the criteria is none", () => {
  assert.deepEqual(studyCodes("FICTIVE-3, synopsis v1.0", "PD-L1 high lung cancer", "PD-L1 high"), ["FICTIVE-3", "FICTIVE"]);
  assert.equal(names("with Fictional Pharma.", "fictional pharma"), true);
  assert.equal(names("fictional pharmacy", "fictional pharma"), false);
});

test("a text that names the customer, or is not complete, cannot be approved", () => {
  const ok = text();
  assert.deepEqual(textProblems(ok, secret, "2027-01-01"), []);
  const bad = { ...ok, about: "x", criteria: [], questions: [...ok.questions, { ...ok.questions[0], id: "z", text: "Do you know Fictional Pharma?" }], due: "2026-12-31" };
  const p = textProblems(bad, secret, "2027-01-01").join("\n");
  for (const w of [/what the study is about/, /main criteria/, /date for the answers/, /names "Fictional Pharma"/]) assert.match(p, w);
  assert.deepEqual(medicinesNamed({ ...ok, about: "Patients on fictimab or a fictional inhibitor." }, ["fictimab", "otherab", "fictional inhibitor"]), ["fictimab"]);
  assert.equal(sameText(ok, { ...ok, due: "2027-02-01" }), false);
});

test("numbers of patients as people write them", () => {
  const w = (s: string) => { const a = parseAmount(s); return a && amountWords(a); };
  for (const [given, want] of [["25-30", "25 to 30"], ["about 40 patients", "40"], ["<10", "0 to 9"], ["1,200", "1,200"], ["1.200 pro Jahr", "1,200"], ["more than 20", "at least 20"], ["50+", "at least 50"], ["up to 10", "0 to 10"], ["In 2025 we saw 40", "40"], ["none", "0"], ["2,5", "2.5"], ["100 to 1 000", "100 to 1,000"], ["between 3 and 5", "3 to 5"]] as const) assert.equal(w(given), want, given);
  for (const none of ["3 per month", "40%", "in 2025", "we do not know", "a lot"]) assert.equal(w(none), null, none);
  assert.equal(amountWords(addAmounts([{ low: 25, high: 30 }, { low: 12, high: 12 }])), "37 to 42");
  assert.equal(amountWords(addAmounts([{ low: 25, high: null }, { low: 12, high: 12 }])), "at least 37");
  assert.deepEqual(["Yes, weekly", "Nein", "Partly: two wards", "not yet", "Noted"].map(parseYesNo), ["yes", "no", "partly", "", ""]);
  assert.deepEqual(asAnswer({ answer: "yesno" }, "Yes, since 2017."), { value: "yes", text: "since 2017." });
  assert.deepEqual(asAnswer({ answer: "yesno" }, "In part, two wards"), { value: "partly", text: "two wards" });
  assert.deepEqual(asAnswer({ answer: "number" }, "25 - 30"), { value: "25 to 30", text: "" });
  assert.deepEqual(asAnswer({ answer: "number" }, "Around 1,200 patients per year."), { value: "1,200", text: "" });
  assert.deepEqual(asAnswer({ answer: "number" }, "about 40, two clinics"), { value: "40", text: "about 40, two clinics" });
});

test("a reply is taken apart: answers under the questions, above them, quoted or not, without the signature", () => {
  const t = text();
  const mail = hospitalEmail({ hospital: "Example Hospital", condition: "fictional disease", text: t });
  const filled = ["about 240", "25 to 30\nTwo clinics together.", "no", "Partly, from autumn", "Ethics committee, 8 to 10 weeks", "Yes"];
  let i = 0;
  const under = mail.text.replace(/Your answer:/g, () => `Your answer: ${filled[i++]}`);
  const want = (a: ReturnType<typeof readReply>) => t.questions.map((q) => [a[q.id]?.value, a[q.id]?.text]);
  const all = [["240", ""], ["25 to 30", "25 to 30 Two clinics together."], ["no", ""], ["partly", "from autumn"], ["", "Ethics committee, 8 to 10 weeks"], ["yes", ""]];
  const signed = `${under}\nKind regards\nErika Muster\nerika@example.org\n+49 30 1234567`;
  assert.deepEqual(want(readReply(signed, t.questions)).slice(0, 5), all.slice(0, 5));
  assert.equal(JSON.stringify(readReply(signed, t.questions)).includes("Muster"), false);
  const quoted = `Dear all,\nsee below.\n\nFrom: BC Platforms\nSent: Monday\n\n${under.split("\n").map((l) => `> ${l}`).join("\n")}`;
  assert.deepEqual(want(readReply(quoted, t.questions)).slice(0, 5), all.slice(0, 5));
  const above = `${filled.map((f, k) => `${k + 1}) ${f}`).join("\n")}\n\nBest regards,\nErika Muster\n\nFrom: BC Platforms\nSent: Monday\n${mail.text}`;
  assert.deepEqual(want(readReply(above, t.questions)), all);
  assert.deepEqual(readReply("Sorry, we cannot take part.", t.questions), {});
});

test("the last answer does not take the email's closing words with it", () => {
  const t = text();
  const r = readReply(hospitalEmail({ hospital: "", condition: "fictional disease", text: t }).text.replace(/Your answer:/g, "Your answer: Yes"), t.questions);
  assert.deepEqual(r.interest, { value: "yes", text: "" });
});

test("the email holds the approved text and nothing else", () => {
  const t = { ...text(), due: "2027-02-15" };
  const m = hospitalEmail({ hospital: "Example <Hospital>", condition: "fictional disease", text: t });
  assert.match(m.html, /Dear colleagues at Example &lt;Hospital&gt;,/);
  for (const part of [m.html, m.text]) for (const w of [/by 15 February 2027/, /Main criteria/, /1\. About how many/, /do not send any details of patients/, /confidential/]) assert.match(part, w);
  assert.equal((m.text.match(/Your answer:/g) ?? []).length, t.questions.length);
});

const row = (x: Partial<AskedHospital>): AskedHospital => ({ id: "h", name: "Example Hospital", city: "Town", country: "Germany", rank: null, ror: "", status: "answered", version: 1, sentOn: "2027-01-02", answers: {}, notes: "", ...x });
test("figures and the file: estimates together, nobody without one counted, rewording said", () => {
  const t = text();
  const set: QuestionSet = { draft: t, versions: [{ ...t, n: 1, at: "", by: "" }, { ...t, n: 2, at: "", by: "", questions: t.questions.map((q) => (q.id === "team" ? { ...q, text: "Is there a team?" } : q)) }] };
  const rows = [
    row({ answers: { eligible: { value: "25 to 30", text: "" }, interest: { value: "yes", text: "" }, team: { value: "yes", text: "=SUM(1)" } } }),
    row({ answers: { eligible: { value: "12", text: "" }, interest: { value: "no", text: "" } } }),
    row({ status: "sent" }),
    row({ status: "declined", answers: { eligible: { value: "500", text: "" } } }),
    row({ status: "not_sent", version: null }),
  ];
  const f = answerFigures(rows, () => "2027-01-10", "2027-01-11");
  assert.deepEqual([f.asked, f.answered, f.declined, f.overdue, f.interested], [4, 2, 1, 1, 1]);
  assert.deepEqual(f.eligible, { low: 37, high: 42, hospitals: 2 });
  assert.equal(answerFigures([row({ status: "answered", answers: {} })], () => "", "").interested, null, "nobody said: not none");
  const ranked = [3, 1, 2].map((at) => row({ id: `r${at}`, rank: { place: at === 1 ? 1 : 2, tied: 1, of: 3, on: "", at } })).sort(byRank);
  assert.deepEqual(ranked.map((r) => r.id), ["r1", "r2", "r3"]);
  const csv = hospitalsCsv("Study", set, rows, "2027-01-11");
  assert.match(csv, /^# Internal/);
  assert.match(csv, /Yes\. =SUM\(1\) \[asked in other words\]/);
  const got = answersFrom((k) => ({ v_eligible: "many", v_interest: "maybe", t_approvals: " Ethics " })[k] ?? "", t.questions);
  assert.deepEqual(got.answers, { eligible: { value: "many", text: "" }, approvals: { value: "", text: "Ethics" } });
  assert.match(got.problems[0], /"many" is no number/);
});

test("the zip of drafts opens", () => {
  const f = path.join(mkdtempSync(path.join(tmpdir(), "zip-")), "a.zip");
  writeFileSync(f, zipStore([{ name: "Klinikum Köln.eml", data: "ä" }, { name: "b.eml", data: "two" }]));
  const out = execFileSync("python3", ["-I", "-c", "import sys,zipfile,json;z=zipfile.ZipFile(sys.argv[1]);print(z.testzip(), json.dumps([[n,z.read(n).decode()] for n in z.namelist()]))", f]).toString();
  assert.equal(out.trim(), 'None [["Klinikum K\\u00f6ln.eml", "\\u00e4"], ["b.eml", "two"]]');
});

test("the queries wait for settled criteria and checked codes, and name nobody", () => {
  const it = (over: object) => ({ id: "i1", order: 1, arm: "", domain: "condition", codes: [], notes: "", origin: "ai", decision: "", ...items[0], ...over }) as unknown as Parameters<typeof queryProblems>[0][number];
  assert.deepEqual(queryProblems([it({ codes: [{ system: "ICD-10", code: "C34", origin: "checked" }] })], 0, secret), []);
  const all = queryProblems([it({ codes: [{ system: "ICD-10", code: "C34", origin: "ai" }, { system: "ICD-10", code: "C35", origin: "ai" }] }), it({ id: "i2", wording: "Treated in FICTIVE-3" })], 1, secret);
  assert.deepEqual(all.map((p) => [p.view, p.item]), [["decisions", undefined], ["codes", undefined], ["all", "i2"]]);
  assert.match(all[0].text, /^1 thing is still to settle/);
  assert.match(all[1].text, /^2 codes/);
  assert.match(all[2].text, /names "FICTIVE-3"/);
});

test("what was approved stands until the text, the queries or whether they are sent changes", () => {
  const t = text();
  const set = (over: object, version: object): QuestionSet => ({ draft: t, versions: [{ ...t, n: 1, at: "", by: "", ...version }], ...over });
  assert.ok(approvedAsIs(set({}, { pack: 2 }), 2));
  assert.ok(!approvedAsIs(set({}, { pack: 1 }), 2), "the criteria changed, so the queries did");
  assert.ok(!approvedAsIs(set({}, { pack: 1 }), null));
  assert.ok(!approvedAsIs(set({}, {}), 2), "approved without the queries");
  assert.ok(approvedAsIs(set({ noQueries: true }, {}), 2));
  assert.ok(!approvedAsIs(set({ noQueries: true }, { pack: 2 }), 2));
  assert.ok(!approvedAsIs({ draft: t, versions: [] }, 2));
  assert.ok(!approvedAsIs(null, null));
});

test("the email says what the attached file is for, only when there is one, and who gets the answers", () => {
  const mail = (counts?: number) => hospitalEmail({ hospital: "", condition: "fictional disease", text: text(), counts });
  assert.match(mail(28).text, /attached Excel file: it lists 28 counts/);
  assert.match(mail(28).text, /<10 for any count from 1 to 9/);
  assert.match(mail(28).html, /&lt;10/);
  assert.doesNotMatch(mail().text, /attached/);
  assert.match(mail().text, /share your hospital's answers with the company that plans the study/);
});
