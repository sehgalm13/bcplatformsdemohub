"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

const LINKS = [
  { href: "/ehds/primary-use", label: "Overview", match: (p: string) => p === "/ehds/primary-use" },
  { href: "/ehds/primary-use/patient-summary", label: "Patient summary", patient: true, match: (p: string) => p.startsWith("/ehds/primary-use/patient-summary") },
  { href: "/ehds/primary-use/categories/e-prescriptions", label: "Other categories", patient: true, match: (p: string) => p.startsWith("/ehds/primary-use/categories") },
  { href: "/ehds/primary-use/roadmaps", label: "Integration roadmaps", match: (p: string) => p.startsWith("/ehds/primary-use/roadmaps") || p.startsWith("/ehds/primary-use/sample") },
];

/**
 * The header of every Primary use page: where you are, the offering's status (planned, on the
 * roadmap; never "available") and one menu for the four parts.
 */
export function PuNav() {
  const path = usePathname() ?? "";
  // The patient chosen on one of the two patient pages goes along to the other.
  const params = useSearchParams();
  const key = ["patient", "indication"].find((k) => params.get(k));
  const who = key ? `?${key}=${encodeURIComponent(params.get(key)!)}` : "";
  return (
    <div className="pu-top no-print" data-testid="pu-nav">
      <p className="eyebrow-hub pu-crumbs">
        <Link href="/ehds">EHDS</Link> · <Link href="/ehds/primary-use">Primary use</Link>{" "}
        <span className="pu-status-chip" data-testid="pu-status">
          Planned offering (roadmap)
        </span>
      </p>
      <nav className="pu-menu" aria-label="Primary use">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.patient ? l.href + who : l.href} aria-current={l.match(path) ? "page" : undefined}>
            {l.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
