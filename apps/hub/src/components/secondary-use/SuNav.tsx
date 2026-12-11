"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/ehds/secondary-use", label: "Overview", match: (p: string) => p === "/ehds/secondary-use" },
  { href: "/ehds/secondary-use/catalogue", label: "Dataset catalogue", match: (p: string) => p.startsWith("/ehds/secondary-use/catalogue") },
  { href: "/ehds/secondary-use/request", label: "Request to result", match: (p: string) => p.startsWith("/ehds/secondary-use/request") },
  { href: "/ehds/secondary-use/opt-out", label: "Opt-out impact", match: (p: string) => p.startsWith("/ehds/secondary-use/opt-out") },
];

/** The header of every Secondary use page: where you are, the status (planned, on the roadmap) and one menu. */
export function SuNav() {
  const path = usePathname() ?? "";
  return (
    <div className="pu-top no-print" data-testid="su-nav">
      <p className="eyebrow-hub pu-crumbs">
        <Link href="/ehds">EHDS</Link> · <Link href="/ehds/secondary-use">Secondary use</Link>{" "}
        <span className="pu-status-chip" data-testid="su-status">
          Planned offering (roadmap)
        </span>
      </p>
      <nav className="pu-menu" aria-label="Secondary use">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} aria-current={l.match(path) ? "page" : undefined}>
            {l.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
