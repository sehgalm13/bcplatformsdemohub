"use client";

import { useEffect, useRef, useState } from "react";
import { codeLabel, codeLines, codeLookupUrl } from "@/lib/feasibility-model";
import { CODE_SYSTEMS, codeProblem, type CodeSystem } from "@/lib/protocol-check";

/** An example per code system, for the input's placeholder. */
const CODE_EXAMPLE: Record<string, string> = { "ICD-10": "C34, C34.1", "ICD-10-CM": "C34.90", ATC: "L01EB02", LOINC: "21667-1", "SNOMED CT": "a SNOMED CT concept ID (digits)", OMOP: "an OMOP concept ID (digits)" };
import { codeKey } from "@/lib/feasibility-settle-model";

export interface EditorCode {
  system: string;
  code: string;
  /** ai (AI-suggested), checked (AI-suggested and checked) or user (typed by hand) */
  origin: string;
  /** What it stands for, in Claude's words */
  meaning?: string;
  cls: string;
  title: string;
}

interface Row extends EditorCode {
  checked: boolean;
}

/** A code the presenter typed ("Manually entered"): counts as confirmed. */
const typedRow = (c: { system: string; code: string }): Row => ({ ...c, origin: "user", cls: "fz-code fz-code-user", title: "Manually entered: typed by a person, counts as confirmed.", checked: false });

/** Codes typed in the box: "C34, C34.1" in the chosen system. */
const typed = (system: string, text: string) =>
  text
    .split(/[,;\s]+/)
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean)
    .map((code) => ({ system, code }));

/**
 * An item's codes as chips: pick the code system, type one or more codes and add them; × removes a
 * code, ✓ confirms an AI-suggested code once it has been looked up ("AI-suggested, manually confirmed";
 * undo takes it back). The form receives `codes` (one system per line, as the server reads them,
 * including codes typed but not yet added) and `checked` (the AI-suggested codes ticked). Nothing is
 * saved until the form is.
 */
