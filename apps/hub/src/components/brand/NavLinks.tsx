"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export interface NavGroup {
  label: string;
  /** `sections`: the path prefixes the link stands for, when it is not only its own path (Admin: every /admin page; Site Intelligence: feasibility studies too). */
  links: { href: string; label: string; sections?: string[] }[];
}

/** Header navigation in labelled groups; the current section is marked for screen readers and styled. */
export function NavLinks({ groups }: { groups: NavGroup[] }) {
  const path = usePathname();
  const current = (l: NavGroup["links"][number]) => (l.sections ?? [l.href]).some((href) => path === href || path.startsWith(`${href}/`));
  return (
    <nav aria-label="Main">
      {groups.map((g) => (
        <div key={g.label} className="nav-group" role="group" aria-label={g.label}>
          <span className="nav-group-label" aria-hidden="true">
            {g.label}
          </span>
          {g.links.map((l) => (
            <Link key={l.href} href={l.href} aria-current={current(l) ? "page" : undefined}>
              {l.label}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}
