import type { RawFile } from "@/lib/raw-pack";
import type { Fate } from "@/lib/raw-trace-model";
import type { RawStory } from "@/lib/raw-story-model";

export const n = (x: number) => x.toLocaleString("en-GB");
export const plural = (k: number, one: string, many = `${one}s`) => `${n(k)} ${k === 1 ? one : many}`;

export const FATE_LABEL: Record<Fate | "left", string> = { same: "Same code", changed: "New standard code", visit: "Visit of its kind", aside: "Kept aside", left: "Left out on purpose" };
export const FATE_HINT: Record<Fate | "left", string> = {
  same: "OMOP has the record under its original code",
  changed: "OMOP has the record under another standard code; the original stays beside it",
  visit: "OMOP keeps a visit by its kind (outpatient, emergency, hospital), not by its code; several of one day or stay are one",
  aside: "The code found no match in this conversion, so there is no record in OMOP. Nothing is guessed",
  left: "Social questions, such as income or housing: not needed for research, counted only",
};
export const FateTag = ({ fate }: { fate: Fate }) => (
  <span className={`us-tag us-${fate}`} title={FATE_HINT[fate]}>
    {FATE_LABEL[fate]}
  </span>
);
export const labelOf = (s: RawStory, f: RawFile) => s.files.find((x) => x.file === f)!.label;

/** A bar of what became of the records, with its meaning in words beside or above it. */
export function FateBar({ fates, left, rows }: { fates: Record<Fate, number>; left: number; rows: number }) {
  const parts = ([["same", fates.same], ["changed", fates.changed], ["visit", fates.visit], ["aside", fates.aside], ["left", left]] as const).filter(([, k]) => k > 0);
  return (
    <span className="us-bar" role="img" aria-label={parts.map(([f, k]) => `${FATE_LABEL[f]}: ${n(k)}`).join(", ")}>
      {parts.map(([f, k]) => (
        <i key={f} className={`us-${f}`} style={{ width: `${(100 * k) / rows}%` }} title={`${FATE_LABEL[f]}: ${n(k)}`} />
      ))}
    </span>
  );
}

/** One of two or more choices, as buttons. */
export function Choice<T extends string>({ value, options, onPick, label, testId }: { value: T; options: { id: T; name: string }[]; onPick: (v: T) => void; label: string; testId?: string }) {
  return (
    <span className="us-choice" role="group" aria-label={label} data-testid={testId}>
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onPick(o.id)}>
          {o.name}
        </button>
      ))}
    </span>
  );
}

export type Part = "records" | "quality";
/** Steps 5 and 6 have two parts: the conversion, and the quality of the data itself. */
export const PartChoice = ({ part, pick, names, label }: { part: Part; pick: (p: Part) => void; names: [string, string]; label: string }) => (
  <p className="us-top">
    <Choice value={part} onPick={pick} label={label} testId="us-part" options={[{ id: "records", name: names[0] }, { id: "quality", name: names[1] }]} />
  </p>
);
