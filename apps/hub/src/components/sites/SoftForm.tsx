"use client";

import { useRouter } from "next/navigation";
import { useTransition, type ReactNode } from "react";

/** A filter form (GET) that changes the page in place: what stands above it, such as the map, stays, and so does the scroll position. Works as a plain form without scripts. */
export function SoftForm({ action, className, testId, children }: { action: string; className: string; testId: string; children: ReactNode }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  return (
    <form
      method="get"
      action={action}
      className={className}
      data-testid={testId}
      aria-busy={busy}
      onSubmit={(e) => {
        e.preventDefault();
        const p = new URLSearchParams();
        for (const [k, v] of new FormData(e.currentTarget)) if (typeof v === "string" && v.trim()) p.append(k, v.trim());
        start(() => router.push(`${action}?${p}`, { scroll: false }));
      }}
    >
      {children}
    </form>
  );
}
