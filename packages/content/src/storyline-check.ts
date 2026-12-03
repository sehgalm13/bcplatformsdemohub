import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Issue, Level } from "./lint";
import type { Storyline } from "./schemas";

export const MIN_MAIN_SLIDES = 6;
export const MAX_MAIN_SLIDES = 10;
const OVERVIEW_RE = /company overview|about (us|bc platforms)|who we are/i;

/** True if a module file holds more than one Slidev slide. */
export function moduleSlideCount(src: string): number {
  const body = src.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
  return 1 + body.split(/\r?\n/).filter((l) => l.trim() === "---").length;
}

/** Structural checks for the demo principles in CLAUDE.md. */
export function checkStoryline(s: Storyline, opts: { root: string; file?: string }): Issue[] {
  const issues: Issue[] = [];
  const add = (level: Level, rule: string, message: string) =>
    issues.push({ level, rule, message, file: opts.file });
  const agenda = s.agenda;

  // Recap first, at most 2 minutes, no company overview opener.
  if (agenda[0]?.kind !== "recap") add("error", "recap-first", "First agenda item must be the prospect recap");
  else if (agenda[0].minutes > 2) add("error", "recap-length", "Recap must be 2 minutes or less");
  for (const item of agenda) {
    if (OVERVIEW_RE.test(item.title)) add("error", "no-overview", `"${item.title}" looks like a company overview`);
  }

  // Payoff before workflow.
  const payoffIdx = agenda.findIndex((i) => i.kind === "payoff");
  const firstProofIdx = agenda.findIndex((i) => i.kind === "proof" || i.kind === "trust");
  if (payoffIdx === -1) add("error", "payoff", "Add a payoff item (last thing first)");
  else if (firstProofIdx !== -1 && payoffIdx > firstProofIdx)
    add("error", "payoff-first", "Payoff must come before the first proof or trust moment");

  // One proof moment per buying-group persona.
  const group = new Set(s.audience.buying_group);
  const proofs = agenda.filter((i) => i.kind === "proof");
  for (const p of proofs) {
    if (!p.persona) add("error", "proof-persona", `Proof "${p.id}" needs a persona`);
    else if (!group.has(p.persona))
      add("error", "proof-persona", `Proof "${p.id}" targets ${p.persona}, who is not in the buying group`);
  }
  for (const persona of group) {
    const n = proofs.filter((p) => p.persona === persona).length;
    if (n !== 1) add("error", "persona-proof", `Persona ${persona} has ${n} proof moments; needs exactly 1`);
  }

  // Exactly one trust moment and one limits slide.
  for (const kind of ["trust", "limits"] as const) {
    const n = agenda.filter((i) => i.kind === kind).length;
    if (n !== 1) add("error", kind, `Needs exactly one "${kind}" item, found ${n}`);
  }

  // Next step closes the main flow; appendix only after it.
  const main = agenda.filter((i) => i.kind !== "appendix");
  if (main.at(-1)?.kind !== "next-step") add("error", "next-step-last", "Main flow must end with the next step");
  const firstAppendix = agenda.findIndex((i) => i.kind === "appendix");
  if (firstAppendix !== -1 && agenda.slice(firstAppendix).some((i) => i.kind !== "appendix"))
    add("error", "appendix-last", "Appendix items must come after the main flow");

  // Slide count (appendix excluded) and modules.
  const mainSlides = main.filter((i) => i.module).length;
  if (mainSlides < MIN_MAIN_SLIDES || mainSlides > MAX_MAIN_SLIDES)
    add("error", "slide-count", `${mainSlides} main slides; needs ${MIN_MAIN_SLIDES} to ${MAX_MAIN_SLIDES}`);
  for (const item of agenda) {
    if (!item.module) continue;
    const file = path.join(opts.root, "decks", item.module);
    if (!existsSync(file)) {
      add("error", "module-missing", `Module ${item.module} does not exist`);
      continue;
    }
    if (moduleSlideCount(readFileSync(file, "utf8")) !== 1)
      add("error", "one-message", `Module ${item.module} has more than one slide`);
  }

  // Slide parameters: a null value almost always means an unquoted comma in a YAML
  // flow mapping ({ title: X, text: a, b }) that silently cut the text short.
  for (const item of agenda) {
    for (const path of nullPaths(item.slide, `agenda.${item.id}.slide`))
      add("error", "slide-param", `${path} is empty. Quote text that contains commas.`);
  }

  // Presenter depth: every slide in the main flow needs demo notes; the storyline needs a leave-behind.
  for (const item of agenda) {
    if (item.kind !== "appendix" && !item.demo)
      add("warning", "demo-notes", `Agenda item "${item.id}" has no demo notes (say, show, ask, if_asked)`);
  }
  if (!s.leave_behind) add("warning", "leave-behind", "No leave_behind draft for the account page");
  if (s.discovery_questions.length === 0) add("warning", "discovery", "No discovery questions");

  // Timing.
  const total = agenda.filter((i) => i.kind !== "appendix").reduce((n, i) => n + i.minutes, 0);
  if (total > s.duration_minutes)
    add("warning", "timing", `Agenda is ${total} min but the meeting is ${s.duration_minutes} min`);

  return issues;
}

