# MPB explorer: design pass plan

The design rules live in `DESIGN_MANUAL.md` (direction C, "Research grapher", chosen by David on 2026-12-01).
This file tracks the build.

Constraints: edit `site/` only. `types.ts` (the JSON contract) and the weighted L2 formula stay unchanged.
The preview banner shows only when `is_preview_fixture` is true. Real `leaderboard.json` must work with no
code edits.

- [x] References checked at their award sources; direction page with three options; independent review
- [x] Manual written for direction C
- [x] Tokens, self-hosted fonts (Source Sans 3, Source Serif 4), ramp with data floor and contrast-safe text
- [x] Shared figure panel: Chart / Table / Download / Share, source line, licence
- [x] Page shell: single article, sticky index, preview banner, values from `run_metadata`
- [x] Figure 1 heatmap with tooltip, table view, CSV, SVG and PNG export
- [x] Figure 2 trait space; Figure 4 compare; method section
- [x] Figure 3 find your model; model profile; transcript drawer
- [x] Independent review of the built page against the manual; fix must-fixes
- [x] `pnpm --dir site build` passes; headless checks at 390 and 1440 (reviewer also covered 768); preview flag on and off
- [ ] Lighthouse audit (blocked by the permission system on 2026-12-01; needs David's go-ahead)
- [x] Commit
