<script setup lang="ts">
/**
 * A live chart from the Demo Hub simulator, for this storyline's feasibility question
 * (headmatter `hubQuery`). `query` adds or overrides criteria for this slide only.
 * Works when the deck is opened from the hub (Slides page); locally it shows a placeholder.
 */
import { computed } from "vue";
import { useSlideContext } from "@slidev/client";

const props = defineProps<{ chart: string; query?: string; height?: string; title?: string }>();
const { $slidev } = useSlideContext();

const src = computed(() => {
  const q = new URLSearchParams(($slidev.configs as Record<string, unknown>).hubQuery as string ?? "");
  for (const [k, v] of new URLSearchParams(props.query ?? "")) q.set(k, v);
  if (props.title) q.set("title", props.title);
  q.set("ch", String(parseInt(props.height ?? "340", 10)));
  return `/embed/${props.chart}?${q}`;
});
const hosted = typeof window !== "undefined" && window.location.pathname.startsWith("/decks/");
</script>

<template>
  <iframe v-if="hosted" :src="src" class="hub-chart" :style="{ height: height ?? '340px' }" loading="lazy" />
  <div v-else class="hub-chart hub-chart-placeholder" :style="{ height: height ?? '340px' }">
    Live chart ({{ chart }}). Open this deck from the Demo Hub's Slides page to see it.
  </div>
</template>
