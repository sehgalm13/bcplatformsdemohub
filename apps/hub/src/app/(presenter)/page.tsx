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
    { value: home.journey.steps.length, label: "steps from request to follow-up" },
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
              <article key={o.name} className="home-offering">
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

/** Simple line icons, drawn in the current text colour. */
function Icon({ name }: { name: "simulator" | "patterns" | "data" | "slides" | "harmonize" | "explore" }) {
  const common = { width: 28, height: 28, viewBox: "0 0 28 28", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (name) {
    case "simulator":
      return (
        <svg {...common}>
          <rect x="3" y="5" width="22" height="4" rx="1.5" />
          <rect x="6.5" y="12" width="15" height="4" rx="1.5" />
          <rect x="10" y="19" width="8" height="4" rx="1.5" />
        </svg>
      );
    case "patterns":
      return (
        <svg {...common}>
          <rect x="9" y="3" width="10" height="6" rx="1.5" />
          <circle cx="5" cy="22" r="3" />
          <circle cx="14" cy="22" r="3" />
          <circle cx="23" cy="22" r="3" />
          <path d="M12 9.5 6.5 19M14 9.5V19M16 9.5 21.5 19" />
        </svg>
      );
    case "data":
      return (
        <svg {...common}>
          <rect x="3.5" y="4.5" width="21" height="19" rx="2" />
          <path d="M3.5 10h21M3.5 15.5h21M11 10v13.5" />
        </svg>
      );
    case "explore":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="7.5" />
          <path d="M17.5 17.5 24 24M8.5 14V11M12 14V8.5M15.5 14v-2" />
        </svg>
      );
    case "harmonize":
      return (
        <svg {...common}>
          <path d="M4 6h5M4 14h7M4 22h5" />
          <path d="M9 6c5 0 5 8 10 8M11 14h8M9 22c5 0 5-8 10-8" />
          <rect x="19" y="10" width="6" height="8" rx="1.5" />
        </svg>
      );
    case "slides":
      return (
        <svg {...common}>
          <rect x="3" y="4" width="22" height="15" rx="2" />
          <path d="M14 19v4M9 24h10M8 14l4-4 3 3 5-5" />
        </svg>
      );
  }
}
