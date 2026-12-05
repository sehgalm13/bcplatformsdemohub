/* eslint-disable @next/next/no-img-element */
/**
 * BC Platforms logo. The files come from packages/tokens/brand/ (copied to /brand/ by tokens:build).
 * "white" is for the brand teal background; "teal" is the full-colour logo on its own teal panel.
 */
export function Logo({ variant = "white", height = 22 }: { variant?: "white" | "teal"; height?: number }) {
  const src = variant === "white" ? "/brand/bc-platforms-logo-white.png" : "/brand/bc-platforms-logo-teal.png";
  const ratio = variant === "white" ? 1216 / 184 : 1000 / 258;
  return <img className="bc-logo" src={src} alt="BC Platforms" height={height} width={Math.round(height * ratio)} />;
}
