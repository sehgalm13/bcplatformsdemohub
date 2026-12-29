import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Logo } from "@/components/brand/Logo";
import { SavedSearchView } from "@/components/sites/SavedSearchView";
import { addMember, linkContent } from "@/lib/saved-search";
import { presenterOrNull } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Shared search · BC Platforms",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

/**
 * A shared Site Intelligence search. Public route: the link is the only credential, and everything is shown (the user's
 * decision, December 2026). Without a hub account it only shows what was saved: nothing on it can start a search. Signed-in
 * presenters go to the search in the hub, where they can change it, run it again and share it back.
 */
export default async function SharedSearchPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [shared, me] = await Promise.all([linkContent(token), presenterOrNull()]);
  if (shared && me) {
    await addMember(shared.searchId, me, false);
    redirect(`/sites/saved/${shared.searchId}?v=${shared.version}`);
  }
  return (
    <div className="ss-public">
      <header className="prospect-brand">
        <Logo height={26} />
        {shared && (
          <a href={`/login?next=/s/${token}`} data-testid="ss-signin">
            Sign in to change this search
          </a>
        )}
      </header>
      {shared ? (
        <div className="si-app si-atlas" data-testid="ss-shared-page">
          <div className="sx-doc">
            <header className="sx-title">
              <div>
                <h1>{shared.snapshot!.title}</h1>
                <p className="muted">For {shared.customer}</p>
              </div>
            </header>
            <SavedSearchView
              snapshot={shared.snapshot}
              summary={shared.summary}
              overview={shared.overview}
              customer={shared.customer}
              background={shared.background}
              summaryNote={<p className="muted">No summary was written for this search. The results are below.</p>}
              comments={shared.comments}
              versions={shared.version}
            />
          </div>
        </div>
      ) : (
        // The same answer for unknown, expired and switched-off links.
        <main>
          <div className="card" data-testid="link-unavailable">
            <h1>This link is not available</h1>
            <p>It may have expired or been switched off. Please ask the person who shared it for a new link.</p>
          </div>
        </main>
      )}
    </div>
  );
}
