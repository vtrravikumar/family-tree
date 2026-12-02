# Vansvriksh – UX Improvement Roadmap

Revalidated 2 December 2026 against preview `8e6783b`. UX-24 and UX-34 are resolved in current preview source; UX-01 is partially addressed and moves to UAT validation. Original effort estimates are directional only and have not been recalculated.

Effort uses the audit scale (Small ≈ ≤1 day, Medium ≈ 2–5 days, Large ≈ >1 week, including testing). Totals are rough single-developer estimates and assume no API work unless stated. IDs refer to `UX_ISSUE_BACKLOG.md`.

## Phase 1 – High-impact, low-effort (before the controlled beta)
**Items:** UX-03, 05, 07, 08, 11 (after browser validation), 14, 15, 16, 18 (sizes/contrast), 19 (focus ring only), 22, 26, 27, 29, 36, 37, 38, 45 (copy). **Resolved:** UX-24 and UX-34. **UAT validation:** UX-01.
**Effort:** The original 8–12 day estimate is stale after resolved items were removed; re-estimate only after the remaining scope is confirmed.
**Dependencies:** UX-01's remaining work is end-to-end phone validation, not a new implementation by default. The product name is decided: use “Vansvriksh” consistently. Change UX-11 only if browser/keyboard validation confirms a broken destination.
**Exit check:** invitation acceptance from WhatsApp works on iOS and Android without losing the invite code; the resolved UX-24/34 regression tests pass.

## Phase 2 – Core navigation and workflow
**Items:** UX-12 (section structure), 13 (validate tree selection behaviour; preserve page position and do not auto-scroll to profile), 30 (single profile, single Edit), 28 (searchable pickers), 25 (retry-safe linking), 35 (claim pattern + unlink UI), 39 (invitation lifecycle), 02 (invite context), 04 (persist state/routes), 09, 10, 40, 21.
**Effort:** about 4–6 weeks.
**Dependencies:** UX-12 before UX-30 (they live inside the new structure). UX-13 is not permission to add page-level auto-scroll; evaluate tree-viewport centring separately. UX-02 needs an invitation-preview API response; UX-10 (rename) and a server-side "add person with link" operation (UX-25 long-term) need API work and should be scheduled with the backend. UX-35 unlink uses an existing API route.
**Exit check:** task-based test (add a person with a parent; find yourself; invite someone) passes with 5 users without hints.

## Phase 3 – Visual design and interaction refinement
**Items:** UX-43 (theme decision, token consolidation, remove dead blocks, retire `!important`), 44, 31 (single dialog replacing native prompts), 33, 47, 20, 23 (after testing).
**Effort:** about 3–4 weeks, dominated by UX-43.
**Dependencies:** Phase 2 structure settled first; add visual regression screenshots (none exist today) before touching CSS; UX-31 depends on the shared dialog from Phase 4's UX-32 work, so build the dialog once and use it for both.
**Risk:** highest regression risk in the plan; do after beta feedback, not before.

## Phase 4 – Mobile and accessibility
**Items:** UX-41 (phone test, then fixes), 17 (gestures, if the test confirms), 19 (roving focus, list view, AT labels), 32 (dialog semantics), 42 (type scale), 18 (remaining contrast).
**Effort:** about 3–4 weeks; start the UX-32 dialog and the phone test early, in parallel with Phase 2.
**Dependencies:** UX-13 (side panel/sheet) shapes the mobile layout; do the phone test on the Phase 1 build so that Phase 2 is informed by it.
**Exit check:** keyboard-only pass of every journey; screen-reader smoke test; 5-user phone test.

## Phase 5 – Advanced enhancements
**Items:** UX-46 (one-click copy of the sample, if testing shows demand), a light/dark toggle, in-product onboarding checklist ("Add yourself · Add a parent · Invite a relative"), list/outline alternative to the tree, photo gallery on profiles, undo for recent edits.
**Effort:** open-ended; each Medium–Large.
**Dependencies:** Phases 2–4 complete; several need API work.

## Sequencing summary

1. Phase 1 (now) → 2. start Phase 4 phone test and dialog work alongside Phase 2 → 3. beta feedback → 4. Phase 3 visual consolidation → 5. Phase 5.

Do not start Phase 3 CSS consolidation before beta: it is the largest regression risk and none of the beta-blocking items depend on it.