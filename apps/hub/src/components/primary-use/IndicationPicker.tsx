"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** Pick the indication; the page reloads with ?indication=<id> (other query values kept). */
export function IndicationPicker({ value, options, testId = "pu-indication" }: { value: string; options: { id: string; name: string }[]; testId?: string }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  return (
    <label className="ev-picker">
      Indication:{" "}
      <select
        value={value}
        data-testid={testId}
        onChange={(e) => {
          const q = new URLSearchParams(params.toString());
          q.set("indication", e.target.value);
          router.push(`${path}?${q.toString()}`, { scroll: false });
        }}
      >
        {options.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </select>
    </label>
  );
}
