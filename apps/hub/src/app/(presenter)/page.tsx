import { Icon, type IconName } from "@/components/brand/Icon";
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { loadHome, loadPatterns } from "@demo-hub/content";
import { getContent } from "@/lib/content";
import { requirePresenter } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Hub home: what the hub is for, how a demo comes together, and where to start. Text from content/home.yaml. */
export default async function Home({ searchParams }: { searchParams: Promise<{ password?: string }> }) {
  await requirePresenter();
  const { password } = await searchParams;
  const c = getContent();
  const home = loadHome(c.root);
  const patterns = loadPatterns(c.root).patterns.length;
  const stats = [
    { value: c.storylines.length, label: "storylines ready to present" },
    { value: patterns, label: "data access patterns, animated" },
    { value: home.journey.steps.length, label: "steps from preparation to follow-up" },
  ];

  return (
    <div className="home" data-testid="home">
      <section className="home-hero">
        <img className="home-hero-mark" src="/brand/bc-platforms-mark-green.png" alt="" aria-hidden="true" />
        <div className="home-inner">
          {password === "changed" && <p className="home-flash">Your password is saved.</p>}
          <p className="home-eyebrow">{home.hero.eyebrow}</p>
          <h1>{home.hero.title}</h1>
          <p className="home-lead">{home.hero.lead}</p>
          <div className="home-cta">
            <Link className="home-btn home-btn-primary" href={home.hero.primary.href}>
              {home.hero.primary.label} <span aria-hidden="true">→</span>
            </Link>
            <Link className="home-btn home-btn-ghost" href={home.hero.secondary.href}>
              {home.hero.secondary.label}
            </Link>
          </div>
          <dl className="home-stats">
            {stats.map((s) => (
              <div key={s.label}>
                <dt>{s.value}</dt>
                <dd>{s.label}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="home-section" aria-labelledby="home-journey">
        <div className="home-inner">
          <SectionHead id="home-journey" heading={home.journey.heading} intro={home.journey.intro} />
          <ol className="home-journey">
            {home.journey.steps.map((s, i) => (
              <li key={s.title}>
                <span className="home-step-n" aria-hidden="true">
                  {i + 1}
                </span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
                <Link className="home-link" href={s.link.href}>
                  {s.link.label} <span aria-hidden="true">→</span>
                </Link>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="home-section home-section-tint" aria-labelledby="home-offerings">
        <div className="home-inner">
          <SectionHead id="home-offerings" heading={home.offerings.heading} intro={home.offerings.intro} />
          <div className="home-offerings">
            {home.offerings.items.map((o) => (
              <article
                key={o.name}
                className={`home-offering${o.status === "roadmap" ? " home-offering-roadmap" : ""}`}
                data-testid={`home-offering-${o.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
              >
                <div className="home-offering-top">
                  <span className="home-tile-icon" aria-hidden="true">
                    <Icon name={offeringIcon(o.name)} />
                  </span>
                  {o.status && (
                    <span className={`home-status home-status-${o.status}`}>{o.status === "available" ? "Available today" : "Planned (roadmap)"}</span>
                  )}
                </div>
                <h3>{o.name}</h3>
                <p className="home-offering-text">{o.text}</p>
                {o.points.length > 0 && (
                  <ul>
                    {o.points.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                )}
                {o.link && (
                  <Link className="home-link" href={o.link.href}>
                    {o.link.label} <span aria-hidden="true">→</span>
                  </Link>
                )}
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="home-section" aria-labelledby="home-explore">
        <div className="home-inner">
          <SectionHead id="home-explore" heading={home.explore.heading} intro={home.explore.intro} />
          <div className="home-explore">
            {home.explore.items.map((x) => (
              <Link key={x.title} className="home-tile" href={x.link.href}>
                <span className="home-tile-icon" aria-hidden="true">
                  <Icon name={x.icon} />
                </span>
                <h3>{x.title}</h3>
                <p>{x.text}</p>
                <span className="home-link">
                  {x.link.label} <span aria-hidden="true">→</span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="home-section home-section-brand" aria-labelledby="home-principles">
        <div className="home-inner">
          <SectionHead id="home-principles" heading={home.principles.heading} intro={home.principles.intro} />
          <ol className="home-principles">
            {home.principles.items.map((p, i) => (
              <li key={p.title}>
                <span className="home-principle-n" aria-hidden="true">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div>
                  <h3>{p.title}</h3>
                  <p>{p.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <footer className="home-footer">
        <div className="home-inner">
          <p>{home.note}</p>
        </div>
      </footer>
    </div>
  );
}

function SectionHead({ id, heading, intro }: { id: string; heading: string; intro: string }) {
  return (
    <div className="home-section-head">
      <h2 id={id}>{heading}</h2>
      <p>{intro}</p>
    </div>
  );
}

/** An icon for each offering on the home page, by name (decoration only). */
function offeringIcon(name: string): IconName {
  if (/network/i.test(name)) return "network";
  if (/mosaic/i.test(name)) return "tre";
  if (/unify/i.test(name)) return "harmonize";
  if (/catalyst/i.test(name)) return "explore";
  if (/primary use/i.test(name)) return "hospital";
  if (/secondary use/i.test(name)) return "research";
  if (/ehds/i.test(name)) return "ehds";
  return "data";
}
