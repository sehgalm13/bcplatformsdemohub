/** The words of an email that stand on a dark background: Outlook for Windows makes a pasted text black, so there must be none. */
export function darkCellTexts(html: string): string[] {
  const dark = (hex: string) => [1, 3, 5].reduce((n, i) => n + parseInt(hex.slice(i, i + 2), 16), 0) / 3 < 200;
  return [...html.matchAll(/<td[^>]*bgcolor="(#[0-9a-f]{6})"[^>]*>((?:(?!<td)[\s\S])*?)<\/td>/gi)].filter((m) => dark(m[1])).map((m) => m[2].replace(/<[^>]+>|&nbsp;/g, "").trim()).filter(Boolean);
}
