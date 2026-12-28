import type { ReactNode } from "react";
import { Logo } from "@/components/brand/Logo";
import { ART, loginArt } from "@/lib/login-art";

/** One leaf of the BC Platforms mark, as large as bcplatforms.com draws it: two sharp corners, two round ones. */
const LEAF = "M0 239 15 165C32 58 92 0 204 0H284L269 74C252 181 192 239 80 239Z";

/**
 * The frame of the pages before the hub (sign in, change password): BC Platforms' teal with the leaves of its mark, a globe of
 * connected data behind, the message on the left and the form on the right. The picture is decoration (`lib/login-art.ts`).
 */
export function AuthScene({ children }: { children: ReactNode }) {
  const box = { viewBox: `0 0 ${ART.width} ${ART.height}`, preserveAspectRatio: "xMidYMax slice", "aria-hidden": true, focusable: false } as const;
  return (
    <main className="auth">
      <div className="auth-art" aria-hidden="true">
        <svg {...box}>
          <defs>
            <linearGradient id="auth-leaf" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" className="auth-leaf-a" />
              <stop offset="1" className="auth-leaf-b" />
            </linearGradient>
            <radialGradient id="auth-sphere" gradientUnits="userSpaceOnUse" cx={ART.cx} cy={ART.cy} r={ART.r * 1.16}>
              <stop offset="0.55" className="auth-sphere-in" />
              <stop offset="0.86" className="auth-sphere-edge" />
              <stop offset="0.865" className="auth-glow-near" />
              <stop offset="0.91" className="auth-glow-mid" />
              <stop offset="1" className="auth-glow-far" />
            </radialGradient>
          </defs>
          <g fill="url(#auth-leaf)">
            <path d={LEAF} transform="translate(1338 -128) scale(1.35)" />
            <path d={LEAF} transform="translate(955 195) scale(1.35)" />
            <ellipse cx="1010" cy="96" rx="118" ry="100" transform="rotate(-32 1010 96)" />
          </g>
          <circle cx={ART.cx} cy={ART.cy} r={ART.r * 1.16} fill="url(#auth-sphere)" />
        </svg>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/login-globe.svg" alt="" />
        <svg {...box} className="auth-links">
          {loginArt.arcs.map((d, i) => (
            <g key={d}>
              <path d={d} className="auth-arc" />
              <path d={d} pathLength={100} className="auth-pulse" style={{ animationDelay: `${((i * 7) % 18) * -0.55}s` }} />
            </g>
          ))}
          {loginArt.points.map(([x, y]) => (
            <g key={`${x} ${y}`}>
              <circle cx={x} cy={y} r="11" className="auth-halo" />
              <circle cx={x} cy={y} r="3.6" className="auth-point" />
            </g>
          ))}
          {loginArt.kinds.map((k) => {
            const w = k.label.length * 7.1 + 28;
            return (
              <g key={k.label} className="auth-kind" data-right={k.x > 760 ? "" : undefined}>
                <line x1={k.x} y1={k.y} x2={k.x} y2={k.y + k.dy} />
                <rect x={k.x - w / 2} y={k.y + k.dy - 14} width={w} height="28" rx="14" />
                <text x={k.x} y={k.y + k.dy + 4.5} textAnchor="middle">
                  {k.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <div className="auth-page">
        <header className="auth-top">
          <Logo height={34} />
        </header>
        {/* BC Platforms' own line, word for word from bcplatforms.com (read 28 December 2026). */}
        <section className="auth-message">
          <p className="auth-title">Evidence you can trust for the decisions that matter</p>
          <p className="auth-lead">The Demo Hub is the one place for BC Platforms presenters to prepare, deliver and follow up on customer demos.</p>
        </section>
        <section className="auth-card">{children}</section>
      </div>
    </main>
  );
}
