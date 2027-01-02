/** Runs once when the server starts: the disease names gathered so far are there before the first search. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  (await import("./lib/progress")).keepOutside();
  const { loadLearnedNames } = await import("./lib/learned-names");
  await loadLearnedNames();
  if (process.env.SEARCH_TRIAL) void (await import("./lib/search-trial")).searchTrial(process.env.SEARCH_TRIAL);
}