/** Prose fields of a storyline, labelled by path, for claims linting. */
export function storylineProse(s: Storyline): { field: string; text: string }[] {
  return [
    { field: "title", text: s.title },
    { field: "audience.situation", text: s.audience.situation },
    ...s.audience.priorities.map((text, i) => ({ field: `audience.priorities[${i}]`, text })),
    ...s.agenda.flatMap((item) => [
      { field: `agenda.${item.id}.title`, text: item.title },
      { field: `agenda.${item.id}.heading`, text: item.heading ?? "" },
      { field: `agenda.${item.id}.talk_track`, text: item.talk_track ?? "" },
      ...demoProse(item),
      ...stringLeaves(item.slide, `agenda.${item.id}.slide`),
    ]),
    { field: "next_step.description", text: s.next_step.description },
    ...s.prep_checklist.map((text, i) => ({ field: `prep_checklist[${i}]`, text })),
    ...s.discovery_questions.map((text, i) => ({ field: `discovery_questions[${i}]`, text })),
  ];
}

/** Every string inside slide parameters, except chart queries (simulator criteria, not prose). */
function stringLeaves(value: unknown, field: string): { field: string; text: string }[] {
  if (typeof value === "string") return field.endsWith("_query") ? [] : [{ field, text: value }];
  if (Array.isArray(value)) return value.flatMap((v, i) => stringLeaves(v, `${field}[${i}]`));
  if (value && typeof value === "object")
    return Object.entries(value).flatMap(([k, v]) => stringLeaves(v, `${field}.${k}`));
  return [];
}

function nullPaths(value: unknown, field: string): string[] {
  if (value === null || value === undefined) return [field];
  if (Array.isArray(value)) return value.flatMap((v, i) => nullPaths(v, `${field}[${i}]`));
  if (typeof value === "object") return Object.entries(value).flatMap(([k, v]) => nullPaths(v, `${field}.${k}`));
  return [];
}

function demoProse(item: Storyline["agenda"][number]): { field: string; text: string }[] {
  const d = item.demo;
  if (!d) return [];
  const f = `agenda.${item.id}.demo`;
  return [
    { field: `${f}.say`, text: d.say },
    ...d.show.map((text, i) => ({ field: `${f}.show[${i}]`, text })),
    { field: `${f}.ask`, text: d.ask ?? "" },
    ...d.if_asked.flatMap((x, i) => [
      { field: `${f}.if_asked[${i}].q`, text: x.q },
      { field: `${f}.if_asked[${i}].a`, text: x.a },
    ]),
    { field: `${f}.transition`, text: d.transition ?? "" },
  ];
}

/** The leave-behind draft as prose, for the stricter account-page lint. */
export function leaveBehindProse(s: Storyline): { field: string; text: string }[] {
  const lb = s.leave_behind;
  if (!lb) return [];
  return [
    { field: "leave_behind.headline", text: lb.headline },
    { field: "leave_behind.summary", text: lb.summary },
    ...lb.next_steps.map((n, i) => ({ field: `leave_behind.next_steps[${i}].action`, text: n.action })),
  ];
}
