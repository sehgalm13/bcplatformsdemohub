"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { DemoPicker } from "@/components/DemoPicker";
import type { DetailedChoices, DetailedView } from "@/lib/unify";

/** Pick the indication or a detailed patient; the page reloads with ?indication= or ?patient= (other query values kept). */
export function IndicationPicker({ value, options, choices, detailed, testId = "pu-indication" }: { value: string; options: { id: string; name: string }[]; choices: DetailedChoices; detailed?: DetailedView; testId?: string }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  return (
    <DemoPicker
      value={value}
      options={options}
      choices={choices}
      detailed={detailed}
      testId={testId}
      onPick={(pick) => {
        const q = new URLSearchParams(params.toString());
        q.delete("indication");
        q.delete("patient");
        for (const [k, v] of Object.entries(pick)) q.set(k, v);
        router.push(`${path}?${q.toString()}`, { scroll: false });
      }}
    />
  );
}
