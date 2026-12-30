"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

/** A menu that changes one part of the page's address and keeps the place on the page. */
export function PatientMenu({ label, name, value, query, options, testId }: { label: string; name: string; value: string; query: Record<string, string>; options: { id: string; name: string; group?: string }[]; testId: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const groups = [...new Set(options.map((o) => o.group ?? ""))];
  const list = (g: string) => options.filter((o) => (o.group ?? "") === g).map((o) => <option key={o.id} value={o.id}>{o.name}</option>);
  return (
    <label className="dp-menu" aria-busy={busy}>
      {label}{" "}
      <select value={value} data-testid={testId} onChange={(e) => { const v = e.target.value; start(() => router.push(`/data/patients?${new URLSearchParams({ ...query, [name]: v })}`, { scroll: false })); }}>
        {groups.map((g) => (g ? <optgroup key={g} label={g}>{list(g)}</optgroup> : list(g)))}
      </select>
    </label>
  );
}
