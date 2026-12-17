import { notFound } from "next/navigation";
import { Logo } from "@/components/brand/Logo";
import { db } from "@/lib/db";
import { KIND_LABEL, codeLines, valuesText } from "@/lib/feasibility-model";
import type { Metric, PackItem } from "@/lib/feasibility-partner-model";
import { requirePresenter } from "@/lib/session";
import { PrintReport } from "../report/PrintReport";

export const dynamic = "force-dynamic";

/** The query pack for one partner, printable: the criteria as frozen and exactly the counts to return. */
export default async function PackPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ sp?: string }> }) {
  await requirePresenter();
  const { id } = await params;
  const { sp: spId } = await searchParams;
  const [study, pack, sp] = await Promise.all([
    db.feasibilityStudy.findUnique({ where: { id }, select: { title: true, protocolRef: true } }),
    db.feasibilityPack.findFirst({ where: { studyId: id }, orderBy: { version: "desc" } }),
    db.feasibilityStudyPartner.findFirst({ where: { id: spId ?? "", studyId: id }, include: { partner: true } }),
  ]);
  if (!study || !pack || !sp) notFound();
  const items = pack.items as unknown as PackItem[];
  const metrics = pack.metrics as unknown as Metric[];
  return (
    <div className="rp fz-rp" data-testid="fz-pack-page">
      <nav className="rp-tools no-print">
        <PrintReport />
        <span className="small muted">Send this, with the CSV template, by the partner&apos;s usual route.</span>
      </nav>
      <section className="rp-cover rp-section">
        <div className="rp-band">
          <Logo height={30} />
        </div>
        <p className="eyebrow-hub">Feasibility query pack v{pack.version}</p>
        <h1>{study.title}</h1>
        <p className="rp-org">For {sp.partner.name}</p>
        <p>Please return aggregate counts only, never patient-level records. Write &lt;10 for any count from 1 to 9. Leave a count empty if your data cannot give it, and tell us why.</p>
      </section>
      <section className="fzr-section">
        <h2>Criteria, in the order to count them</h2>
        <table>
          <thead>
            <tr>
              <th scope="col">Kind</th>
              <th scope="col">Criterion</th>
              <th scope="col">Details</th>
              <th scope="col">Codes</th>
            </tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id}>
                <td className="small">{KIND_LABEL[i.kind]}</td>
                <td>{i.wording}</td>
                <td className="small">{[valuesText(i.values), i.window && `window: ${i.window}`, i.arm && `arm: ${i.arm}`].filter(Boolean).join(" · ") || "–"}</td>
                <td className="small fz-mono">{codeLines(i.codes).replace(/\n/g, "; ") || "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="fzr-section">
        <h2>Counts to return</h2>
        <table>
          <thead>
            <tr>
              <th scope="col">Key</th>
              <th scope="col">What to count</th>
              <th scope="col">Value</th>
            </tr>
          </thead>
          <tbody>
            {metrics.map((m) => (
              <tr key={m.key}>
                <td className="small fz-mono">{m.key}</td>
                <td>
                  {m.label}
                  {m.kind === "percent" ? " (%)" : m.kind === "number" ? " (number)" : ""}
                  {m.required ? "" : <span className="muted small"> (if available)</span>}
                </td>
                <td style={{ minWidth: 120 }}> </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
