import assert from "node:assert/strict";
import { test } from "node:test";
import { diseaseNames } from "../src/lib/disease-names";
import { MAX_NAMES, searchable, standing, withLearned } from "../src/lib/learned-names-model";
import { ctgovOwnWords } from "../src/lib/site-intel-model";

const team = [["ulcerative colitis"], ["fetal and neonatal alloimmune thrombocytopenia", "FNAIT", "neonatal alloimmune thrombocytopenia"]];

test("Claude's names: one spelling each, no short forms, commas, opposites, or names the team's list has", () => {
  const l = standing({ name: "hidradenitis suppurativa", names: ["acne inversa", "Acne  inversa", "HS", "Hidradenitis, suppurative", "Verneuil disease", "Verneuil's disease"], short: ["HS", "hs", "H"] }, "HS", team);
  assert.deepEqual(l, { name: "hidradenitis suppurativa", names: ["acne inversa", "Verneuil disease"], short: ["HS"] });
  assert.deepEqual(standing({ name: "small cell lung cancer", names: ["non-small cell lung cancer", "oat cell carcinoma"], short: [] }, "small cell lung cancer", []).names, ["oat cell carcinoma"]);
  assert.equal(standing({ name: "FNAIT", names: [], short: [] }, "FNAIT", team).name, team[1][0], "the team's first name stays the first");
  assert.ok(standing({ name: "x disease", names: Array.from({ length: 20 }, (_, i) => `example ${String.fromCharCode(97 + i).repeat(4)} disease`), short: [] }, "x disease", []).names.length <= MAX_NAMES);
});

test("what was typed is judged with the others when it is not the usual name", () => {
  assert.deepEqual(standing({ name: "hidradenitis suppurativa", names: [], short: [] }, "acne inversa", []).names, ["acne inversa"]);
  assert.deepEqual(standing({ name: "anaemia", names: [], short: [] }, "anemia", []).names, [], "another spelling is no other name");
});

test("gathered names join the team's group; every name of a disease gives the same list", () => {
  const g = withLearned(team, [
    { name: team[1][0], names: ["fetomaternal alloimmune thrombocytopenia", "ulcerative colitis"], short: ["NAIT"] },
    { name: "hidradenitis suppurativa", names: ["acne inversa"], short: ["HS"] },
  ]);
  assert.deepEqual(team[1].length, 3, "the team's own list is not changed");
  assert.deepEqual(g.all[1], [...team[1], "fetomaternal alloimmune thrombocytopenia"], "a name of another group stays there");
  assert.deepEqual(g.all[2], ["hidradenitis suppurativa", "acne inversa"]);
  assert.deepEqual(diseaseNames("acne inversa", g.all), diseaseNames("hidradenitis suppurativa", g.all));
  assert.deepEqual(diseaseNames("FNAIT", g.all), diseaseNames("foetomaternal alloimmune thrombocytopaenia", g.all));
  assert.equal(g.shorts.get("hs"), "hidradenitis suppurativa");
  assert.ok(g.gathered.has("acne inversa") && !g.gathered.has("hidradenitis suppurativa"));
});

test("a registry's own synonyms are asked for the names without the gathered ones, so more names never find less", () => {
  const g = withLearned(team, [{ name: "hidradenitis suppurativa", names: ["acne inversa"], short: [] }]);
  const names = diseaseNames("acne inversa", g.all);
  assert.equal(ctgovOwnWords(names.filter((n) => !g.gathered.has(searchable.key(n)))), ctgovOwnWords("hidradenitis suppurativa"));
});

test("only names are looked up: no search language, codes or single letters", () => {
  assert.ok(searchable.disease("Crohn's disease") && searchable.disease("HIV"));
  for (const t of ["", "ab", "asthma AND copd", "ORPHA:853", "(asthma)", "12345"]) assert.ok(!searchable.disease(t), t);
});
