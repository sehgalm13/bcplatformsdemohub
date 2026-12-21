import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { codeInText, findQuote, uncoveredSentences, verifyItems, type ProposedItem } from "../src/lib/protocol-check";
import {
  blocksOf,
  defaultSections,
  fromExtraction,
  inline,
  layoutOf,
  looksScanned,
  pickedRanges,
  relocate,
  selectedText,
  tidyTable,
  whereIs,
  whereLabel,
  type Extraction,
} from "../src/lib/protocol-layout";

// The converter's output for the fictional e2e protocol (services/protocol-extract/tests/make_fixtures.py)
const FIXTURE = JSON.parse(readFileSync(path.join(import.meta.dirname, "../../../tests/e2e/fixtures/protocol-extract.json"), "utf8")) as Extraction;

test("inline Markdown becomes plain text", () => {
  assert.equal(inline("**Bold** and _italic_ with `code`, a [link](https://x.org) and x<sup>1</sup>"), "Bold and italic with code, a link and x[1]");
  assert.equal(inline("a<br>b"), "a b");
  assert.equal(inline("C00\\-C97 \\*"), "C00-C97 *");
  // a hyphen or underscore inside a code stays
  assert.equal(inline("L01_EB and 21667-1"), "L01_EB and 21667-1");
});

test("blocks: headings, paragraphs, list items and tables (separator rows and pictures dropped)", () => {
  const b = blocksOf("# **2 Design**\n\nA cohort\nstudy.\n\n1. First\n2. Second\n\n|A|B|\n|---|---|\n|x|y|\n\n==> picture [10 x 10] intentionally omitted <==\n");
  assert.deepEqual(
    b.map((x) => x.kind),
    ["heading", "para", "para", "para", "table"],
  );
  assert.equal((b[1] as { text: string }).text, "A cohort study.");
  assert.deepEqual((b[4] as { rows: string[][] }).rows, [
    ["A", "B"],
    ["x", "y"],
  ]);
});

test("tables: a column empty in every row is dropped; a header shifted by one column is put back", () => {
  assert.deepEqual(
    tidyTable([
      ["A", "", "B"],
      ["x", "", "y"],
    ]),
    [
      ["A", "B"],
      ["x", "y"],
    ],
  );
  assert.deepEqual(
    tidyTable([
      ["Domain", "Code", "", "Label"],
      ["Condition", "C34", "Lung", ""],
      ["Drug", "L01", "Drug A", ""],
    ]),
    [
      ["Domain", "Code", "Label"],
      ["Condition", "C34", "Lung"],
      ["Drug", "L01", "Drug A"],
    ],
  );
  // two real columns, each filled in several rows, stay apart
  const yesNo = tidyTable([
    ["Item", "Yes", "No"],
    ["a", "x", ""],
    ["b", "", "x"],
    ["c", "x", ""],
  ]);
  assert.deepEqual(yesNo[0], ["Item", "Yes", "No"]);
});

test("fromExtraction: clean text, sections with levels and pages, tables as rows", () => {
  const { text, layout } = fromExtraction(FIXTURE);
  assert.ok(!text.includes("#") && !text.includes("**"));
  assert.match(text, /\n3\.1 Inclusion criteria\n/);
  assert.match(text, /Condition \| ICD-10 \| C34 \| Malignant neoplasm of bronchus and lung/);
  assert.ok(text.includes("second-generation"), "hyphens kept");
  assert.equal(layout.v, 2);
  assert.equal(layout.pageCount, FIXTURE.pageCount);
  assert.deepEqual(
    layout.pages.map((p) => p.page),
    [1, 2],
  );
  const titles = layout.sections.map((s) => s.title);
  assert.ok(titles.includes("3.1 Inclusion criteria") && titles.includes("1 Background") && titles.includes("Appendix A. Code lists"));
  assert.ok(!titles.some((t) => /^Table A1/.test(t)), "captions are not sections");
  const pop = layout.sections.find((s) => s.title === "3 Study population")!;
  const inc = layout.sections.find((s) => s.title === "3.1 Inclusion criteria")!;
  assert.ok(pop.start < inc.start && inc.end <= pop.end, "a subsection sits inside its section");
  assert.equal(text.slice(inc.start, inc.start + inc.title.length), inc.title);
  assert.ok(layout.tables >= 1);
});

test("a table and a paragraph cut by a page break are joined", () => {
  const x: Extraction = {
    tool: "t",
    pageCount: 2,
    pages: [
      { page: 1, markdown: "# Codes\n\nThe study uses the codes listed in the\n\n|System|Code|\n|---|---|\n|ICD-10|C34|\n" },
      { page: 2, markdown: "|System|Code|\n|---|---|\n|ATC|L01|\n\nnext text." },
    ],
  };
  const { text, layout } = fromExtraction(x);
  assert.match(text, /ICD-10 \| C34\nATC \| L01/);
  assert.equal(text.match(/System \| Code/g)?.length, 1, "repeated header dropped");
  assert.equal(layout.tables, 1);
  const y = fromExtraction({ tool: "t", pageCount: 2, pages: [{ page: 1, markdown: "Patients aged 18 or" }, { page: 2, markdown: "older are included." }] });
  assert.equal(y.text, "Patients aged 18 or older are included.");
  assert.equal(whereIs(y.text.indexOf("older"), y.layout).page, 2);
});

