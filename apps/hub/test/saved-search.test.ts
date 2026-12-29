import assert from "node:assert/strict";
import { test } from "node:test";
import { darkCellTexts } from "./dark-cells";
import type { DiseaseOverviewAnswer } from "../src/lib/disease-overview";
import { CONFIDENTIAL, EMAIL_BYTES, overviewInShort, searchEmail } from "../src/lib/saved-search-email";
import { shortSources } from "../src/lib/saved-search-email-html";
import { changesBetween, checkSearchSummary, cleanQuery, columnHint, forClaude, kindOf, paramsOf, settingsOf, shownCell, STALE_MS, tablesFromCsv, titleOf, versionStatus, type SearchSnapshot } from "../src/lib/saved-search-model";
import type { Background } from "../src/lib/project-background-model";
import { ehdenCsv } from "../src/lib/ehden-model";

const snapshot = (over: Partial<SearchSnapshot> = {}): SearchSnapshot => ({
  v: 1,
  where: "Studies and sites",
  title: "Vitiligo",
  at: "2026-12-28T10:00:00.000Z",
  settings: [{ label: "Condition", value: "vitiligo" }, { label: "Countries", value: "Germany" }],
  figures: [{ label: "Institutions", value: "1,234" }, { label: "Registered studies", value: "57" }],
  gaps: [],
  tables: [
    {
      id: "hospitals",
      title: "Institutions",
      total: 1234,
      order: "most studies first",
      columns: [{ label: "Institution", email: true }, { label: "City", email: true }, { label: "Studies", num: true, email: true }, { label: "Observational", num: true }],
      rows: Array.from({ length: 30 }, (_, i) => [{ t: i ? `Example Clinic ${i}` : "St. Example <Hospital>", href: "https://ror.org/000example" }, "Testberg", 12, 3]),
    },
  ],
  notes: ["Not numbers of patients."],
  sources: ["Example registry, read 2026-12-28."],
  ...over,
});

test("a saved address holds the search, not the page it was open on", () => {
  assert.equal(cleanQuery("?condition=vitiligo&countries=Germany&countries=Spain&view=studies&page=3&refresh=1&terms=&ptype=phase2"), "condition=vitiligo&countries=Germany&countries=Spain");
  // In the real-world data mode the same word names a source.
  assert.equal(cleanQuery("mode=rwd&view=studies&condition=asthma"), "mode=rwd&view=studies&condition=asthma");
  assert.equal(kindOf(paramsOf("mode=rwd&view=studies")), "emaStudies");
  assert.equal(kindOf(paramsOf("mode=rwd&cat=bbmri")), "bbmri");
  assert.equal(kindOf(paramsOf("condition=x")), "sites");
  assert.equal(titleOf(paramsOf("mode=rwd&cat=ern")), "European Reference Networks (hospitals)");
});

test("every setting is said, with what was left open", () => {
  const get = (q: string) => Object.fromEntries(settingsOf(paramsOf(q), { status: { any: "Any status", recruiting: "Recruiting or not yet recruiting" }, topic: (id) => (id === "egfr" ? "EGFR" : undefined) }).map((s) => [s.label, s.value]));
  assert.deepEqual(get("condition=vitiligo"), { Condition: "vitiligo", Searched: "Studies and sites", Countries: "All", "Study type": "Observational, Interventional", "Study status": "Any status", Started: "Any year", Topic: "Any topic" });
  const s = get("condition=x&countries=Germany,Spain&types=OBSERVATIONAL&status=recruiting&since=2020&topic=egfr&partners=1&region=europe");
  assert.equal(s.Countries, "Germany, Spain");
  assert.equal(s["Study type"], "Observational");
  assert.equal(s["Study status"], "Recruiting or not yet recruiting");
  assert.equal(s.Started, "2020 or later");
  assert.equal(s.Topic, "EGFR");
  assert.equal(s["Region shown"], "Europe");
  assert.equal(s.Institutions, "Only our partners");
  const r = get("mode=rwd&cat=ema&condition=asthma&cdm=omop&general=0&types=Administrative healthcare records (e.g., claims)&minpop=100000");
  assert.equal(r["Data model"], "OMOP");
  assert.equal(r["Sources without a disease focus"], "Left out");
  assert.equal(r.Types, "Administrative healthcare records (e.g., claims)");
  assert.equal(r["People at least"], "100000");
  assert.equal(get("mode=rwd&cat=hri&condition=x").Countries, "Netherlands");
});

