/**
 * Reads a research question typed in plain words and turns it into simulator criteria, by keyword
 * matching against the synthetic config. No AI: every match is returned with the words it came
 * from, so the page can show exactly how the question was read. Pure; unit-tested.
 */

export interface PromptVocabulary {
  indications: {
    id: string;
    name: string;
    aliases: string[];
    stages: string[];
    subtypes: string[];
    biomarkers: { id: string; name: string; labels: { positive: string; negative: string } }[];
    treatments: { id: string; name: string }[];
  }[];
  countries: { code: string; name: string }[];
}

export interface PromptMatch {
  /** The words in the prompt. */
  text: string;
  start: number;
  /** How they were read. */
  meaning: string;
  kind: "indication" | "stage" | "subtype" | "biomarker" | "age" | "country" | "treatment";
}

export interface PromptReading {
  indication: string | null;
  countries: string[];
  stages: string[];
  subtypes: string[];
  biomarkers: { id: string; status: "tested" | "positive" | "negative" }[];
  treatment: string | null;
  minAge: number | null;
  maxAge: number | null;
  matches: PromptMatch[];
  /** Why the prompt cannot be answered, if it cannot. */
  problem: string | null;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const ROMAN = ["I", "II", "III", "IV"];
const COUNTRY_ALIASES: Record<string, string[]> = { GB: ["UK", "Britain", "England"], US: ["USA", "United States", "America"] };

export function readPrompt(text: string, vocab: PromptVocabulary): PromptReading {
  const out: PromptReading = {
    indication: null,
    countries: [],
    stages: [],
    subtypes: [],
    biomarkers: [],
    treatment: null,
    minAge: null,
    maxAge: null,
    matches: [],
    problem: null,
  };
  const taken: [number, number][] = [];
  const free = (a: number, b: number) => !taken.some(([x, y]) => a < y && b > x);
  const find = (word: string, flags = "i") => {
    const re = new RegExp(`(?<![\\w-])${esc(word)}(?![\\w])`, flags);
    const m = re.exec(text);
    return m && free(m.index, m.index + m[0].length) ? m : null;
  };
  const take = (m: RegExpExecArray | { index: number; 0: string }, meaning: string, kind: PromptMatch["kind"]) => {
    taken.push([m.index, m.index + m[0].length]);
    out.matches.push({ text: m[0], start: m.index, meaning, kind });
  };

  // Indication: the longest name or alias that appears.
  const candidates = vocab.indications
    .flatMap((i) => [i.name, ...i.aliases].map((w) => ({ i, w })))
    .sort((a, b) => b.w.length - a.w.length);
  for (const { i, w } of candidates) {
    const m = find(w, w === w.toUpperCase() && w.length <= 4 ? "" : "i");
    if (m) {
      out.indication = i.id;
      take(m, i.name, "indication");
      break;
    }
  }
  const ind = vocab.indications.find((i) => i.id === out.indication);
  if (!ind) {
    out.problem = "Name an indication, for example non-small cell lung cancer, breast cancer or type 2 diabetes.";
    return out;
  }

  // Stages: "stage II or III", "stage III-IV", "stages I to III"; "metastatic" is stage IV.
  if (ind.stages.length) {
    const re = /\bstages?\s+(IV|III|II|I)((?:\s*(?:,|or|and|to|-|–)\s*(?:IV|III|II|I)\b)*)/i;
    const m = re.exec(text);
    if (m && free(m.index, m.index + m[0].length)) {
      const parts = m[0].replace(/^stages?\s+/i, "").split(/\s*(,|or|and|to|-|–)\s*/i);
      const set = new Set<string>();
      for (let k = 0; k < parts.length; k += 2) {
        const r = parts[k].toUpperCase();
        const sep = parts[k - 1]?.toLowerCase();
        if ((sep === "to" || sep === "-" || sep === "–") && set.size) {
          const from = ROMAN.indexOf([...set].at(-1)!);
          for (let x = from; x <= ROMAN.indexOf(r); x++) set.add(ROMAN[x]);
        } else set.add(r);
      }
      out.stages = [...set].filter((s) => ind.stages.includes(s));
      take(m, `Stage ${out.stages.join(" or ")}`, "stage");
    } else {
      const meta = find("metastatic");
      if (meta && ind.stages.includes("IV")) {
        out.stages = ["IV"];
        take(meta, "Stage IV", "stage");
      }
    }
  }

  // Subtypes, by name.
  for (const s of ind.subtypes) {
    const m = find(s);
    if (m) {
      out.subtypes.push(s);
      take(m, s, "subtype");
    }
  }

  // Biomarkers: name, first word of the name, or id; then a result in the next few words.
  for (const b of ind.biomarkers) {
    const words = [b.name, b.name.split(" ")[0], b.id.toUpperCase()].filter((w, k, a) => w.length >= 2 && a.indexOf(w) === k);
    let m: RegExpExecArray | null = null;
    for (const w of words) if ((m = find(w))) break;
    if (!m) continue;
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 40);
    const before = text.slice(Math.max(0, m.index - 12), m.index);
    const neg = [b.labels.negative, "negative", "not detected", "wild-type", "wild type", "-negative"];
    const pos = [b.labels.positive, "positive", "detected", "mutated", "mutation detected", "+", "-positive", "high"];
    const hit = (list: string[], s: string) =>
      list
        .map((w) => ({ w, at: s.toLowerCase().indexOf(w.toLowerCase()) }))
        .filter((x) => x.at >= 0 && x.at < 30)
        .sort((x, y) => x.at - y.at || y.w.length - x.w.length)[0];
    const n = hit(neg, after);
    const p = hit(pos, after);
    const t = /^\s*(tested|testing)/i.test(after) || /tested for\s*$/i.test(before);
    let status: "tested" | "positive" | "negative" = "positive";
    let end = m.index + m[0].length;
    if (n && (!p || n.at <= p.at || n.w.toLowerCase().includes(p.w.toLowerCase()))) {
      status = "negative";
      end += n.at + n.w.length;
    } else if (p) {
      end += p.at + p.w.length;
    } else if (t) status = "tested";
    out.biomarkers.push({ id: b.id, status });
    const span = { index: m.index, 0: text.slice(m.index, end) };
    const label = status === "tested" ? `${b.name} tested` : `${b.name} ${status === "positive" ? b.labels.positive : b.labels.negative}`;
    take(span, label, "biomarker");
  }

