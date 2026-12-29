import assert from "node:assert/strict";
import { test } from "node:test";
import type { PublicAccountPage } from "../src/lib/account-page";
import { deflateSync, inflateSync } from "node:zlib";
import { emlDraft, leaveBehindEmail, LOGO_CID, LOGO_FILE, longDate } from "../src/lib/leave-behind-email";
import { darkCellTexts } from "./dark-cells";
import { flattenPng, hexRgb } from "../src/lib/png-flatten";
import type { PublicReadiness } from "../src/lib/readiness";

// Fictional content only.
const page: PublicAccountPage = {
  prospect: "Example Pharma <Oncology> (fictional)",
  headline: "A scoped feasibility study for first-line NSCLC",
  summary: "Thank you for the discussion.\nWe agreed on three points.\n\nThe next step is a scoped study & a review in January.",
  covered: ["Feasibility payoff", "Federated analysis"],
  nextSteps: [
    { action: "Share the protocol synopsis", owner: "Example Pharma", date: "2027-01-15" },
    { action: "Scope the feasibility study", owner: "BC Platforms", date: "2027-01-29" },
  ],
};
const link = { url: "https://hub.example/a/abc_DEF-123", expiresAt: "2027-03-15" };
const readiness: PublicReadiness = {
  title: "EHDS Readiness Assessment results",
  ehdsScore: 2.4,
  aiScore: null,
  domains: [
    { name: "Data governance", group: "ehds", score: 2.5, target: 4, summary: "Long summary kept off the email." },
    { name: "AI literacy", group: "ai", score: 1.5, target: 3, summary: "" },
  ],
  roadmap: [],
  limits: [],
  sources: [],
};

