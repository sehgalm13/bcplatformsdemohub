---
name: slide-module
description: Create a one-slide Slidev module for an offering (network, mosaic, unify, catalyst, common) or persona.
---

# Slide module

1. Read `CLAUDE.md` (what we demo, brand) and two existing modules in `decks/modules/` for style.
2. Create `decks/modules/<offering>/<name>.md`:
   - Exactly one slide: optional frontmatter (`layout`, `class`), then content. No `---` separators in the body.
   - One message, stated in the title.
   - Describe products as they are today (see "What we demo" in `CLAUDE.md`). Never present BC Insight or BC Rquest as current products.
   - Do not invent figures, certifications or customer names. If a fact is not known, leave it out and mention it in your report.
   - Any simulator number shown must carry `<p class="label-synthetic">Illustrative (synthetic data)</p>`.
   - Persona proof slides start with `<p class="persona">For <persona></p>`.
   - Use theme classes from `decks/theme/layout.css`. No inline colours or fonts. Plain, scientific tone.
3. If the module is used by a storyline, run `pnpm deck:assemble` and `pnpm content:validate`.
