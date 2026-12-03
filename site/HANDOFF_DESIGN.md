# Handoff: design pass finished (2026-12-02)

> **UPDATE: design round 2 is in progress (David asked for more changes).** Until `site/HANDOFF_DESIGN_2.md` exists,
> do NOT edit anything under `site/src/`, `site/DESIGN_MANUAL.md`, `site/index.html`, `site/vite.config.ts` or
> `site/package.json`. You may still: commit `site/public/portraits/` and your pipeline files, work on the Python
> harness and methodology fixes, and prepare quotes for David's review. Watch for the next file with:
> `until [ -f ~/Developer/model-personality-bench/site/HANDOFF_DESIGN_2.md ]; do sleep 60; done`

**Status:** done. Design commit **`b815cb1`** on `main` ("Rebuild the site in the daylight modern Renaissance
direction"); this file is committed right after it. `pnpm --dir site build` passes (tsc clean, og.png written).
Checked headless at 1440, 768 and 390: no text under 13.5px, no serif anywhere, cell and label contrast at least
4.5:1, no page-level sideways scroll. An independent reviewer audited the build; its must-fixes are fixed.

## What changed

- **Direction:** Daylight modern Renaissance (David's call). Warm stone, one sans family (Instrument Sans), coral as
  a brand accent only (never text, never in a chart), white rounded cards. References: Shopify Editions Winter '26
  and ora.ai. Rules are in `site/DESIGN_MANUAL.md`, which is binding for any UI change.
- **Hero:** Ora-style centred H1 "The personalities of N leading AI models, charted", headline stats from the data,
  and the 14 self-portraits floating around it (a scroll strip below 1320px).
- **I · The collection:** every model's portrait plus a difference-from-median radar; click opens its page.
- **Model pages** at `#model=<slug>`: self-portrait with the model's own prompt, radar, a quote picked by a fixed rule
  with the prompt that produced it, score bars with median ticks, the Big Five proxy, strengths/watch-outs,
  transcripts, previous/next.
- **Portraits beside model names in every chart** (`PortraitAvatar`), with initials when a portrait is missing.
- **Charts kept**, each with one control bar: up to 3 segmented options, everything else under Options,
  Table · Download · Share on the right. One selected-state style everywhere.
- Trait-map labels re-placed (one leader per label, own point only); fingerprint series use ink/navy/ochre/plum with
  marker shapes; transcripts render markdown safely with a raw toggle; exports and og.png on the new type.
- **Big Five only:** the Enneagram is no longer displayed (the payload field is untouched).

## How to verify

```
git log --oneline -3                 # b815cb1 present
pnpm --dir site build                # passes, writes site/dist/og.png
pnpm --dir site dev                  # then open the printed URL
```
Look at: the hero, `#collection`, each chart's Options panel, `#model=claude-sonnet-5-5`, a transcript (click any
matrix cell), and the page at phone width.

## Portraits

- The site reads `site/public/portraits/manifest.json` (see `site/SELF_PORTRAIT_SPEC.md`); all 14 are present and
  `rendered`. Sized copies are made by `pnpm --dir site portraits` (also run automatically by `dev` and `build`;
  `thumb/` and `md/` are gitignored).
- **Not committed by me, yours to commit:** `site/public/portraits/` (images + manifest), `scripts/` at the repo
  root and `data/runs/v1/self_portraits_raw.json` (your portrait pipeline).

## Open items

1. **Methodology:** the must-fix list in `site/METHODOLOGY_AUDIT.md` (detectors scoring backwards, response-level
   bootstrap, judges who are also contestants, one-sided probe sets, undocumented/unimplemented controls). Confirm
   which landed in the v1 run before any publicity; headlines are computed from the data, so a broken measure becomes
   a published claim.
2. **Quotes need a human pass:** model-page quotes are picked by a fixed rule (`site/src/utils/quotes.ts`). Have David
   approve or replace each before launch.
3. **Share card** for a model shows radar and scores but not the Big Five or the portrait (manual §7b wants both).
4. **Model summaries** ("presents a calm / measured, warm / supportive profile") come from `mpb aggregate` and read
   machine-made; rewrite them on the Python side if wanted.
5. **Hosting:** `siteUrl` is `https://davidbarthwell.com/personality-bench`. I had recommended a standalone domain;
   it's David's call, and either way only that one value changes.
6. Lighthouse was not run (blocked by permissions in my session).

## Next steps for you

1. Commit the portrait files and your pipeline files listed above.
2. Work the methodology must-fixes; ask David before any paid re-run.
3. Get David's sign-off on the 14 quotes and on the 14 self-portraits as published.
4. Rebuild (`pnpm --dir site build`), check the link preview, then ask David before any push or deploy.

Rules that came from David: Big Five only; one sans family, no serif, never two families in one heading; coral
never as text or a data colour; charts keep their meaning (teal above / terracotta below median); readability first;
nothing hardcoded; no paid runs, pushes or deploys without his go-ahead.
