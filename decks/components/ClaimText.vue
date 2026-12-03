<script setup lang="ts">
/**
 * Shows text from storyline slide parameters. A TODO-CLAIM marker becomes a visible
 * "Claim pending approval" tag: still clearly flagged, but readable on a slide.
 * The marker stays in the source, so `pnpm claims:check` keeps catching it.
 */
import { computed, useSlots } from "vue";

const props = defineProps<{ text?: string }>();
const slots = useSlots();
const raw = computed(() => {
  if (props.text !== undefined) return props.text;
  const node = slots.default?.()[0];
  return typeof node?.children === "string" ? node.children : "";
});
const pending = computed(() => raw.value.includes("TODO-CLAIM"));
// The tag goes exactly where the marker is: text before it, the tag, then the rest.
const parts = computed(() => {
  const [before, ...after] = raw.value.split(/TODO-CLAIM:?\s*/);
  const rest = after.join(" ").trim();
  return { before: before.trim(), after: rest ? rest[0].toUpperCase() + rest.slice(1) : "" };
});
</script>

<template>
  <span v-if="pending">{{ parts.before }} <span class="claim-pending">Claim pending approval</span> {{ parts.after }}</span>
  <template v-else>{{ raw }}</template>
</template>