test("a source's own list becomes a table with its source line, whatever commas stand above it", () => {
  const csv = ehdenCsv([{ name: "Example, Hospital", country: "Spain", region: "Test", website: "https://example.org", ror: null } as never], { query: 'name or region "a, b", all', source: "EHDEN Foundation, read 2026-12-01." });
  const { tables, sources } = tablesFromCsv("ehden", "\ufeff" + csv);
  assert.equal(tables.length, 1);
  assert.deepEqual(tables[0].rows, [["Example, Hospital", "Spain", "Test"]]);
  assert.deepEqual(sources, ["EHDEN Foundation, read 2026-12-01."]);
  const named = tablesFromCsv("bbmri", 'Source: B\nSearch: x\n\nCollection,Acronym,Directory link,Matches the condition,Biobank,Samples\n"\'=1, tricky",A,https://example.org/c,Names it,Example Biobank,120000\nTwo,,,Names it,Other,5\nThree,,,Broad,Other,\n');
  assert.deepEqual(named.tables[0].rows[0], [{ t: "=1, tricky", href: "https://example.org/c" }, "Names it", "Example Biobank", "120,000"]);
  assert.deepEqual(named.matches, [{ label: "Names it", value: "2" }, { label: "Broad", value: "1" }]);
});

test("statistics and rare disease estimates are two tables", () => {
  const { tables } = tablesFromCsv("epi", "Real public statistics\nSource: Example\n\nSource,Statistic,Area,Total (not a country),Year,Value,Unit,Lower bound,Upper bound,Sex,Flags\nWHO,Share,Spain,No,2020,5.2,%,,,Both,\n\nOrphanet,Type,Area,Class\nOrphanet,Point prevalence,Europe,1-9 / 100 000\n");
  assert.deepEqual(tables.map((t) => [t.id, t.total]), [["statistics", 1], ["orphanet", 1]]);
  assert.deepEqual(tables[1].rows, [["Point prevalence", "Europe", "1-9 / 100 000"]]);
});

test("two versions say what changed, settings and figures", () => {
  const c = changesBetween(snapshot(), snapshot({ settings: [{ label: "Condition", value: "vitiligo" }, { label: "Countries", value: "Germany, Spain" }, { label: "Other terms", value: "biopsy" }], figures: [{ label: "Institutions", value: "1,300" }, { label: "Registered studies", value: "57" }] }));
  assert.deepEqual(c.settings, [{ label: "Countries", from: "Germany", to: "Germany, Spain" }, { label: "Other terms", from: "not set", to: "biopsy" }]);
  assert.deepEqual(c.figures, [{ label: "Institutions", from: "1,234", to: "1,300" }]);
});

test("Claude never gets the customer's name, not even from the comment", () => {
  const given = forClaude(snapshot(), "For Example Pharma (UK): EXAMPLE PHARMA (UK) wants sites", "Example Pharma (UK)");
  assert.ok(!/example pharma/i.test(given));
  assert.match(given, /the customer wants sites/);
});

test("the summary keeps only sentences whose numbers and names are in the results", () => {
  const given = forClaude(snapshot(), "", "");
  const s = checkSearchSummary(
    {
      headline: "1234 institutions have studied vitiligo.",
      overview: "The search covered Germany. It found 57 studies. About 900 patients took part. Results are from 2026-12-28.",
      sections: [
        { heading: "What to be careful about", points: [{ text: "Not numbers of patients.", names: [] }] },
        { heading: "Leading institutions", points: [{ text: "St. Example Hospital has 12 studies.", names: ["St. Example <Hospital>"] }, { text: "Invented Clinic leads.", names: ["Invented Clinic"] }, { text: "Example Clinic 1 has 13 studies.", names: ["Example Clinic 1"] }] },
        { heading: "Something else", points: [{ text: "No.", names: [] }] },
      ],
    },
    given,
  )!;
  assert.equal(s.headline, "1234 institutions have studied vitiligo.");
  assert.equal(s.overview, "The search covered Germany. It found 57 studies. Results are from 2026-12-28.");
  // "13" is in the results, but not in the row of Example Clinic 1.
  assert.deepEqual(s.sections[0].points, ["St. Example Hospital has 12 studies."]);
  assert.deepEqual(s.sections.map((x) => x.heading), ["Leading institutions", "What to be careful about"]);
  assert.ok(!JSON.stringify(s).includes("Invented"));
  assert.equal(s.dropped, 3);
  assert.equal(checkSearchSummary({ headline: "There are 77 of them.", overview: "", sections: [] }, given), null);
});

