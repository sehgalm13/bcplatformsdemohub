import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

/**
 * The head of a main hub page: a full-width brand band with the section, the title, a short intro
 * and the page's main actions. The brand mark is decoration only.
 */
export function PageBand({
  eyebrow,
  title,
  icon,
  actions,
  children,
  testid,
  crumb,
}: {
  crumb?: ReactNode;
  eyebrow: string;
  title: string;
  icon?: IconName;
  actions?: ReactNode;
  children?: ReactNode;
  testid?: string;
}) {
  return (
    <section className="band" data-testid={testid}>
      <img className="band-mark" src="/brand/bc-platforms-mark-green.png" alt="" aria-hidden="true" />
      <div className="band-inner">
        <div className="band-text">
          {crumb && <p className="small band-crumb no-print">{crumb}</p>}
          <p className="band-eyebrow">
            {icon && <Icon name={icon} size={18} />}
            {eyebrow}
          </p>
          <h1>{title}</h1>
          {children && <div className="band-intro">{children}</div>}
        </div>
        {actions && <div className="band-actions">{actions}</div>}
      </div>
    </section>
  );
}
