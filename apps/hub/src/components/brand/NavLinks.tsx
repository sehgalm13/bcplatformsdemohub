"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";

export interface NavGroup {
  label: string;
  /** `section`: the path prefix the link stands for, when it is not the link's own path (Admin: every /admin page). */
  links: { href: string; label: string; section?: string }[];
}

/** Header navigation in labelled groups; the current section is marked for screen readers and styled. */
export function NavLinks({ groups }: { groups: NavGroup[] }) {
  return (
    <Suspense fallback={<Links groups={groups} study={false} />}>
      <Here groups={groups} />
    </Suspense>
  );
}
/** Site Intelligence searching for a feasibility study is a part of Feasibility. */
function Here({ groups }: { groups: NavGroup[] }) {
  return <Links groups={groups} study={useSearchParams().has("study")} />;
}
function Links({ groups, study }: { groups: NavGroup[]; study: boolean }) {
  const at = usePathname();
  const path = study && at === "/sites" ? "/feasibility" : at;
  const current = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`));
  return (
    <nav aria-label="Main">
      {groups.map((g) => (
        <div key={g.label} className="nav-group" role="group" aria-label={g.label}>
          <span className="nav-group-label" aria-hidden="true">
            {g.label}
          </span>
          {g.links.map((l) => (
            <Link key={l.href} href={l.href} aria-current={current(l.section ?? l.href) ? "page" : undefined}>
              {l.label}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}
