import type { MapService, MapSystem, PrimaryUseContent } from "@demo-hub/content";
import { RegRefs } from "@/components/ehds/RegRef";
import type { Excerpt } from "@/lib/ehds";

const RAMP = ["var(--bc-chart-seq-100)", "var(--bc-chart-seq-300)", "var(--bc-chart-seq-500)", "var(--bc-chart-seq-700)"];
const INK = (l: number | null) => (l !== null && l >= 2 ? "var(--bc-chart-on-fill-light)" : "var(--bc-color-ink)");
const SERVICE: Record<MapService["id"], { name: string; sub: string; refs: string[] }> = {
  ncp: { name: "National contact point for digital health", sub: "Two-way exchange", refs: ["ehds-a23-2", "ehds-a23-5"] },
  "patient-access": { name: "Patients' access service", sub: "Patients see their data", refs: ["ehds-a4-1", "ehds-a3-1"] },
  "professional-access": { name: "Health professional access service", sub: "Clinicians elsewhere", refs: ["ehds-a12"] },
};
const CAP_LABEL: Record<string, string> = { yes: "Yes", partly: "Partly", no: "No" };
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/**
 * The illustrative target map: the hospital's systems, an integration layer (planned) and the
 * national services. A link is solid when it is in place and dashed where work remains, so the
 * gaps on the roadmap are visible at a glance. Not a product architecture.
 */
