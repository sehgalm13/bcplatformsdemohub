/** A Site Intelligence address from its query, whether or not that already starts with the page. */
export function siteHref(query: string): string {
  const q = query.replace(/^(\/sites)?\??/, "");
  return q ? `/sites?${q}` : "/sites";
}
