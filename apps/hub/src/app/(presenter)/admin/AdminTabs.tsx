import Link from "next/link";

/** The two admin pages, one tab each. */
export function AdminTabs({ current }: { current: "uploads" | "users" }) {
  return (
    <nav className="si-views admin-tabs" aria-label="Admin pages" data-testid="admin-tabs">
      <Link href="/admin/uploads" aria-current={current === "uploads" ? "page" : undefined}>
        Uploads
      </Link>
      <Link href="/admin/users" aria-current={current === "users" ? "page" : undefined}>
        Users
      </Link>
    </nav>
  );
}
