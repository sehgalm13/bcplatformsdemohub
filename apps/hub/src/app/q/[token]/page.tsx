import type { Metadata } from "next";
import { PRE_COMMENT_MAX } from "@demo-hub/content";
import { Logo } from "@/components/brand/Logo";
import { getEhds } from "@/lib/ehds";
import { resolvePreLink } from "@/lib/preassessment";
import { PreForm } from "./PreForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "EHDS readiness pre-assessment",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

/**
 * Client pre-assessment. Public route: the link token is the only credential. Shows only the
 * organisation's name and the plain-words questions; nothing internal.
 */
export default async function PreAssessmentPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ done?: string }> }) {
  const { token } = await params;
  const { done } = await searchParams;
  const link = await resolvePreLink(token, !done);
  const c = getEhds();
  const band = (
    <header className="prospect-brand">
      <Logo height={26} />
    </header>
  );
  if (!link) {
    // Same response for unknown, expired, revoked and blocked links.
    return (
      <div className="prospect">
        {band}
        <main>
          <div className="card" data-testid="link-unavailable">
            <h1>This link is not available</h1>
            <p>It may have expired. Please contact your BC Platforms team for a new link.</p>
          </div>
        </main>
      </div>
    );
  }
  if (done) {
    return (
      <div className="prospect">
        {band}
        <main>
          <div className="card" data-testid="pre-thanks">
            <h1>Thank you</h1>
            <p>Your answers have been sent to the BC Platforms team working with {link.organisation}. They will be discussed in the workshops.</p>
          </div>
        </main>
      </div>
    );
  }
  const domains = c.model.domains
    .map((d) => ({ id: d.id, name: d.name, questions: d.questions.filter((q) => q.pre).map((q) => ({ id: q.id, plain: q.plain })) }))
    .filter((d) => d.questions.length);
  return (
    <div className="prospect pq">
      {band}
      <main>
        <p className="muted">EHDS readiness pre-assessment for {link.organisation}</p>
        <h1>How ready are we today?</h1>
        <p>
          This short questionnaire is the first step of your EHDS Readiness Assessment with BC Platforms. Answer from your own experience;
          &ldquo;Don&apos;t know&rdquo; is a useful answer. It takes about ten minutes. Your answers are shared with the BC Platforms team and
          discussed in the workshops; we ask for your role only, not your name.
        </p>
        <PreForm
          token={token}
          roles={c.model.respondent_roles}
          scale={c.model.pre_scale.map((p) => ({ id: p.id, label: p.label }))}
          domains={domains}
          commentMax={PRE_COMMENT_MAX}
        />
      </main>
      <footer>Private questionnaire prepared by BC Platforms for {link.organisation}. Please do not forward this link outside your organisation.</footer>
    </div>
  );
}
