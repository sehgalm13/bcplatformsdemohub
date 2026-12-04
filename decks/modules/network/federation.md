---
layout: default
class: trust
---

<p class="eyebrow">{{ $frontmatter.eyebrow }}</p>

# {{ $frontmatter.heading }}

<div class="fed">
  <div class="fed-node fed-you">{{ $frontmatter.asker ?? "Your research team" }}<span>asks the question</span></div>
  <div class="fed-flow">
    <div class="fed-arrow">query travels →</div>
    <div class="fed-arrow back">← results return</div>
  </div>
  <div class="fed-sites">
    <div class="fed-node">Partner site<span>data stays here</span></div>
    <div class="fed-node">Partner site<span>data stays here</span></div>
    <div class="fed-node">Partner site<span>data stays here</span></div>
  </div>
</div>

<p class="statement">Partners keep ownership; data is accessed, never physically shared.</p>
