import { Gloss } from "@/components/primary-use/Gloss";
import { fzGlossary } from "@/lib/feasibility";

/**
 * Feasibility text with its known terms explained in place (dotted underline; hover or focus shows the
 * plain-words explanation from content/feasibility/terms.yaml). Each term is marked once per text.
 */
export function T({ children }: { children: string }) {
  return <Gloss text={children} g={fzGlossary()} />;
}