export function IntegrationMap({
  map,
  content,
  refs,
  compact = false,
}: {
  map: { systems: MapSystem[]; services: MapService[]; unheld: string[] };
  content: PrimaryUseContent;
  refs: Record<string, Excerpt>;
  compact?: boolean;
}) {
  const short = new Map(content.categories.map((x) => [x.id, x.short]));
  const lvName = new Map(content.levels.map((l) => [l.level, l.name]));
  const rowH = compact ? 44 : 56;
  const boxH = compact ? 36 : 46;
  const top = 34;
  const W = 1000;
  const n = Math.max(map.systems.length, 1);
  const H = top + Math.max(n * rowH, 5 * (compact ? 60 : 72)) + 10;
  const sysY = (i: number) => top + i * rowH + (Math.max(n * rowH, 5 * (compact ? 60 : 72)) - n * rowH) / 2;
  const integ = { x: 395, w: 190, y: top + 10, h: H - top - 30 };
  const midY = integ.y + integ.h / 2;
  const svcX = 660;
  const svcW = 340;
  const svcH = compact ? 44 : 54;
  const slots = 5;
  const slotY = (k: number) => top + ((H - top - 10) / slots) * k + ((H - top - 10) / slots - svcH) / 2;
  const ncp = map.services.find((s) => s.id === "ncp")!;
  const placed: { s: MapService; y: number }[] = [
    { s: ncp, y: slotY(0) },
    { s: map.services.find((s) => s.id === "patient-access")!, y: slotY(2) },
    { s: map.services.find((s) => s.id === "professional-access")!, y: slotY(3) },
  ];
  const eu = { y: slotY(1) };
  const curve = (x1: number, y1: number, x2: number, y2: number) => `M${x1},${y1} C${(x1 + x2) / 2},${y1} ${(x1 + x2) / 2},${y2} ${x2},${y2}`;
  const gaps = map.systems.filter((s) => s.gap).length + map.services.filter((s) => s.gap).length;

  return (
    <figure className={`pu-map${compact ? " pu-map-compact" : ""}`} data-testid="integration-map">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Integration map: ${map.systems.length} systems, ${gaps} links with work remaining`}>
        <text x={0} y={16} className="pu-map-col">Hospital systems</text>
        <text x={integ.x} y={16} className="pu-map-col">Integration (planned)</text>
        <text x={svcX} y={16} className="pu-map-col">National services</text>

        {map.systems.map((s, i) => {
          const y = sysY(i) + boxH / 2;
          return (
            <path
              key={`e-${s.key}`}
              d={curve(300, y, integ.x, midY + ((i - (n - 1) / 2) * Math.min(18, integ.h / (n + 1))))}
              className={s.gap ? "pu-map-edge pu-map-gap" : "pu-map-edge"}
              data-testid={`map-edge-${s.key}`}
              data-gap={s.gap ? "yes" : "no"}
            />
          );
        })}
        {placed.map(({ s, y }) => (
          <path key={`e-${s.id}`} d={curve(integ.x + integ.w, midY, svcX, y + svcH / 2)} className={s.gap ? "pu-map-edge pu-map-gap" : "pu-map-edge"} data-testid={`map-edge-${s.id}`} data-gap={s.gap ? "yes" : "no"} />
        ))}
        <path d={`M${svcX + svcW / 2},${slotY(0) + svcH} L${svcX + svcW / 2},${eu.y}`} className="pu-map-edge pu-map-national" />

        {map.systems.map((s, i) => {
          const y = sysY(i);
          const fill = s.level === null ? "var(--bc-color-paper)" : RAMP[s.level];
          return (
            <g key={s.key} data-testid={`map-system-${s.key}`}>
              <title>{`${s.name}: ${s.categories.map((x) => short.get(x)).join(", ")}. Lowest level ${s.level === null ? "not assessed" : `${s.level} ${lvName.get(s.level)}`}${s.notAssessed ? `, ${s.notAssessed} not assessed` : ""}.`}</title>
              <rect x={0} y={y} width={300} height={boxH} rx={6} fill={fill} className={s.level === null ? "pu-map-box pu-map-unknown" : "pu-map-box"} />
              <text x={10} y={y + (compact ? 15 : 18)} className="pu-map-name" style={{ fill: INK(s.level) }}>
                {clip(s.name, compact ? 34 : 32)}
              </text>
              <text x={10} y={y + (compact ? 29 : 36)} className="pu-map-sub" style={{ fill: INK(s.level) }}>
                {clip(s.categories.map((x) => short.get(x)).join(", "), 44)}
              </text>
              <text x={290} y={y + (compact ? 15 : 18)} textAnchor="end" className="pu-map-lv" style={{ fill: INK(s.level) }}>
                {s.level === null ? "?" : s.level}
              </text>
            </g>
          );
        })}

        <rect x={integ.x} y={integ.y} width={integ.w} height={integ.h} rx={10} className="pu-map-integ" />
        <text x={integ.x + integ.w / 2} y={midY - 6} textAnchor="middle" className="pu-map-name">
          Integration
        </text>
        <text x={integ.x + integ.w / 2} y={midY + 12} textAnchor="middle" className="pu-map-sub">
          BC Platforms (planned)
        </text>

        {placed.map(({ s, y }) => (
          <g key={s.id} data-testid={`map-service-${s.id}`}>
            <rect x={svcX} y={y} width={svcW} height={svcH} rx={6} className={s.gap ? "pu-map-svc pu-map-svc-gap" : "pu-map-svc"} />
            <text x={svcX + 10} y={y + (compact ? 17 : 20)} className="pu-map-name">
              {clip(SERVICE[s.id].name, 44)}
            </text>
            <text x={svcX + 10} y={y + (compact ? 33 : 40)} className="pu-map-sub">
              {SERVICE[s.id].sub} · hospital side: {s.level ? CAP_LABEL[s.level] : "not assessed"}
            </text>
          </g>
        ))}
        <g>
          <rect x={svcX} y={eu.y} width={svcW} height={svcH} rx={6} className="pu-map-svc pu-map-eu" />
          <text x={svcX + 10} y={eu.y + (compact ? 17 : 20)} className="pu-map-name">
            MyHealth@EU
          </text>
          <text x={svcX + 10} y={eu.y + (compact ? 33 : 40)} className="pu-map-sub">
            Between countries&apos; contact points
          </text>
        </g>
      </svg>
      <figcaption className="pu-legend">
        <span>
          <svg width="34" height="10" aria-hidden="true">
            <path d="M0,5 L34,5" className="pu-map-edge" />
          </svg>{" "}
          In place
        </span>
        <span>
          <svg width="34" height="10" aria-hidden="true">
            <path d="M0,5 L34,5" className="pu-map-edge pu-map-gap" />
          </svg>{" "}
          Work remaining (on the roadmap)
        </span>
        <span>System colour: its lowest level (0 to 3); ? not assessed</span>
        <span>Illustrative: not a product architecture. National services differ by country.</span>
      </figcaption>
      {map.unheld.length > 0 && (
        <p className="small pu-flag" data-testid="map-unheld">
          Not held by any system yet: {map.unheld.map((x) => short.get(x)).join(", ")}.
        </p>
      )}
      {!compact && (
        <>
          <div className="small muted pu-map-refs">
            National services: <RegRefs ids={["ehds-a23-2", "ehds-a23-3", "ehds-a23-5", "ehds-a4-1", "ehds-a12"]} map={refs} />
          </div>
          <details className="pu-map-table">
            <summary>Table view</summary>
            <table className="ev-table">
              <thead>
                <tr>
                  <th scope="col">From</th>
                  <th scope="col">Carries</th>
                  <th scope="col">Lowest level</th>
                  <th scope="col">Link</th>
                </tr>
              </thead>
              <tbody>
                {map.systems.map((s) => (
                  <tr key={s.key}>
                    <td>{s.name}</td>
                    <td>{s.categories.map((x) => short.get(x)).join(", ")}</td>
                    <td>
                      {s.level === null ? "Not assessed" : `${s.level} ${lvName.get(s.level)}`}
                      {s.notAssessed ? ` (${s.notAssessed} not assessed)` : ""}
                    </td>
                    <td>{s.gap ? "Work remaining" : "In place"}</td>
                  </tr>
                ))}
                {placed.map(({ s }) => (
                  <tr key={s.id}>
                    <td>Integration → {SERVICE[s.id].name}</td>
                    <td>{SERVICE[s.id].sub}</td>
                    <td>Hospital side: {s.level ? CAP_LABEL[s.level] : "not assessed"}</td>
                    <td>{s.gap ? "Work remaining" : "In place"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </figure>
  );
}
