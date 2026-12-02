---
name: slide-module
description: Create a one-slide Slidev module for an offering (network, mosaic, unify, catalyst, common) or persona, using approved claims and capabilities only.
---

# Slide module

1. Read `CLAUDE.md`, `content/claims/claims.yaml`, `content/claims/capabilities.yaml`, and two existing modules in `decks/modules/` for style.
2. Create `decks/modules/<offering>/<name>.md`:
   - Exactly one slide: optional frontmatter (`layout`, `class`), then content. No `---` separators in the body.
   - One message, stated in the title.
   - Capabilities only as `[[cap:<id>]]`. Roadmap ones render a "Roadmap" tag automatically. Never describe a capability that is not in `capabilities.yaml`.
   - Every figure, certification or customer name as `[[claim:<id>]]`. If no claim exists, write `TODO-CLAIM: <what is needed>` and list it in your report. Never invent one.
   - Any simulator number shown must carry `<p class="label-synthetic">Illustrative (synthetic data)</p>` and still needs a claim if static.
   - Persona proof slides start with `<p class="persona">For <persona></p>`.
   - Use theme classes from `decks/theme/layout.css`. No inline colours or fonts.
   - No hype words (`content/rules/banned-terms.json`).
3. Run `pnpm claims:check`. If the module is used by a storyline, run `pnpm deck:assemble` and `pnpm content:validate`.