export function CodeEditor({ codes, defaultSystem, disabled, need, find }: { codes: EditorCode[]; defaultSystem: string; disabled?: boolean; need?: { placeholder: string }; find?: { title: string; url: string } }) {
  const [rows, setRows] = useState<Row[]>(codes.map((c) => ({ ...c, checked: c.origin === "checked" })));
  const [system, setSystem] = useState<string>((CODE_SYSTEMS as readonly string[]).includes(defaultSystem) ? defaultSystem : "ICD-10");
  const [text, setText] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const hidden = useRef<HTMLInputElement>(null);

  const all = (extra: string) => {
    const list = rows.map((r) => ({ system: r.system, code: r.code }));
    for (const c of typed(system, extra)) if (!list.some((r) => r.system === c.system && r.code === c.code)) list.push(c);
    return codeLines(list);
  };

  // Codes typed but not added yet are saved too; a draft kept after a refused save comes back.
  useEffect(() => {
    const form = box.current?.closest("form");
    if (!form) return;
    const onData = (e: FormDataEvent) => e.formData.set("codes", all(input.current?.value ?? ""));
    const onRestored = () => {
      const lines = hidden.current?.value ?? "";
      if (lines === all("")) return;
      const kept: Row[] = [];
      for (const line of lines.split("\n")) {
        const m = line.match(/^([^:]+):\s*(.*)$/);
        if (!m) continue;
        for (const c of typed(m[1].trim(), m[2])) {
          const was = rows.find((r) => r.system === c.system && r.code === c.code);
          kept.push(was ?? typedRow(c));
        }
      }
      setRows(kept);
    };
    form.addEventListener("formdata", onData);
    form.addEventListener("fz-draft-restored", onRestored);
    return () => {
      form.removeEventListener("formdata", onData);
      form.removeEventListener("fz-draft-restored", onRestored);
    };
  });

  // Let a kept draft (KeepDraft) see chip changes, which are clicks rather than typing.
  useEffect(() => {
    box.current?.closest("form")?.dispatchEvent(new Event("input"));
  }, [rows]);

  const add = () => {
    const fresh = typed(system, text).filter((c) => !rows.some((r) => r.system === c.system && r.code === c.code));
    if (fresh.length) setRows([...rows, ...fresh.map(typedRow)]);
    setText("");
    input.current?.focus();
  };
  const problems = typed(system, text)
    .map((c) => ({ c, p: codeProblem(c.system as CodeSystem, c.code) }))
    .filter((x) => x.p);
  const isAi = (r: Row) => r.origin === "ai" || r.origin === "checked";
  const rowProblem = (r: Row) => (r.origin === "user" && !r.cls.includes("fz-code-bad") ? codeProblem(r.system as CodeSystem, r.code) : "");

  return (
    <div className="fz-codes-editor" ref={box} data-testid="fz-code-editor">
      <input type="hidden" name="codes" value={all("")} ref={hidden} data-keep="1" />
      <input type="hidden" name="checked" value={rows.filter((r) => isAi(r) && r.checked).map((r) => codeKey(r.system, r.code)).join("\n")} />
      {rows.length > 0 && (
        <ul className="fz-chips" aria-label="Codes">
          {rows.map((r) => {
            const url = codeLookupUrl(r.system, r.code);
            const bad = rowProblem(r);
            return (
              <li key={r.system + r.code} className={`${bad ? "fz-code fz-code-bad" : r.cls.replace(" fz-code-checked", "")} ${r.checked ? "fz-code-checked" : ""}`} title={bad || r.title} data-testid="fz-chip">
                <span>{bad ? `${r.system} ${r.code} · ${bad}` : r.cls.includes("fz-code-bad") ? `${r.system} ${r.code} · ${r.title.length < 40 ? r.title : "format problem"}` : codeLabel({ ...r, origin: isAi(r) ? (r.checked ? "checked" : "ai") : "user" })}</span>
                {url && (
                  <a href={url} target="_blank" rel="noreferrer noopener" className="fz-code-look" data-testid="fz-code-look" aria-label={`Look up ${r.system} ${r.code} (opens a new tab)`}>
                    look up ↗
                  </a>
                )}
                {!disabled && isAi(r) && !r.cls.includes("fz-code-bad") && (
                  <button type="button" className="fz-chip-btn" aria-pressed={r.checked} data-testid="fz-chip-check" aria-label={`${r.checked ? "Undo: " : ""}Confirm ${r.system} ${r.code} (looked up)`} onClick={() => setRows(rows.map((x) => (x === r ? { ...x, checked: !x.checked } : x)))}>
                    {r.checked ? "undo" : "✓ confirm"}
                  </button>
                )}
                {!disabled && (
                  <button type="button" className="fz-chip-btn" data-testid="fz-chip-remove" aria-label={`Remove ${r.system} ${r.code}`} onClick={() => setRows(rows.filter((x) => x !== r))}>
                    ×
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!disabled && (
        <div className="fz-code-add">
          <select value={system} onChange={(e) => setSystem(e.target.value)} aria-label="Code system">
            {CODE_SYSTEMS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <input
            ref={input}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
            aria-label="Code"
            className={need && !rows.length ? "fz-need" : ""}
            placeholder={need && !rows.length ? need.placeholder : `e.g. ${CODE_EXAMPLE[system] ?? "a code"} (several with commas)`}
          />
          <button type="button" className="secondary" onClick={add} data-testid="fz-code-add">
            Add code
          </button>
          {find && (
            <a href={find.url} target="_blank" rel="noreferrer noopener" className="small" data-testid="fz-gap-find">
              {find.title} <span aria-hidden="true">↗</span>
            </a>
          )}
        </div>
      )}
      {problems.length > 0 && (
        <p className="small fz-code-warn" role="status">
          {problems.map((x) => `${x.c.code}: ${x.p}`).join(" · ")}
        </p>
      )}
    </div>
  );
}