test("defaultSections ticks the study sections and leaves background, references and statistics out", () => {
  const { layout } = fromExtraction(FIXTURE);
  const picked = defaultSections(layout.sections).map((i) => layout.sections[i].title);
  for (const t of ["2 Study design", "3 Study population", "3.1 Inclusion criteria", "3.2 Exclusion criteria", "4 Variables", "Appendix A. Code lists"]) assert.ok(picked.includes(t), t);
  for (const t of ["1 Background", "5 References"]) assert.ok(!picked.includes(t), t);
  const custom = defaultSections([
    { title: "6 Statistical analysis", level: 1, page: 1, start: 0, end: 50 },
    { title: "6.1 Outcome definitions", level: 2, page: 1, start: 20, end: 50 },
    { title: "7 Ethics", level: 1, page: 1, start: 50, end: 60 },
  ]);
  assert.deepEqual(custom, [1]);
});

test("selectedText and pickedRanges follow the picks; without a layout the whole text", () => {
  const { text, layout } = fromExtraction(FIXTURE);
  const sel = selectedText(text, layout);
  assert.ok(sel.includes("3.1 Inclusion criteria") && sel.includes("C34"));
  assert.ok(!sel.includes("background to the research question"));
  assert.ok(sel.length < text.length);
  const only = { ...layout, picks: [layout.sections.findIndex((s) => s.title === "3.2 Exclusion criteria")] };
  assert.match(selectedText(text, only), /^3\.2 Exclusion criteria/);
  assert.deepEqual(pickedRanges("abc", null), [[0, 3]]);
  // uncovered sentences count the picked sections only
  const left = uncoveredSentences(text, [], pickedRanges(text, layout));
  assert.ok(!left.some((s) => s.includes("background to the research question")));
  assert.ok(left.some((s) => s.includes("18 years or older")));
});

test("whereLabel gives the page and innermost section", () => {
  const { text, layout } = fromExtraction(FIXTURE);
  const at = text.indexOf("Adults aged 18 years");
  assert.match(whereLabel(at, layout), /^p\. \d · 3\.1 Inclusion criteria$/);
  assert.equal(whereLabel(0, null), "");
});

test("relocate finds sections and pages again after an edit, and keeps the picks", () => {
  const { text, layout } = fromExtraction(FIXTURE);
  const bg = layout.sections.findIndex((s) => s.title === "1 Background");
  const inc = layout.sections.findIndex((s) => s.title === "3.1 Inclusion criteria");
  const picked = { ...layout, picks: [inc] };
  const edited = "Note added at the top.\n\n" + text.replace(/1 Background\n\n[\s\S]*?(?=\n\n2 Study design)/, "");
  const moved = relocate(edited, picked);
  assert.ok(!moved.sections.some((s) => s.title === "1 Background"), "a removed heading loses its section");
  assert.ok(bg >= 0);
  const s = moved.sections.find((x) => x.title === "3.1 Inclusion criteria")!;
  assert.equal(edited.slice(s.start, s.start + s.title.length), s.title);
  assert.deepEqual(
    moved.picks!.map((i) => moved.sections[i].title),
    ["3.1 Inclusion criteria"],
  );
  assert.equal(moved.pages[0].start, 0);
  assert.ok(moved.pages[moved.pages.length - 1].end === edited.length);
});

test("layoutOf tells the layout from older cited passages; looksScanned spots a PDF without text", () => {
  assert.equal(layoutOf([{ page: 1, text: "x" }]), null);
  assert.equal(layoutOf(null), null);
  assert.ok(layoutOf(fromExtraction(FIXTURE).layout));
  assert.equal(looksScanned("", 3), true);
  assert.equal(looksScanned("x ".repeat(500), 3), false);
});

test("codes printed in the protocol are found (a hint), still AI-suggested; a code inside a longer one is not", () => {
  const { text } = fromExtraction(FIXTURE);
  assert.ok(codeInText(text, "21667-1") >= 0);
  assert.equal(codeInText("ICD-10 C34.1 only", "C34"), -1);
  assert.ok(codeInText("codes C34. Then", "C34") >= 0);
  assert.equal(codeInText("LOINC 21667-12", "21667-1"), -1);
  const quote = text.slice(text.indexOf("Adults aged 18"), text.indexOf("Adults aged 18") + 60);
  assert.ok(findQuote(text, quote));
  const items: ProposedItem[] = [
    {
      kind: "inclusion",
      wording: "EGFR mutation",
      domain: "measurement",
      arm: "",
      quote,
      values: {},
      codes: [
        { system: "LOINC", code: "21667-1" },
        { system: "ICD-10", code: "C34" },
        { system: "ATC", code: "L01EB04" },
      ],
      decision: "",
    },
  ];
  const [it] = verifyItems(text, items).items;
  // Every code Claude gives is AI-suggested until a person confirms it, even one printed in the protocol.
  assert.deepEqual(
    it.codes.map((c) => `${c.code}:${c.origin}`),
    ["21667-1:ai", "C34:ai", "L01EB04:ai"],
  );
});