  // Age: "aged 40 to 70", "40-70 years", "over 65", "65 or older", "under 50".
  const range = /\b(?:aged\s+)?(\d{2})\s*(?:to|-|–)\s*(\d{2,3})(?:\s*years?(?:\s*old)?)?/i.exec(text);
  if (range && free(range.index, range.index + range[0].length)) {
    out.minAge = Number(range[1]);
    out.maxAge = Number(range[2]);
    take(range, `Aged ${out.minAge}-${out.maxAge}`, "age");
  } else {
    const over = /\b(?:over|older than|above|aged)\s+(\d{2})\b|\b(\d{2})\s*(?:\+|or older|and over)/i.exec(text);
    if (over && free(over.index, over.index + over[0].length)) {
      out.minAge = Number(over[1] ?? over[2]);
      take(over, `Aged ${out.minAge}+`, "age");
    }
    const under = /\b(?:under|younger than|below)\s+(\d{2})\b/i.exec(text);
    if (under && free(under.index, under.index + under[0].length)) {
      out.maxAge = Number(under[1]) - 1;
      take(under, `Aged up to ${out.maxAge}`, "age");
    }
  }

  // Countries: names, and a few common short forms.
  for (const c of vocab.countries) {
    for (const w of [c.name, ...(COUNTRY_ALIASES[c.code] ?? [])]) {
      const m = find(w, w.length <= 3 ? "" : "i");
      if (m) {
        out.countries.push(c.code);
        take(m, c.name, "country");
        break;
      }
    }
  }

  // First-line treatment, by name.
  for (const t of [...ind.treatments].sort((a, b) => b.name.length - a.name.length)) {
    const m = find(t.name);
    if (m) {
      out.treatment = t.id;
      take(m, `First line: ${t.name}`, "treatment");
      break;
    }
  }

  out.matches.sort((a, b) => a.start - b.start);
  return out;
}
