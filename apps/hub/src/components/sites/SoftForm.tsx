"use client";

import { useRouter } from "next/navigation";
import { useTransition, type ComponentProps, type ReactNode } from "react";

/** Two addresses that ask for the same, whatever the order of their parts; empty parts do not count. */
const same = (a: URLSearchParams, b: URLSearchParams) => {
  const key = (p: URLSearchParams) => JSON.stringify([...p].filter(([k, v]) => v && k !== "page" && k !== "view").map(([k, v]) => `${k}=${v}`).sort());
  return key(a) === key(b);
};

/** A filter form (GET) that changes the page in place: what stands above it, such as the map, stays, and so does the scroll position. Works as a plain form without scripts. */
export function SoftForm({ action, className, testId, id, usual, children }: { action: string; className: string; testId: string; /** For a menu elsewhere on the page that belongs to it (`FormMenu`). */ id?: string; /** Values that need not be said in the address, by field. */ usual?: Record<string, string>; children: ReactNode }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  return (
    <form
      method="get"
      action={action}
      id={id}
      className={className}
      data-testid={testId}
      aria-busy={busy}
      onSubmit={(e) => {
        e.preventDefault();
        const p = new URLSearchParams();
        for (const [k, v] of new FormData(e.currentTarget)) if (typeof v === "string" && v.trim() && usual?.[k] !== v) p.append(k, v.trim());
        // Nothing changed: nothing to load, and the bar at the top of the window is not left waiting for a page that does not
        // come. While another page is still on its way, going back to this one is a change.
        if (!busy && same(p, new URLSearchParams(location.search))) return void window.dispatchEvent(new Event("pageshow"));
        start(() => router.push(`${action}?${p}`, { scroll: false }));
      }}
    >
      {children}
    </form>
  );
}

/** A menu that belongs to a filter form elsewhere on the page (`form`: its id) and sends it as soon as it changes. */
export function FormMenu(props: ComponentProps<"select">) {
  return <select {...props} onChange={(e) => e.currentTarget.form?.requestSubmit()} />;
}
