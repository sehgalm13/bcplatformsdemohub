import Link from "next/link";

/** The two pages of synthetic data, one tab each. */
export function DataTabs({ current }: { current: "catalog" | "patients" }) {
  return (
    <nav className="si-views admin-tabs" aria-label="Synthetic data" data-testid="data-tabs">
      <Link href="/data" aria-current={current === "catalog" ? "page" : undefined}>
        Data catalog
      </Link>
      <Link href="/data/patients" aria-current={current === "patients" ? "page" : undefined}>
        Detailed patients
      </Link>
    </nav>
  );
}
