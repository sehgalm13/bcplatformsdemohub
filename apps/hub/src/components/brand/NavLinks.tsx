"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** Header navigation; the current section is marked for screen readers and styled. */
export function NavLinks({ links }: { links: { href: string; label: string }[] }) {
  const path = usePathname();
  const current = (href: string) => (href === "/" ? path === "/" || path.startsWith("/storylines") : path.startsWith(href));
  return (
    <nav>
      {links.map((l) => (
        <Link key={l.href} href={l.href} aria-current={current(l.href) ? "page" : undefined}>
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
