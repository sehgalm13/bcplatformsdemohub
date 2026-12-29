/** Said on the window by whatever leads into the results of a saved search (a figure at the top, a name in the text); the dashboard listens. */
export const OPEN_LIST = "ss-open-list";
export interface OpenList {
  search: number;
  table: string;
  /** A chip to press there. */
  flag?: string;
  /** The row to open. */
  row?: number;
}
