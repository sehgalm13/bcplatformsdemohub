<script setup lang="ts">
/** Always-visible slide navigation, so presenters can move by mouse or tap, not only arrow keys. */
import { useNav } from "@slidev/client";

const { currentPage, total, next, prev, hasNext, hasPrev, isPresenter, isPrintMode } = useNav();
</script>

<template>
  <nav v-if="!isPresenter && !isPrintMode" class="deck-nav" aria-label="Slide navigation">
    <button type="button" :disabled="!hasPrev" aria-label="Previous slide" @click="prev">‹</button>
    <span>{{ currentPage }} / {{ total }}</span>
    <button type="button" :disabled="!hasNext" aria-label="Next slide" @click="next">›</button>
  </nav>
</template>
