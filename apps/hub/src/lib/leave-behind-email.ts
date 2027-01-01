/**
 * The leave-behind as an email the presenter sends from their own mail app (no email service): an
 * email-safe HTML version (tables, inline styles, web-safe font fallbacks: mail clients ignore CSS
 * variables and most stylesheets), a plain-text version for clients that show text only, and an .eml
 * draft (`X-Unsent: 1`) that Outlook opens ready to send. Pure; unit-tested.
 *
 * Built only from what the prospect page may show (`PublicAccountPage`, and `PublicReadiness` when
 * results are published): never meeting notes, internal fields or other prospects. The text was checked
 * with the account-page rules when the page was saved. Colours and the font stack come from the brand
 * tokens (an email cannot read the hub's CSS variables). The logo travels inside the email (`logoSrc`: a
 * data URI in the copied email, an inline attachment `cid:` in the Outlook draft), never loaded from a
 * server: the free hub sleeps, and nothing may track whether the email was opened. Without it, the band
 * says "BC Platforms" in text, which is also the image's alt text where a mail app hides pictures.
 */
import tokens from "../../../../packages/tokens/tokens.json";
import type { PublicAccountPage } from "./account-page";
import type { PublicReadiness } from "./readiness";

const C = tokens.color;
/** The teal of the email's top band: the logo is drawn on it (Outlook fills transparent pixels with white). */
export const BAND_COLOR = tokens.color.brand;
const FONT = tokens.font.sans.replace(/"/g, "'");

export interface LeaveBehindEmail {
  subject: string;
  html: string;
  text: string;
}

export interface EmailLink {
  url: string;
  /** YYYY-MM-DD */
  expiresAt: string;
}

export const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const esc = escapeHtml;

/** "2027-01-31" to "31 January 2027"; anything else as given. */
export function longDate(s: string): string {
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return s;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

/** Paragraphs separated by blank lines; single line breaks kept. */
const paragraphs = (s: string) =>
  s
    .split(/\r?\n\s*\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean);

const score = (n: number | null) => (n === null ? "not scored" : n.toFixed(1));

export function emailSubject(page: Pick<PublicAccountPage, "prospect">): string {
  return `${page.prospect}: follow-up and next steps from BC Platforms`;
}

/** The white logo for the teal band: 1216 x 184 px, shown 26 px high. */
export const LOGO_FILE = "bc-platforms-logo-white.png";
export const LOGO_CID = "bc-platforms-logo";
const LOGO_H = 26;
const LOGO_W = Math.round((LOGO_H * 1216) / 184);

export function leaveBehindEmail(
  page: PublicAccountPage,
  readiness: PublicReadiness | null,
  link: EmailLink | null,
  opts: { logoSrc?: string; feasibility?: FeasibilityEmailPart | null } = {},
): LeaveBehindEmail {
  const subject = emailSubject(page);
  // Every text style is given twice: on the block (paragraph, heading, cell) and again on a span inside it.
  // Mail editors reset some block styles when an email is pasted (Outlook dropped the headline's size and
  // colour); the span keeps them. No text-transform or letter-spacing, which editors drop.
  const font = (size: number, line: number, color: string, weight = 400) => `font-family:${FONT};font-size:${size}px;line-height:${line}px;font-weight:${weight};color:${color};`;
  const sp = (style: string, inner: string) => `<span style="${style}">${inner}</span>`;
  const BODY = font(15, 23, C.ink);
  const p = (style: string, inner: string, margin = "margin:0 0 12px 0;") => `<p style="${margin}${style}">${sp(style, inner)}</p>`;
  const h2 = (t: string) => {
    const f = font(17, 24, C.brand, 700);
    return `<h2 style="margin:28px 0 12px 0;${f}">${sp(f, esc(t))}</h2>`;
  };
  const th = (t: string, w = "") => {
    const f = font(13, 18, C["brand-700"], 700);
    return `<th align="left" style="${w}padding:8px 10px;background:${C["brand-50"]};border-bottom:1px solid ${C["brand-100"]};${f}">${sp(f, esc(t))}</th>`;
  };
  const td = (t: string, extra = "") => {
    const f = font(14, 20, C.ink);
    return `<td valign="top" style="padding:9px 10px;border-bottom:1px solid ${C["border-soft"]};${f}${extra}">${sp(f, t)}</td>`;
  };
  const table = (head: string, rows: string) =>
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;border:1px solid ${C["border-soft"]};"><tr>${head}</tr>${rows}</table>`;

  const parts: string[] = [];
  parts.push(
    p(font(13, 18, C.muted, 600), `Prepared for ${esc(page.prospect)}`, "margin:0 0 6px 0;"),
    `<h1 style="margin:0 0 18px 0;${font(24, 31, C.ink, 700)}">${sp(font(24, 31, C.ink, 700), esc(page.headline))}</h1>`,
    ...paragraphs(page.summary).map((x) => p(BODY, esc(x).replace(/\r?\n/g, "<br>"))),
  );

  if (readiness) {
    parts.push(h2(readiness.title));
    parts.push(
      p(
        font(14, 21, C.ink),
        `EHDS readiness: <strong>${score(readiness.ehdsScore)}</strong> of 5 &nbsp;·&nbsp; AI readiness (complimentary): <strong>${score(readiness.aiScore)}</strong> of 5 <span style="color:${C.muted};">(averages; 1 to 5 maturity scale)</span>`,
      ),
    );
    const rows = readiness.domains
      .filter((d) => d.group === "ehds")
      .map((d) => `<tr>${td(esc(d.name))}${td(score(d.score), "white-space:nowrap;")}${td(String(d.target), "white-space:nowrap;")}</tr>`)
      .join("");
    if (rows) parts.push(table(th("Domain") + th("Score", "width:80px;") + th("Target", "width:70px;"), rows));
    parts.push(
      p(
        font(13, 19, C.muted),
        `${link ? "The summaries for each domain and the roadmap are on your private page." : "The summaries for each domain and the roadmap are in the full results."} Not legal advice and not a certification.`,
      ),
    );
  } else if (opts.feasibility) {
    const f = opts.feasibility;
    parts.push(h2(`Feasibility report: ${f.title}`));
    parts.push(p(font(15, 22, C.ink, 700), esc(f.verdict)));
    parts.push(...paragraphs(f.rationale).map((x) => p(BODY, esc(x))));
    parts.push(p(font(13, 19, C.muted), `${link ? "The full report (criteria, sources, coverage and limits) is on your private page." : "The full report has the criteria, sources, coverage and limits."} Version ${f.version}, issued ${esc(longDate(f.issuedAt.slice(0, 10)))}.`));
  } else if (page.covered.length) {
    parts.push(h2("What we covered"));
    parts.push(
      `<ul style="margin:0 0 4px 0;padding:0 0 0 20px;">${page.covered
        .map((c) => `<li style="margin:0 0 6px 0;${font(15, 22, C.ink)}">${sp(font(15, 22, C.ink), esc(c))}</li>`)
        .join("")}</ul>`,
    );
  }

  if (page.nextSteps.length) {
    parts.push(h2("Next steps"));
    parts.push(
      table(
        th("Action") + th("Owner", "width:28%;") + th("Date", "width:18%;"),
        page.nextSteps.map((s) => `<tr>${td(esc(s.action))}${td(esc(s.owner))}${td(esc(s.date), "white-space:nowrap;")}</tr>`).join(""),
      ),
    );
  }

  if (link) {
    parts.push(
      `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 8px 0;"><tr><td bgcolor="${C["brand-50"]}" style="border:2px solid ${C.brand};border-radius:6px;background:${C["brand-50"]};padding:10px 20px;"><a href="${esc(link.url)}" target="_blank" style="${font(15, 20, C.brand, 700)}text-decoration:none;">${sp(`${font(15, 20, C.brand, 700)}text-decoration:none;`, "Open your private page")}</a></td></tr></table>`,
      p(
        font(13, 19, C.muted),
        `The page stays up to date with the latest version of this summary. The link is personal to your team and expires on ${esc(longDate(link.expiresAt))}.`,
      ),
    );
  }

  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:${C.surface};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.surface}" style="background:${C.surface};"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="640" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:640px;border-collapse:separate;">
<tr><td bgcolor="${C.brand}" style="background:${C.brand};padding:18px 28px;border-radius:8px 8px 0 0;border-bottom:3px solid ${C["brand-highlight"]};font-family:${FONT};font-size:18px;line-height:24px;font-weight:700;color:${C["brand-ink"]};">${
    opts.logoSrc
      ? `<img src="${esc(opts.logoSrc)}" width="${LOGO_W}" height="${LOGO_H}" alt="BC Platforms" style="display:block;border:0;outline:none;width:${LOGO_W}px;height:${LOGO_H}px;font-family:${FONT};font-size:18px;line-height:${LOGO_H}px;font-weight:700;color:${C["brand-ink"]};">`
      : "BC Platforms"
  }</td></tr>
<tr><td bgcolor="${C.paper}" style="background:${C.paper};padding:28px 28px 24px 28px;border:1px solid ${C["border-soft"]};border-top:0;">
${parts.join("\n")}
</td></tr>
<tr><td style="padding:16px 28px;${font(12, 18, C.muted)}">${sp(font(12, 18, C.muted), `Prepared by BC Platforms for ${esc(page.prospect)}. This summary is meant for your team; please do not forward it outside your organisation.`)}</td></tr>
</table>
</td></tr></table>
</body></html>`;

  return { subject, html, text: leaveBehindText(page, readiness, link, opts.feasibility ?? null) };
}

/** The same content as plain text, for mail apps that show text only. */
/** A published feasibility report, as the email summarises it (the full report is on the private page). */
export interface FeasibilityEmailPart {
  title: string;
  verdict: string;
  rationale: string;
  version: number;
  issuedAt: string;
}

export function leaveBehindText(page: PublicAccountPage, readiness: PublicReadiness | null, link: EmailLink | null, feasibility: FeasibilityEmailPart | null = null): string {
  const out: string[] = [`Prepared for ${page.prospect}`, "", page.headline, "=".repeat(Math.min(page.headline.length, 72)), "", ...paragraphs(page.summary).flatMap((x) => [x, ""])];
  if (readiness) {
    out.push(readiness.title.toUpperCase(), `EHDS readiness: ${score(readiness.ehdsScore)} of 5. AI readiness (complimentary): ${score(readiness.aiScore)} of 5.`);
    for (const d of readiness.domains.filter((x) => x.group === "ehds")) out.push(`- ${d.name}: ${score(d.score)} (target ${d.target})`);
    out.push("Not legal advice and not a certification.", "");
  } else if (feasibility) {
    out.push(`FEASIBILITY REPORT: ${feasibility.title}`, feasibility.verdict, "", ...paragraphs(feasibility.rationale).flatMap((x) => [x, ""]), `Version ${feasibility.version}, issued ${longDate(feasibility.issuedAt.slice(0, 10))}. The full report is on your private page.`, "");
  } else if (page.covered.length) {
    out.push("WHAT WE COVERED", ...page.covered.map((c) => `- ${c}`), "");
  }
  if (page.nextSteps.length) out.push("NEXT STEPS", ...page.nextSteps.map((s) => `- ${s.action} (${s.owner}, ${s.date})`), "");
  if (link) out.push(`Your private page: ${link.url}`, `The link expires on ${longDate(link.expiresAt)}.`, "");
  out.push(`Prepared by BC Platforms for ${page.prospect}. Please do not forward it outside your organisation.`);
  return out.join("\n");
}

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64").replace(/.{76}/g, "$&\r\n");

/**
 * An unsent draft (.eml): Outlook opens it as a new message with the formatted body, ready for the
 * recipients and Send. Both versions are included (multipart/alternative).
 */
export function emlDraft(email: LeaveBehindEmail, pictures: { cid: string; file: string; png: Uint8Array }[] = [], files: { name: string; type: string; data: Uint8Array }[] = []): string {
  const boundary = "bc-leave-behind-alternative";
  const related = "bc-leave-behind-related";
  // With pictures: the HTML part and they travel together (multipart/related), each as an inline
  // attachment the HTML names by its Content-ID.
  const htmlPart = pictures.length
    ? [
        `Content-Type: multipart/related; boundary="${related}"`,
        "",
        `--${related}`,
        "Content-Type: text/html; charset=utf-8",
        "Content-Transfer-Encoding: base64",
        "",
        b64(email.html),
        ...pictures.flatMap((x) => [
          `--${related}`,
          `Content-Type: image/png; name="${x.file}"`,
          "Content-Transfer-Encoding: base64",
          `Content-ID: <${x.cid}>`,
          `Content-Disposition: inline; filename="${x.file}"`,
          "",
          Buffer.from(x.png).toString("base64").replace(/.{76}/g, "$&\r\n"),
        ]),
        `--${related}--`,
      ]
    : ["Content-Type: text/html; charset=utf-8", "Content-Transfer-Encoding: base64", "", b64(email.html)];
  const mixed = "bc-leave-behind-mixed";
  const body = [
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: base64",
    "",
    b64(email.text),
    `--${boundary}`,
    ...htmlPart,
    `--${boundary}--`,
  ];
  // With files attached, the message and they stand side by side.
  const whole = files.length
    ? [
        `Content-Type: multipart/mixed; boundary="${mixed}"`,
        "",
        `--${mixed}`,
        ...body,
        ...files.flatMap((f) => [`--${mixed}`, `Content-Type: ${f.type}; name="${f.name}"`, "Content-Transfer-Encoding: base64", `Content-Disposition: attachment; filename="${f.name}"`, "", Buffer.from(f.data).toString("base64").replace(/.{76}/g, "$&\r\n")]),
        `--${mixed}--`,
      ]
    : body;
  return [`Subject: =?UTF-8?B?${Buffer.from(email.subject, "utf8").toString("base64")}?=`, "X-Unsent: 1", "MIME-Version: 1.0", ...whole, ""].join("\r\n");
}