test("the email carries the leave-behind's fields, escaped, in an email-safe layout", () => {
  const e = leaveBehindEmail(page, null, link);
  assert.equal(e.subject, "Example Pharma <Oncology> (fictional): follow-up and next steps from BC Platforms");
  assert.match(e.html, /Prepared for Example Pharma &lt;Oncology&gt; \(fictional\)/);
  assert.match(e.html, /A scoped feasibility study for first-line NSCLC<\/span><\/h1>/);
  // Paragraphs from blank lines, line breaks kept, "&" escaped.
  assert.match(e.html, /Thank you for the discussion\.<br>We agreed on three points\.<\/span><\/p>/);
  assert.match(e.html, /a scoped study &amp; a review in January\.<\/span><\/p>/);
  assert.match(e.html, /What we covered<\/span><\/h2>/);
  assert.match(e.html, /Share the protocol synopsis<\/span><\/td>.*Example Pharma<\/span><\/td>.*2027-01-15<\/span><\/td>/s);
  assert.match(e.html, /href="https:\/\/hub\.example\/a\/abc_DEF-123"/);
  assert.match(e.html, /expires on 15 March 2027/);
  // Email-safe: tables and inline styles, the brand teal from the tokens, no stylesheet, script or image.
  assert.match(e.html, /bgcolor="#005770"/);
  assert.doesNotMatch(e.html, /<style|<script|<img|var\(--/);
});

test("without a link there is no button; with published readiness results the scores replace what was covered", () => {
  const e = leaveBehindEmail(page, readiness, null);
  assert.doesNotMatch(e.html, /Open your private page/);
  assert.doesNotMatch(e.html, /What we covered/);
  assert.match(e.html, /EHDS Readiness Assessment results<\/span><\/h2>/);
  assert.match(e.html, /EHDS readiness: <strong>2\.4<\/strong> of 5/);
  assert.match(e.html, /AI readiness \(complimentary\): <strong>not scored<\/strong>/);
  assert.match(e.html, /Data governance<\/span><\/td>/);
  assert.doesNotMatch(e.html, /AI literacy|Long summary kept off/); // EHDS domains only; summaries stay on the page
  assert.match(e.html, /Not legal advice and not a certification\./);
});

test("the plain-text version and the Outlook draft hold the same content", () => {
  const e = leaveBehindEmail(page, null, link);
  assert.match(e.text, /^Prepared for Example Pharma <Oncology> \(fictional\)\n\nA scoped feasibility study/);
  assert.match(e.text, /NEXT STEPS\n- Share the protocol synopsis \(Example Pharma, 2027-01-15\)/);
  assert.match(e.text, /Your private page: https:\/\/hub\.example\/a\/abc_DEF-123\nThe link expires on 15 March 2027\./);
  const eml = emlDraft(e);
  assert.match(eml, /^Subject: =\?UTF-8\?B\?/);
  assert.match(eml, /\r\nX-Unsent: 1\r\n/);
  assert.match(eml, /multipart\/alternative/);
  const parts = eml.split(/\r\n\r\n/).slice(1).map((x) => x.split("\r\n--")[0].replace(/\r\n/g, ""));
  const decoded = parts.map((x) => Buffer.from(x, "base64").toString("utf8"));
  assert.ok(decoded.some((x) => x.includes("NEXT STEPS")));
  assert.ok(decoded.some((x) => x.includes("<h1") && x.includes("Open your private page")));
  assert.equal(longDate("2027-01-05"), "5 January 2027");
  assert.equal(longDate("end of January"), "end of January");
});

test("the logo travels inside the email: a data URI when copied, an inline attachment in the Outlook draft", () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  const copied = leaveBehindEmail(page, null, link, { logoSrc: `data:image/png;base64,${Buffer.from(png).toString("base64")}` });
  assert.match(copied.html, /<img src="data:image\/png;base64,iVBORwECAw==" width="172" height="26" alt="BC Platforms"/);
  assert.doesNotMatch(copied.html, /<img[^>]+src="https?:/); // nothing loaded from a server
  const draft = emlDraft(leaveBehindEmail(page, null, link, { logoSrc: `cid:${LOGO_CID}` }), [{ cid: LOGO_CID, file: LOGO_FILE, png }]);
  assert.match(draft, /Content-Type: multipart\/related; boundary="bc-leave-behind-related"/);
  assert.match(draft, new RegExp(`Content-ID: <${LOGO_CID}>\\r\\nContent-Disposition: inline; filename="${LOGO_FILE}"\\r\\n\\r\\niVBORwECAw==`));
  const html = Buffer.from(draft.split("--bc-leave-behind-related\r\nContent-Type: text/html; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n")[1].split("\r\n--")[0].replace(/\r\n/g, ""), "base64").toString("utf8");
  assert.match(html, new RegExp(`<img src="cid:${LOGO_CID}"`));
  // Without a logo the band names BC Platforms in text.
  assert.match(leaveBehindEmail(page, null, link).html, /color:#ffffff;">BC Platforms<\/td>/);
});

test("text styles are repeated on an inner span, so a mail editor that resets headings keeps them", () => {
  const html = leaveBehindEmail(page, null, link).html;
  assert.match(html, /<h1 style="[^"]*font-size:24px[^"]*"><span style="[^"]*font-size:24px;line-height:31px;font-weight:700;color:#15233b;">A scoped/);
  assert.match(html, /<p style="margin:0 0 6px 0;[^"]*"><span style="[^"]*font-size:13px[^"]*">Prepared for Example Pharma/);
  assert.doesNotMatch(html, /text-transform|letter-spacing/);
});

test("the logo is drawn on the band's teal, so no pixel is transparent", () => {
  // A 2 x 1 RGBA image: one opaque white pixel, one fully transparent pixel.
  const raw = Buffer.from([0, 255, 255, 255, 255, 0, 0, 0, 0]);
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    return Buffer.concat([len, Buffer.from(type, "ascii"), data, Buffer.alloc(4)]); // CRC not checked by the reader
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(2, 0);
  ihdr.writeUInt32BE(1, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
  const out = flattenPng(png, hexRgb("#005770"));
  const idat = out.subarray(33 + 8, out.length - 12 - 4);
  assert.equal(out[33 - 4 - 13 + 9], 2); // colour type RGB: no alpha channel
  assert.deepEqual([...inflateSync(idat)], [0, 255, 255, 255, 0, 87, 112]);
});

test("a published feasibility report is summarised in the email (verdict, rationale, version), the rest stays on the private page", async () => {
  const { leaveBehindEmail } = await import("../src/lib/leave-behind-email");
  const page = { prospect: "Example Customer (fictional)", headline: "Feasibility", summary: "The report.", covered: ["Something covered"], nextSteps: [] };
  const e = leaveBehindEmail(page, null, { url: "https://hub.example/a/x", expiresAt: "2027-03-01" }, { feasibility: { title: "Study T", verdict: "Feasible to pursue: partner counts needed", rationale: "Two sources name it.", version: 1, issuedAt: "2026-12-17T10:00:00Z" } });
  assert.match(e.html, /Feasibility report: Study T/);
  assert.match(e.html, /Feasible to pursue/);
  assert.doesNotMatch(e.html, /What we covered/);
  assert.match(e.text, /FEASIBILITY REPORT: Study T/);
  assert.match(e.text, /Version 1, issued 17 December 2026/);
});

test("no text stands on a dark ground: Outlook for Windows makes a pasted text black", () => {
  const { html } = leaveBehindEmail(page, null, link, { logoSrc: `cid:${LOGO_CID}` });
  assert.deepEqual(darkCellTexts(html), []);
  assert.deepEqual(darkCellTexts('<td bgcolor="#005770">Open</td>'), ["Open"], "the check itself sees one");
});
