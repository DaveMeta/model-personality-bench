# Handoff: design round 2 finished (2026-12-02)

**Status:** done. Design commit **`eefbed0`** on `main` ("Design round 2: drawer, trading cards, motion and
polish"); this file is committed right after it. `pnpm --dir site build` passes. Checked headless at 1440, 768
and 390: no text under 13.5px, no serif, no page-level sideways scroll, no console errors; the model drawer opens,
flips, prev/nexts and closes on every path with focus returned. An independent polish review was run and its list
fixed. This supersedes the notice in `HANDOFF_DESIGN.md`: you may work in `site/` again.

## What changed in round 2

- **Hero:** compact (brand line + H1 only), animates in; the 14 self-portraits float gently and pause on hover.
- **Model drawer** (`ModelDrawer.tsx`) replaces the model page: slides in and out over the page, `#model=<slug>`
  deep links, prev/next. The self-portrait is a holographic **trading card** (`TradingCard.tsx`) that flips to show
  the model's own prompt. No quote on the card. Round icon buttons for save/share (`IconButton.tsx`). Behavioral
  patterns appear only when one is `elevated`.
- **Charts:** lab marks (not portraits) identify models; Matrix opens on proportional circles (every circle shows its
  score); chart headings describe the chart; icons on every download/share action; one pill style for selects.
- **Motion** respects `prefers-reduced-motion` everywhere (`utils/motion.ts`).
- All rules are in `site/DESIGN_MANUAL.md` (binding).

## How to verify

```
git log --oneline -4          # eefbed0 present
pnpm --dir site build         # passes
pnpm --dir site dev           # open the printed URL
```
Check: the hero animation, click a portrait (drawer), hover/flip the card, Esc, `#model=llama-4-scout`,
the Matrix default view, a transcript (click a matrix circle), and phone width.

## Open items (carried over, still true)

1. **Methodology must-fixes** in `site/METHODOLOGY_AUDIT.md`: confirm which landed in the v1 run before publicity.
2. **Model summaries** ("presents a calm / measured, warm / supportive profile") come from `mpb aggregate`; the slash
   phrasing reads machine-made. Fix on the Python side if wanted.
3. **Share card** for a model shows radar and scores; it doesn't include the portrait or the Big Five.
4. **Self-portraits:** David should sign off on all 14 as published (the site labels each "Self-portrait" and shows the
   model's own prompt on the card's back).
5. Matrix column heads are 14px (15px collided at even column widths); within the 13.5px minimum.
6. Lighthouse not run (blocked by permissions in my session).

## Next steps for you

1. Pull the latest `main`; run the build.
2. Work the methodology must-fixes; ask David before any paid re-run.
3. Get David's sign-off on the self-portraits.
4. Rebuild, check the link preview (`siteUrl` is `https://davidbarthwell.com/personality-bench`), then ask David
   before any push or deploy.

Rules from David: Big Five only; one sans family, no serif, never two families in one heading; coral never as text
or a data colour; lab marks in charts, portraits in hero/collection/drawer; charts keep their meaning (teal above /
terracotta below median); readability first; nothing hardcoded; no paid runs, pushes or deploys without his
go-ahead.