test("the email holds the whole search, the confidentiality statement and nothing that runs or loads", () => {
  const summary = { headline: "57 studies.", overview: "Overview <b>.", sections: [{ heading: "Studies", points: ["A point."] }], dropped: 0 };
  const e = searchEmail({ to: "Alex", customer: "Example & Co", snapshot: snapshot({ gaps: ["ISRCTN: did not answer"] }), summary, overview: null, comments: [{ author: "sam", at: "2026-12-28T09:00:00Z", body: "Line 1\nLine <2>" }], link: { url: "https://hub.example/s/abc", expiresAt: "2027-03-28" } });
  assert.equal(e.subject, "Shared search: Vitiligo for Example & Co");
  for (const part of [e.html, e.text]) {
    assert.ok(part.includes("Dear Alex,"));
    assert.ok(part.includes("I have shared the search with you on Demo Hub."));
    assert.ok(part.includes("https://hub.example/s/abc"));
    assert.ok(part.includes("28 March 2027"));
    assert.ok(part.includes("ISRCTN: did not answer"));
    assert.ok(part.includes("A point."));
    assert.ok(part.includes("Sources: Example registry.") && !part.includes("Not numbers of patients."));
    assert.ok(part.includes("Example Clinic 11") && !part.includes("Example Clinic 12"), "the first 12 rows");
    assert.ok(part.includes("First 12 of 1,234"));
  }
  assert.ok(e.text.includes(CONFIDENTIAL));
  assert.ok(e.html.includes(CONFIDENTIAL.replace("'", "&#39;")));
  assert.ok(e.html.includes("St. Example &lt;Hospital&gt;") && e.html.includes("Line 1<br>Line &lt;2&gt;"));
  assert.ok(!/<script|<img|var\(--|src=|<style|class=/i.test(e.html));
  assert.ok(!e.html.includes("Observational"), "columns the email has no room for stay out");
  assert.match(searchEmail({ to: " ", customer: "X", snapshot: snapshot(), summary: null, overview: null, comments: [], link: { url: "https://h/s/a", expiresAt: "2027-01-01" } }).text, /^Hello,/);
});

test("a big search still fits in an email: its tables get shorter, the confidentiality statement stays", () => {
  const long = "Übersicht über eine sehr lange Studie, ".repeat(9);
  const t = { ...snapshot().tables[0], columns: Array.from({ length: 6 }, (_, i) => ({ label: `Column ${i}`, email: true as const })) };
  const cells = [{ t: long, href: "https://clinicaltrials.gov/study/NCT00000000" }, long, long, 12, 3, "Member of Example Network (BC data network)"];
  const big = { ...t, rows: Array.from({ length: 300 }, () => cells) };
  const e = searchEmail({ to: "A", customer: "B", snapshot: snapshot({ tables: Array(9).fill(big) }), summary: null, overview: null, comments: [], link: { url: "https://h/s/a", expiresAt: "2027-01-01" } });
  assert.ok(Buffer.byteLength(e.html) <= EMAIL_BYTES, `${Buffer.byteLength(e.html)}`);
  assert.ok(e.html.includes("Confidential.") && e.text.includes(CONFIDENTIAL));
  const said = /First (\d+) of 1,234/.exec(e.html)![1];
  assert.ok(Number(said) < 12 && e.text.includes(`First ${said} of 1,234`), "the email says how many rows it shows");
});

test("work that never ended counts as interrupted", () => {
  const now = Date.now();
  assert.equal(versionStatus({ status: "results", startedAt: new Date(now - 1000) }, now), "results");
  assert.equal(versionStatus({ status: "summary", startedAt: new Date(now - STALE_MS - 1) }, now), "failed");
  assert.equal(versionStatus({ status: "done", startedAt: new Date(0) }, now), "done");
});

test("the email says the disease overview in short, and leaves it out when there is none", () => {
  const medicine = (name: string, on: string[]) => ({ name, kind: "", ...Object.fromEntries(on.map((a) => [a, { brands: [], others: 0, quote: "for examplitis" }])) });
  const overview = {
    text: { state: "ready", at: "2026-12-30", data: { plain: [{ text: "Examplitis is a fictional disease.", refs: [] }, { text: "It hurts <a little>.", refs: [] }], clinical: [{ heading: "What it is", points: [{ text: "Only behind the link.", refs: [] }] }], treatment: [], sources: [], read: 3, dropped: 0 } },
    medicines: { state: "ready", at: "2026-12-30", data: { treats: [medicine("examplinib", ["eu", "us"]), medicine("testumab", ["us"])], related: [medicine("nausafixone", ["us"])], sorted: true, eu: { read: "2026-12-30" }, us: { read: "2026-12-30" } } },
  } as unknown as DiseaseOverviewAnswer;
  const input = { to: "", customer: "X", snapshot: snapshot(), summary: null, comments: [], link: { url: "https://h/s/a", expiresAt: "2027-01-01" } };
  const e = searchEmail({ ...input, overview });
  assert.match(e.html, /Disease overview/);
  assert.doesNotMatch(e.html, /Clinical summary|Only behind the link|For orientation/, "short: the clinical part is in the interactive version");
  assert.match(e.html, /approved for it[\s\S]*1 in the EU \(EMA\), 2 in the US \(FDA\)[\s\S]*examplinib · testumab/);
  assert.match(e.html, /It hurts &lt;a little&gt;\./);
  assert.match(e.text, /Approved for it \(2: 1 in the EU \(EMA\), 2 in the US \(FDA\)\): examplinib, testumab\./);
  for (const x of [e.text, e.html]) assert.match(x, /written by Claude \(AI\); not medical advice\./);
  assert.doesNotMatch(e.text, /nausafixone|Only behind the link/);
  assert.doesNotMatch(searchEmail({ ...input, overview: null }).text, /DISEASE OVERVIEW/);
  const nothing = { text: { state: "none", message: "x" }, medicines: { state: "ready", at: "", data: { treats: [], related: [], sorted: true, eu: { read: "" }, us: { read: "" } } } } as unknown as DiseaseOverviewAnswer;
  assert.equal(overviewInShort(nothing), null);
});

test("a partner is a tick, papers that could not be counted a dash; the kept words stay behind them", () => {
  const p = (t: string) => shownCell("BC Platforms partner", t);
  assert.deepEqual(p("BC direct data partner: Example Hospital; Member of Example Net (BC data network)"), { t: "✓", title: "BC direct data partner: Example Hospital; Member of Example Net (BC data network)", tick: true });
  assert.equal(p("BC data network: Example Net").t, "✓");
  assert.equal(p("Member of Example Net (BC data network)").t, "✓ Network member");
  assert.deepEqual([p('Name includes "Example Net" (BC data network)').t, p('Name includes "Example Net" (BC data network)').tick], ["To check", undefined]);
  assert.equal(p("").t, "");
  assert.equal(shownCell("City", "BC direct data partner: x").t, "BC direct data partner: x", "only in its own column");
  assert.equal(shownCell("Real-world papers 2022-2026", "not counted").t, "");
  assert.equal(shownCell("Real-world papers 2022-2026", 1234).t, "1,234");
  assert.match(columnHint("Real-world papers 2022-2026"), /does not mean zero/);
  assert.equal(columnHint("City"), "");
  const table = { id: "hospitals", title: "Institutions", total: 1, order: "most studies first", columns: [{ label: "Institution", email: true as const }, { label: "BC Platforms partner", email: true as const }], rows: [["Example Hospital", "BC direct data partner: Example Hospital"]] };
  const e = searchEmail({ to: "", customer: "X", snapshot: snapshot({ tables: [table] }), summary: null, overview: null, comments: [], link: { url: "https://h/s/a", expiresAt: "2027-01-01" } });
  assert.match(e.html, /✓/);
  assert.match(e.text, /- Example Hospital; BC Platforms partner: ✓/);
  assert.doesNotMatch(e.html + e.text, /BC direct data partner/);
});

test("the email looks like the page: charts from the lists, names that lead on, pictures that travel inside", () => {
  const studies = {
    id: "studies", title: "Registered studies", total: 40, order: "the latest start first",
    columns: [{ label: "Title", email: true as const }, { label: "Study" }, { label: "Type", email: true as const }, { label: "Phase" }, { label: "Status", email: true as const }, { label: "Start", email: true as const }],
    rows: Array.from({ length: 40 }, (_, k) => [{ t: `Study ${k}`, href: `https://clinicaltrials.gov/study/NCT0000000${k}` }, `NCT0000000${k}`, k % 3 ? "Interventional" : "Observational", k % 2 ? "Phase 2" : "Phase 3", "Recruiting", `${2026 - (k % 20)}-01-01`]),
  };
  const background = { headline: "Example & Co asks for hospitals.", disease: ["Said by the overview only."], customer: ["A study."], needs: [{ need: "Which hospital?", quote: "which hospital", status: "partly", found: ["Example Clinic 1 has 12 studies, see NCT00000003."], open: "Patients are not counted." }], research: [{ heading: "Trials", points: ["Many."] }], clarify: ["By when?"], at: "2026-12-28", read: [], notSearched: [], dropped: 0 } as unknown as Background;
  const s = snapshot({ tables: [snapshot().tables[0], studies] });
  const input = { to: "", customer: "Example & Co", summary: null, overview: null, background, comments: [], link: { url: "https://h/s/a", expiresAt: "2027-01-01" } };
  const e = searchEmail({ ...input, snapshot: { ...s, beside: { snapshots: [{ ...snapshot(), where: "All real-world data sources" }] } } as SearchSnapshot, pictures: { logo: true, map: { placed: 9, unit: "studies" } } });
  for (const x of ["Studies by start year", "The latest 12 years", ">Phase<", "Where they are", "9 of 1,234 institutions", "Partly answered", "What stays open:", "To settle with Example &amp; Co", "Also searched: All real-world data sources"]) assert.ok(e.html.includes(x), x);
  assert.match(e.html, /<a href="https:\/\/ror\.org\/000example"[^>]*>Example Clinic 1<\/a> has 12 studies/);
  assert.match(e.html, /<a href="https:\/\/clinicaltrials\.gov\/study\/NCT00000003"[^>]*>NCT00000003<\/a>/);
  assert.deepEqual([...e.html.matchAll(/src="([^"]*)"/g)].map((x) => x[1]), ["cid:bc-platforms-logo", "cid:bc-search-map"], "nothing is loaded from a server");
  // A bar under a name stands for the number the list is ordered by, never for another one.
  const ranked = (rows: (string | number)[][]) => searchEmail({ ...input, background: null, snapshot: snapshot({ tables: [{ id: "hospitals", title: "Institutions", total: rows.length, order: "most studies first", columns: [{ label: "Institution", email: true }, { label: "Studies", num: true, email: true }, { label: "Papers co-written", num: true, email: true }], rows }] }) }).html;
  assert.match(ranked([["A", 9, 1], ["B", 6, 5], ["C", 3, 0], ["D", 1, 2]]), /width="67%"/);
  assert.ok(!/width="\d+%"><tr><td bgcolor/.test(ranked([["A", 1, 1], ["B", 1, 5], ["C", 1, 0], ["D", 1, 2]])));
  assert.ok(Buffer.byteLength(e.html) <= EMAIL_BYTES);
  assert.ok(e.html.includes("Said by the overview only."), "without an overview the background says what the disease is");
  assert.ok(!searchEmail({ ...input, snapshot: s }).html.includes("<img"), "without pictures the band says the name");
});

test("Outlook for Windows drops the colours of a pasted text: none stands on a dark ground, and the width is the message's own", () => {
  const input = { to: "", customer: "Example & Co", summary: null, overview: null, comments: [], link: { url: "https://h/s/a", expiresAt: "2027-01-01" }, snapshot: snapshot() };
  assert.deepEqual(darkCellTexts(searchEmail({ ...input, pictures: { logo: true, title: { w: 400 }, map: { placed: 9, unit: "studies" } } }).html), []);
  const { html } = searchEmail({ ...input, pictures: { logo: true, title: { w: 400 } } });
  assert.match(html, /src="cid:bc-search-title" width="400" alt="[^"]+For Example &amp; Co/);
  assert.doesNotMatch(html, /max-width:7\d\dpx/, "no frame narrower than the message");
});

test("notes and sources are one short line that still credits what a licence asks for", () => {
  assert.deepEqual(shortSources(["ClinicalTrials.gov, a database of the U.S. National Library of Medicine. Read: x.", "EU Clinical Trials Information System (CTIS), euclinicaltrials.eu. © EMA.", "DRKS, the German Clinical Trials Register. CC BY 4.0.", "PubMed (pubmed.ncbi.nlm.nih.gov), titles.", "PubMed Central (pmc.ncbi.nlm.nih.gov): titles of articles PubMed does not have.", "Example Register, run by nobody."]), ["ClinicalTrials.gov", "CTIS (© EMA)", "DRKS (CC BY 4.0)", "PubMed", "PubMed Central", "Example Register"]);
});
