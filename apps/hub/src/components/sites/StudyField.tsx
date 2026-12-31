import { studyHere } from "@/lib/study-place";

/** In a search form of Site Intelligence: the feasibility study the search is for goes along, when there is one. */
export function StudyField() {
  const s = studyHere();
  return s && <input type="hidden" name="study" value={s.id} />;
}
