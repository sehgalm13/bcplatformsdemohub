---
name: new-storyline
description: Turn discovery notes into a storyline YAML (agenda with timings, talk track, prep checklist) and its assembled Slidev deck. Use when a presenter shares discovery notes or asks for a new demo storyline.
---

# New storyline

Input: preferably a **brief from the hub's storyline request form** (Requests → a submitted request → Copy brief). Otherwise discovery notes (prospect situation, stated priorities, buying group, indication, countries, meeting length).

0. If the input is a request brief: save the skeleton from its YAML block as `content/storylines/<id>.yaml` and keep its structure (agenda order, modules, personas, simulator question). Your job is to fill every `TODO`, replace the generated slide text where it can be better, and add `demo:` notes, `leave_behind`, discovery questions and talk tracks. Write the honest-limits cards for the indication yourself. Any figure or capability statement without an approved claim is `TODO-CLAIM`. Afterwards tell the user which request id to mark as done, with the storyline id.
1. Read `CLAUDE.md` (demo principles), `content/personas/*.md`, `content/claims/claims.yaml`, `content/claims/capabilities.yaml`, and `content/storylines/flagship.yaml` as the reference example.
2. If any of these are missing from the notes, ask before writing: priorities in the prospect's order, buying group, meeting length. Do not guess them.
3. Write `content/storylines/<id>.yaml` (schema: `content/schemas/storyline.schema.json`):
   - First item `kind: recap`, 2 minutes or less. No company overview.
   - `payoff` before any proof or trust item.
   - Proof items in the prospect's priority order, exactly one per buying-group persona.
   - Exactly one `trust` and one `limits` item. Main flow ends with `next-step` (owners and date).
   - 6 to 10 main slides (appendix not counted). Architecture goes in an `appendix` item.
   - Reuse modules from `decks/modules/` (they are generic layouts). Give each item its slide text with `heading:` and `slide:` (prompt, chart_query, caption, limits, steps, values). See `content/storylines/breast-her2.yaml` for every module in use. Quote text with commas inside `{ title: ..., text: ... }`.
   - Set the storyline's `simulator:` block so the payoff and live charts show the prospect's question. Check the numbers in the hub simulator first.
   - If a new layout is needed, create it with `/slide-module`.
   - Talk tracks: plain sentences, no figures unless they reference `[[claim:id]]`. Use `TODO-CLAIM` where a fact is missing.
   - Prospect name and details must be what the user gave. If it is an example, label it "(fictional)".
4. Make it demo-ready (content:validate warns otherwise):
   - Give every main-flow agenda item `demo:` notes: `say` (opening line), `show` (click path, including "Open in simulator" for what-ifs), `ask` (one question to the room), `if_asked` (likely questions with answers that stay within approved claims; otherwise "we will confirm in writing"), `transition`.
   - Add `discovery_questions` (what to confirm before the meeting) and a presenter-facing `prep_checklist` (hub actions, not pnpm commands).
   - Add a `leave_behind` draft (headline, summary, next steps). It goes to the prospect: no figures, pricing, TODO-CLAIM or other prospects.
   - Agenda titles appear on the prospect's page under "What we covered": make them read well on their own.
5. Run `pnpm deck:assemble <id>`, `pnpm content:validate`, `pnpm claims:check`. Fix every error.
6. Report: agenda with timings, any TODO-CLAIM items, and the commands to run the deck (`pnpm deck decks/<id>.md`) and open the storyline in the hub.
