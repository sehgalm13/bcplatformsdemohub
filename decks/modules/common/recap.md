---
layout: default
class: recap
---

# Your situation, as we heard it

<p class="lead">{{ $slidev.configs.situation }}</p>

<h3>Your priorities, in your order</h3>
<ol>
  <li v-for="p in $slidev.configs.priorities" :key="p">{{ p }}</li>
</ol>

<p class="ask">Did we get this right?</p>
