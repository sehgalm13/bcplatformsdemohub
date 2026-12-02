import Link from "next/link";
import { signOut } from "@/auth";
import { requirePresenter } from "@/lib/session";

async function doSignOut() {
  "use server";
  await signOut({ redirectTo: "/login" });
}

/** Everything under (presenter) is internal and requires sign-in. */
export default async function PresenterLayout({ children }: { children: React.ReactNode }) {
  const email = await requirePresenter();
  return (
    <>
      <header className="top">
        <span className="brand">Demo Hub</span>
        <nav>
          <Link href="/">Storylines</Link>
          <Link href="/simulator">Feasibility simulator</Link>
          <Link href="/accounts">Account pages</Link>
        </nav>
        <span className="who">{email}</span>
        <form action={doSignOut}>
          <button className="secondary" type="submit">Sign out</button>
        </form>
      </header>
      <main>{children}</main>
    </>
  );
}
