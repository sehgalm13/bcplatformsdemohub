import type { Metadata } from "next";
import { Logo } from "@/components/brand/Logo";
import { toPublicAccountPage, type PublicAccountPage } from "@/lib/account-page";
import { PublicReadinessView } from "@/components/ehds/PublicReadinessView";
import { FeasibilityReportView } from "@/components/feasibility/FeasibilityReportView";
import type { PublicFeasibility } from "@/lib/feasibility-report-model";
import { db } from "@/lib/db";
import { publicReadiness, type PublicReadiness } from "@/lib/readiness";
import { hashToken, isWellFormedToken } from "@/lib/tokens";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Your BC Platforms follow-up",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

/**
 * Prospect leave-behind. Public route: the link token is the only credential.
 * Renders a PublicAccountPage (allowlisted fields) and nothing else.
 */
async function resolve(raw: string): Promise<(PublicAccountPage & { readiness: PublicReadiness | null; feasibility: PublicFeasibility | null }) | null> {
  if (!isWellFormedToken(raw)) return null;
  const token = await db.accessToken.findUnique({
    where: { tokenHash: hashToken(raw) },
    include: { page: { include: { account: { select: { name: true } }, feasibilityReport: { select: { customer: true } } } } },
  });
  if (!token) return null;

  const outcome = token.revokedAt ? "revoked" : token.expiresAt < new Date() ? "expired" : "ok";
  await db.accessLog.create({ data: { tokenId: token.id, outcome } });
  if (outcome !== "ok") return null;

  const page = toPublicAccountPage({
    accountName: token.page.account.name,
    storylineId: token.page.storylineId,
    headline: token.page.headline,
    summary: token.page.summary,
    nextSteps: token.page.nextSteps,
  });
  // Published EHDS readiness results (allowlisted; null unless publishable).
  const readiness = token.page.engagementId ? await publicReadiness(token.page.engagementId) : null;
  // A published feasibility report: its frozen customer version (allowlisted fields only).
  const feasibility = (token.page.feasibilityReport?.customer ?? null) as unknown as PublicFeasibility | null;
  return { ...page, readiness, feasibility };
}

export default async function ProspectPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const page = await resolve(token);

  if (!page) {
    // Same response for unknown, expired and revoked links.
    return (
      <div className="prospect">
        <header className="prospect-brand">
          <Logo height={26} />
        </header>
        <main>
          <div className="card" data-testid="link-unavailable">
            <h1>This link is not available</h1>
            <p>It may have expired. Please contact your BC Platforms team for a new link.</p>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="prospect">
      <header className="prospect-brand">
        <Logo height={26} />
      </header>
      <main>
        <p className="muted">Prepared for {page.prospect}</p>
        <h1>{page.headline}</h1>
        <div className="card">
          <p style={{ whiteSpace: "pre-wrap" }}>{page.summary}</p>
        </div>
        {/* Published readiness results replace the meeting summary. */}
        {page.covered.length > 0 && !page.readiness && !page.feasibility && (
          <div className="card">
            <h2>What we covered</h2>
            <ul>
              {page.covered.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </div>
        )}
        {page.readiness && <PublicReadinessView r={page.readiness} />}
        {page.feasibility && (
          <div className="card" data-testid="prospect-feasibility">
            <h2>Feasibility report: {page.feasibility.title}</h2>
            <FeasibilityReportView r={page.feasibility} />
          </div>
        )}
        <div className="card">
          <h2>Next steps</h2>
          <table>
            <thead>
              <tr>
                <th>Action</th>
                <th>Owner</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {page.nextSteps.map((s, i) => (
                <tr key={i}>
                  <td>{s.action}</td>
                  <td>{s.owner}</td>
                  <td>{s.date}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>
      <footer>Private page prepared by BC Platforms for {page.prospect}. Please do not forward.</footer>
    </div>
  );
}
