<script setup lang="ts">
/**
 * A live chart from the Demo Hub simulator, for this storyline's feasibility question
 * (headmatter `hubQuery`). `query` adds or overrides criteria for this slide only.
 * Works when the deck is opened from the hub (Slides page); locally it shows a placeholder.
 * "Open in simulator" opens the same question in the hub, for live what-if questions.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useSlideContext } from "@slidev/client";

const props = defineProps<{ chart: string; query?: string; height?: string; title?: string; step?: number }>();
const { $slidev } = useSlideContext();

const criteria = computed(() => {
  const q = new URLSearchParams((($slidev.configs as Record<string, unknown>).hubQuery as string) ?? "");
  for (const [k, v] of new URLSearchParams(props.query ?? "")) q.set(k, v);
  return q;
});
const src = computed(() => {
  const q = new URLSearchParams(criteria.value);
  if (props.title) q.set("title", props.title);
  q.set("ch", String(parseInt(props.height ?? "340", 10)));
  return `/embed/${props.chart}?${q}`;
});
// The same patient as on the slide: without one, the embed shows the lung cancer patient of the synthetic extract.
const who = (q: URLSearchParams) => (q.get("patient") ? `patient=${q.get("patient")}` : `indication=${q.get("indication") || "nsclc"}`);
const simulatorHref = computed(() => {
  const q = new URLSearchParams(criteria.value);
  q.delete("level");
  if (props.chart === "catalyst") return `/catalyst?${q}`;
  if (props.chart === "primary-use") {
    const tab = ({ coverage: "coverage", roadmap: "roadmap", capabilities: "capabilities", map: "map", suppliers: "systems" } as Record<string, string>)[q.get("view") ?? "coverage"];
    return tab ? `/ehds/primary-use/sample?tab=${tab}` : "/ehds/primary-use";
  }
  if (props.chart === "category") return `/ehds/primary-use/categories/${q.get("category") ?? "discharge-reports"}?${who(q)}`;
  if (props.chart === "patient-summary") return `/ehds/primary-use/patient-summary?${who(q)}&stage=${q.get("stage") ?? "sources"}`;
  if (props.chart === "secondary-use") {
    const v = q.get("view") ?? "payoff";
    if (v === "catalogue" || v === "label") return "/ehds/secondary-use/catalogue?dataset=cancer-registry";
    if (v === "timeline" || v === "workflow") return "/ehds/secondary-use";
    if (v === "optout") return `/ehds/secondary-use/opt-out?lens=researcher&rate=${q.get("rate") ?? "2"}&pattern=${q.get("pattern") ?? "even"}`;
    const p = new URLSearchParams();
    for (const k of ["step", "route", "lens"]) if (q.get(k)) p.set(k, q.get(k)!);
    return `/ehds/secondary-use/request?${p.toString()}`;
  }
  if (props.chart === "readiness") return q.get("view") === "weeks" ? "/ehds/readiness" : q.get("view") === "timeline" ? "/ehds" : "/ehds/engagements";
  if (props.chart === "unify") return `/unify?indication=${q.get("indication") ?? ""}&stage=${q.get("stage") ?? "ready"}`;
  return props.chart === "patterns" || props.chart === "evidence" ? `/patterns?${q}` : `/simulator?${q}`;
});
// Views that open a hub page rather than the simulator.
const inHub = computed(() => ["patterns", "evidence", "unify", "catalyst", "readiness", "primary-use", "patient-summary", "category", "secondary-use"].includes(props.chart));
const hosted = typeof window !== "undefined" && window.location.pathname.startsWith("/decks/");

// Stepped charts (data access patterns): each slide click is one step, sent to the frame.
const frame = ref<HTMLIFrameElement | null>(null);
const sendStep = () => {
  if (props.step === undefined) return;
  frame.value?.contentWindow?.postMessage({ type: "bc-pattern-step", step: props.step }, window.location.origin);
};
watch(() => props.step, sendStep);
const onReady = (e: MessageEvent) => {
  if (e.origin === window.location.origin && e.source === frame.value?.contentWindow && e.data?.type === "bc-pattern-ready") sendStep();
};
onMounted(() => window.addEventListener("message", onReady));
onBeforeUnmount(() => window.removeEventListener("message", onReady));
</script>

<template>
  <div v-if="hosted" class="hub-chart-wrap">
    <iframe ref="frame" :src="src" class="hub-chart" :style="{ height: height ?? '340px' }" loading="lazy" />
    <a :class="['hub-open', { 'hub-open-top': inHub }]" :href="simulatorHref" target="_blank" rel="noopener" :title="inHub ? 'Open this view in the hub' : 'Open this question in the simulator, to change criteria live'">{{ inHub ? "Open in hub ↗" : "Open in simulator ↗" }}</a>
  </div>
  <div v-else class="hub-chart hub-chart-placeholder" :style="{ height: height ?? '340px' }">
    Live chart ({{ chart }}). Open this deck from the Demo Hub's Slides page to see it.
  </div>
</template>
