import Link from "next/link";
import { Suspense } from "react";
import { NavProgress } from "@/components/NavProgress";
import { signOut } from "@/auth";
import { Logo } from "@/components/brand/Logo";
import { NavLinks } from "@/components/brand/NavLinks";
import { requirePresenter, requireSignedIn } from "@/lib/session";

async function doSignOut() {
  "use server";
  await signOut({ redirectTo: "/login" });
}

/** Everything under (presenter) is internal and requires sign-in. */
export default async function PresenterLayout({ children }: { children: React.ReactNode }) {
  await requirePresenter();
  const me = await requireSignedIn();
  return (
    <>
      <Suspense fallback={null}>
        <NavProgress />
      </Suspense>
      <a className="skip-link" href="#content">
        Skip to the content
      </a>
      <header className="top">
        <Link href="/" className="brand" aria-label="BC Platforms Demo Hub, home">
          <Logo />
          <span className="brand-product">Demo Hub</span>
        </Link>
        <NavLinks
          groups={[
            {
              label: "Prepare",
              links: [
                { href: "/storylines", label: "Storylines" },
                { href: "/slides", label: "Slides" },
                { href: "/accounts", label: "Accounts" },
                { href: "/partners", label: "Data partners" },
                { href: "/sites", label: "Site Intelligence", sections: ["/sites", "/feasibility"] },
                ...(me.isAdmin ? [{ href: "/admin/uploads", label: "Admin", sections: ["/admin"] }] : []),
              ],
            },
            {
              label: "Demos",
              links: [
                { href: "/simulator", label: "Simulator" },
                { href: "/data", label: "Data" },
                { href: "/patterns", label: "Patterns" },
                { href: "/unify", label: "BC Unify" },
                { href: "/catalyst", label: "BC Catalyst" },
                { href: "/ehds", label: "EHDS" },
              ],
            },
          ]}
        />
        <Link className="who" href="/password" title="Change password">
          <span className="who-avatar" aria-hidden="true">
            {me.username.slice(0, 1).toUpperCase()}
          </span>
          <span className="who-name">{me.username}</span>
        </Link>
        <form action={doSignOut}>
          <button className="secondary" type="submit">
            Sign out
          </button>
        </form>
      </header>
      <main id="content" tabIndex={-1}>{children}</main>
    </>
  );
}
