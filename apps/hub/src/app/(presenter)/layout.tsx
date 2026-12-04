import Link from "next/link";
import { signOut } from "@/auth";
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
      <header className="top">
        <span className="brand">Demo Hub</span>
        <nav>
          <Link href="/">Storylines</Link>
          <Link href="/slides">Slides</Link>
          <Link href="/simulator">Feasibility simulator</Link>
          <Link href="/data">Data catalog</Link>
          <Link href="/patterns">Data access patterns</Link>
          <Link href="/accounts">Account pages</Link>
          <Link href="/requests">Requests</Link>
          {me.isAdmin && <Link href="/admin/users">Users</Link>}
        </nav>
        <Link className="who" href="/password" title="Change password">
          {me.username}
        </Link>
        <form action={doSignOut}>
          <button className="secondary" type="submit">
            Sign out
          </button>
        </form>
      </header>
      <main>{children}</main>
    </>
  );
}
