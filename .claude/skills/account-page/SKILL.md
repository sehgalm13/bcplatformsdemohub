---
name: account-page
description: Draft a prospect's private leave-behind page (headline, summary, next steps) from a storyline and meeting notes, for a presenter to paste into the hub.
---

# Account page

Input: storyline id and the presenter's meeting notes.

1. Read the storyline in `content/storylines/`, `CLAUDE.md` (account page rules) and `content/claims/claims.yaml`.
2. Draft three fields:
   - **Headline**: one line on the prospect's goal.
   - **Summary**: what we heard (their words) and what we showed. Short paragraphs.
   - **Next steps**: one per line as `action | owner | date`, with named owners and real dates from the meeting. If either is unknown, write `TBD` and say so.
3. Leave out anything that must never reach a prospect: pricing or quotes, competitor commentary, other prospects' names, internal meeting-note content (opinions, deal status, budget), and unapproved figures. Figures need `[[claim:id]]`.
4. Start from the storyline's `leave_behind` draft (the hub's account page editor prefills it via "Fill from storyline") and adapt it to the meeting.
5. Give the draft to the presenter to paste into **Account pages** in the hub. Saving there runs the same checks. Do not write meeting notes or prospect details into the repository.
