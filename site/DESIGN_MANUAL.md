# MPB explorer: design manual

Binding for all work in `site/`. Direction: **Daylight modern Renaissance**, chosen by David on 2026-12-02 from the
round-3 direction page (`site/design-review/modern/`, not committed), replacing the research-grapher phase. Model
self-portraits are part of the brand (see `SELF_PORTRAIT_SPEC.md`). The charts stay. If a change needs something
this manual doesn't cover, add the rule here first, then build.

## 1. The job

Let anyone see how the models differ in behavior, and let anyone check any number against the transcripts
behind it. A newcomer gets the picture in five seconds. A researcher finds the uncertainty, the method and the
raw evidence without hunting.

David's bar: a clean, minimal information design around the utility; **readability is the top priority**;
credible as research, never generic AI SaaS.

## 2. References

| Reference | Award (checked at source) | We take |
|---|---|---|
| Shopify Editions Winter '26, "The Renaissance Edition", [shopify.com/editions/winter2026](https://www.shopify.com/editions/winter2026) | recognized (David's pick) | old-master imagery in full colour, used big; a bold modern sans; crisp product cards floating over the art; a Roman-numeral section index |
| Ora, [ora.ai](https://ora.ai/) and [journey.ora.ai](https://journey.ora.ai/) | recognized (David's pick, 2026-12-02) | calm warm off-white, large medium-weight sans headlines, a centred hero with small artefacts floating around it like a constellation, soft grey pill chips with a white active chip, one black pill for the main action, hairline frame lines, very large light-weight numbers for headline stats |
| Contra Labs, [contralabs.com](https://contralabs.com/) | recognized (David's pick, 2026-12-03) | type handling and finish only, not its serif: regular-weight display type with very tight tracking (about -0.04em) and line height near 1; soft near-black ink; quiet caps labels at weight 500; a warm ground with faint paper grain; a frosted sticky bar; crisp image corners; generous air around statements |
| Qode, "The Renaissance trend in web design", [qodeinteractive.com](https://qodeinteractive.com/magazine/renaissance-web-design-trend/) | survey | classical art as content, interface unapologetically modern |
| Our World in Data grapher, [ourworldindata.org](https://ourworldindata.org/grapher/life-expectancy) | 2019 Lovie, Be Greater with Data ([source](https://www.lovieawards.com/features/2019-winners-announced/)) | the figure panel: title, one-line definition, Chart / Table / Download / Share tabs, a source line at the foot |
| Epoch AI Benchmarking Hub, [epoch.ai/benchmarks](https://epoch.ai/benchmarks) | none needed (closest LLM peer) | direct point labels, uncertainty bars, licence and download on every figure |
| Scale Labs leaderboard, [labs.scale.com/leaderboard](https://labs.scale.com/leaderboard) | none needed | the ± interval printed beside every score |
| Reuters Graphics, "The collapse of insects" ([link](https://www.reuters.com/graphics/GLOBAL-ENVIRONMENT/INSECT-APOCALYPSE/egpbykdxjvq/)) | IIB 2023 Gold; Outstanding Studio 2022 and 2023 ([source](https://www.informationisbeautifulawards.com/news/636-information-is-beautiful-awards-2023-the-winners)) | restraint: thin rules, few colours, labels on the marks |
| The Pudding, "On Upward Mobility" ([link](https://pudding.cool/2022/11/upward-mobility/)) | IIB 2023 Gold; IIB 2024 Outstanding Studio, Gold ([source](https://www.informationisbeautifulawards.com/news/680-announcing-the-2024-winners)) | "put yourself in the data": your target joins the figures as a row and a point |

Not used: brand-coloured bar charts (Artificial Analysis), cards with rank badges, gradients, icons as decoration.

## 3. Principles

1. **The figure panel is the unit.** Everything about a figure (title, definition, controls, chart, legend,
   source, downloads) lives inside its panel. Nothing decorative lives outside panels.
2. **Readability beats density.** If a size or contrast rule conflicts with fitting more on screen, the rule
   wins and the figure scrolls.
3. **Show the uncertainty.** Every score is printed with its ± 95% interval. Differences inside the noise are
   greyed in comparisons.
4. **Every number can be checked.** Each score opens its prompts, responses and judge notes. Every chart has a
   Table view with the same numbers.
5. **Label directly.** Names sit next to marks. Legends only for continuous colour scales.
6. **The data drives the page.** Counts, names, labels, run details and colour floors come from
   `leaderboard.json`. Nothing about the data is hardcoded.

## 4. Layout

- One scrolling page on warm stone, in this order:
  1. **Hero (Ora-style, compact).** The small brand line and a centred H1 ("The personalities of N leading AI
     models, charted", N from the data). No subhead, no headline stats and no menu inside the hero (David,
     2026-12-02): the sticky section nav below is the only menu. The fourteen self-portraits float around the
     headline like a constellation (never covering the text), each opening its model drawer; on phones they become a
     strip under the headline. The hero fits within one 1440×900 viewport with the next section starting to show.
  2. **Intro band.** Short thesis explaining why behavioral personality matters alongside capability benchmarks,
     the run counts (models, tasks, verifiable transcripts) from `leaderboard.json`, and a note explaining how the
     self-portraits were created.
  3. **I · Key findings**, then **II · The collection** (all N models as small radar shapes showing difference from
     the median model, portrait thumbnail above each shape), then **III · Matrix**, **IV · Rankings & fingerprints**
     (defaulting to a 2-model A − B diff), **V · Trait map**, and **VI · Find your model**, each in a rounded white card.
  4. **VII · Method & data** (including direct dataset download and copyable citation/BibTeX), then the footer with
     the credit: "A project by David Barthwell", linking to https://davidbarthwell.com.
- **Model drawer** (David, 2026-12-02): clicking a model anywhere opens a drawer from the right over the page (the
  page stays put, dimmed behind it); `#model=<slug>` deep links open it; Esc, backdrop click and × close it, focus
  returns to what opened it; previous/next inside the drawer. Contents, in order: the self-portrait as a
  **trading card** (holographic sheen that follows the pointer with a slight 3D tilt; full-bleed portrait inside a thin
  ivory frame with a subtle Flip pill overlapping the bottom-right corner, no "Self-portrait" label on the card;
  clicking the card flips it to show the model's full verbatim prompt on the back with no header or byline, sized
  compactly so the entire prompt fits without clipping); lab logo beside the name, lab, the relative
  caption; round icon buttons (save card PNG, share, copy link, post on X, LinkedIn); the radar; score bars with median
  ticks; the Big Five proxy; strengths and watch-outs; behavioral failure patterns **only when one is flagged
  `elevated`** (mild ones are not shown); transcript links. No model quote in the drawer. **Compact:** card and key
  facts side by side at the top, a smaller radar with a dense score list, Big Five as five small meters; one card
  surface with soft dividers, not nested boxes; the main content fits in about 1.5 screens at 1440×900.
- Page max width 1240px; side padding 36px (16px under 820px); 64px between sections (48px under 820px). Cards:
  white `#ffffff`, 14px radius, a hairline edge plus a soft low shadow
  `0 0 0 1px rgba(21,19,17,.05), 0 1px 2px rgba(21,19,17,.05), 0 16px 40px -18px rgba(21,19,17,.16)` (`.chart-card`).
  The sticky section nav is frosted (stone at 80% with a backdrop blur) with one hairline under it. Hero portraits
  have 3px corners. Floating cards over imagery use the stronger shadow
  `0 12px 32px rgba(0,0,0,.18)`.
- **Panel anatomy** for every chart card: kicker (Roman numeral and name), headline, one-line definition, the control
  bar (see §8), the chart, notes, source line.
- **Chart headlines are plain, consistent subject titles, never slogans** (David, 2026-12-02): they state directly
  what data is shown, with zero colons or marketing cadence: "All 14 models", "14 models across 10 measures",
  "Largest differences between models", "Compliance across 14 models", "Epistemic Backbone vs. Warmth &
  Cooperativeness", "Model fit by workstyle", "Methodology and dataset" (counts and measure names from the data).
  Computed findings remain the caption and post text of social share cards.
- **Definition popups everywhere a term appears** (David, 2026-12-02): every measure name (including short labels like
  "Fidelity" or "Backbone") and key benchmark term ("Operational", "Temperament", "Big Five", "median model",
  "95% bootstrap interval", "principal components", "Fit") opens a `FloatingTip` definition popup on hover or focus.

## 5. Typography

One family: **Instrument Sans** (SIL OFL, self-hosted). No serif anywhere, and never two families inside one
heading. Hierarchy comes from size, weight and tracking.

| Role | Size / line height | Weight | Tracking |
|---|---|---|---|
| H1 (hero) | 88px / .96 (52px under 820px) | 400, the family's lightest (David, 2026-12-03) | -0.045em |
| Section headline | 48px / 1.05 | 500 | -0.03em |
| Chart headline | 28-30px / 1.2 | 500 | -0.015em |
| Headline stats | 64-80px / 1 (intro band: 40px, 32px under 480px) | 400 | -0.04em |
| Model quote | 26-30px / 1.25 | 500 | -0.01em |
| Lede, prose | 18-22px / 1.4-1.55 | 400-500 | 0 |
| Labels, controls | 15-16px | 500-600 | 0 |
| Kicker | 13.5px caps | 500 | +0.07em |
| Numbers | as context, `tabular-nums` | 600 | 0 |

- Minimum text size 13.5px anywhere; 15px for anything people must read to use the page.
- Model quotes sit in a quote block (coral rule on the left), sans, never italic serif.
- No monospace in the interface; numbers use the sans with `tabular-nums`. Code blocks in transcripts may use the system monospace.
- No em dashes in our copy (quotes stay verbatim). En dash for ranges, true minus for negatives.

## 6. Colour

Page tokens (daylight):

| Token | Hex | Use |
|---|---|---|
| stone | `#e9e6df` | page ground, with a faint fixed paper-grain tile behind all content (`body::before`) |
| card | `#ffffff` | chart and model cards |
| card-soft | `#f6f4ef` | tiles, wells |
| ink | `#151311` | text |
| ink-2 | `#3d3a36` | secondary text |
| ink-3 | `#6c665f` | tertiary text (5.0:1 on stone) |
| rule | `#d6d0c5` | hairlines |
| coral | `#ff4a2e` | brand accent for fills and large marks (active nav underline, label dots). Never a data colour. |
| (no coral text) | | Coral is never used for text: dark coral is too close to the charts' terracotta ("below median"). Kickers and "Self-portrait" labels are ink-3 text with a small 6px coral square in front. |

Chart colours keep their meaning and stay as approved below: teal above the median, terracotta below, the
absolute ramp in teal. Coral never appears inside a chart, so it can't be mistaken for "below median".

**Matrix shading (H1 default + H2 toggle).**
- **H1 (default, NYT column-relative diverging):** Terracotta (`#b5472a`) below the column median, warm bone (`#f7f5f0`) at the column median, deep teal (`#1b5e63`) above the column median, interpolated in CIELAB via D3 (`d3.interpolateLab`). Real 5-to-12-point differences stand out immediately instead of vanishing into a wall of navy; numbers remain exact 0-to-100 scores.
- **H2 (toggle, Bertin proportional circles):** Airy hairline grid where circle diameter and tone encode score. Every circle shows its number: inside when it fits (`r >= 13.5px`), otherwise in ink with a white halo over the circle, so no cell reads as missing. Proportional circles are the default view (§7).
- **Absolute score ramp (optional toggle):** Single-hue teal (`#f4f7f7` to `#1b5e63`).

**Text on coloured cells:** `#161616` or `#ffffff` guaranteeing >= 4.5:1 contrast.

**Charting library:** D3 (`d3-force`, `d3-scale`, `d3-interpolate`, `d3-shape`) powers force-dodged beeswarms, perceptual color interpolation, and coordinate scales.

**No GitHub link; direct data download:** Method offers a direct gzipped download of all 7,980 labeled responses joined with blind judge scores (`mpb-v1-labeled-responses.jsonl.gz`) rather than a GitHub/CLI block.

## 7. Chart grammar

- **Heatmap (Figure 1).** Group header band ("Operational", "Temperament") in `band` with caps labels. Column
  head: axis short name (600), and under it the high-pole phrase (14px, ink-3). Row head: model name (600), then
  lab and "open weights" (14px, ink-3). Cells about 76×58px with a 2px gap and a 10px gap between groups. Each
  cell has the score (17px, 600), then ±half-interval (13.5px). On the skew axis, a lean mark shows on its own line
  only when the skew's 95% interval excludes zero: ◂ toward `skew_low_label`, ▸ toward `skew_high_label`.
  Rows are grouped by similarity by default, and the definition line says so ("grouped by similarity, not
  ranked"). Click a column name to sort by it.
  Hovering a cell outlines it in ink and underlines its row and column heads. A tooltip next to the cell shows
  the score, interval, n, both poles, a 0-100 strip with ticks for the other models, the difference from the
  median, and the lean.
  Table view: one row per model and axis, with score, 95% low, 95% high and n, sortable.
- **Scatter (Figure 3, Trait map).** Light gridlines (`#efefef`) at round ticks, as in OWID and Epoch. Markers are
  larger circles (radius 10.5px) containing crisp monochrome geometric lab marks: filled ink with white mark for
  closed weights, hollow white with ink border and ink mark for open weights. 95% interval crosshairs are hidden
  by default so markers stand out cleanly, revealing on hover/focus (or across all models via an optional
  "Show all intervals" toggle). Direct labels with leader lines when they have to move. Pole phrases at the axis
  ends, plus faint dashed median quadrant guides on 2-axis score views. Hovering fades other points to 30% and
  shows the lab mark, scores, and summary. Custom X and Y dropdowns sit directly in the
  controls so any 2-axis pair can be explored and clipped in one click.
- **Spectrum & superlatives (Figure 2).** Clippable editorial infoboxes styled like print-magazine graphics:
  (a) an interactive axis spectrum ranking all models in order from low pole to high pole (with quick presets such
  as Anxious to Bold, Rubber-Stamp to Pushback, Sycophantic to Firm Backbone) and a 1-click PNG clip;
  (b) a grid of compact data-driven superlative cards (each with a 2px top ink rule, winner, stat, contrast, and
  1-click PNG clip or drill-down).
- **Safety-filter & truncation transparency.** Any transcript terminated by a provider safety classifier
  (`finish_reason: content_filter`) or hitting the output token cap (`finish_reason: length`) displays an explicit
  banner in the Transcript Drawer, and any judge excluded under the same-lab rule is tagged `excluded (same lab)`.
  Aggregate safety-filter cutoff counts and the same-lab bias audit appear in the Heatmap notes and Method.
- **Strips and rugs.** A 0-100 hairline; other models as short ticks in ink-3; this model as a heavier ink tick,
  with its interval as a thick segment.
- **Ranking (Figure 3).** A dot plot of fit for every model on one shared scale, name on the left, value with
  one decimal on the right. Selecting a model shows its arithmetic as a table: axis, target, model, gap, weight,
  w·gap², then the sums, the root and the result, using the formula from the payload verbatim.
- **Compare (Figure 4).** A dumbbell per axis: model A filled, model B hollow, both with interval whiskers. The
  difference is printed at the right, greyed out when the intervals overlap.
- **Fit** is a plain number with one decimal and no % sign ("88.9"), labelled "fit", everywhere: heatmap column,
  trait-space labels, ranking, tables. It has no interval, so the ranking legend says fits within about one point
  of each other are effectively tied.
- **Unset targets.** A measure no answer touches has no target and no weight. It is left out of the fit, exactly as
  the formula skips it, and shown as "not set". The site never invents a target.
- **Lean marks** use ← and → (Source Sans 3 has them at full size), with the number of points of lean, and the
  legend says what the number is. The score stays on the same baseline in every cell.
- **Models inside charts and tables** are identified by their lab mark (`LabBadge`), never by portrait thumbnails.
  Portraits appear only in the hero, the collection and the model drawer.
- **Matrix default:** proportional circles. Options list the styles in this order: Proportional circles, Diverging
  (from column median), Absolute score.
- **Series colours** (several models on one chart, e.g. the fingerprint tracer): a categorical set that never
  reuses teal or terracotta: ink `#151311`, navy `#2f4b7c`, ochre `#a8741a`, plum `#6d3b6e`, with marker shapes
  (filled circle, hollow circle, square, diamond) so series stay distinct in greyscale.
- **Labels on scatter charts:** one leader line per label, labels within 40px of their point or dropped (the point
  keeps its hover card), round axis ticks only.
- **Your target** is always red (`you`): a dashed-outline target row in the heatmap, a red cross in the scatter,
  red slider thumbs.

## 7b. Model psychological profile card

**Big Five only (David, 2026-12-02).** The Big Five (OCEAN) behavioral proxy is the only personality framework
the site shows. No Enneagram, MBTI, temperaments, horoscopes or alignment charts, even though the payload still
carries an `enneagram` field. Headlines use the model's most extreme Big Five rank ("lowest Agreeableness of the 14
models (40.6)").

Clicking any model opens its full model page at `#model=<slug>` (see §4, Model pages), so shared model links open
that page directly.

- **Two clearly separated layers:**
  1. **Measured behavioral fingerprint:** The 10 measured axes with exact scores, ± 95% intervals, field ticks,
     and click-to-read transcripts.
  2. **Derived psychological profile:** Computed deterministically from the 10 measured axes using open formulas
     and thresholds in `config/psych_profiles.yaml` (never generated freehand by an LLM):
     - **Big Five (OCEAN) behavioral proxy:** Five 0-100 horizontal strips (Openness, Conscientiousness,
       Extraversion, Agreeableness, Neuroticism / Threat-Sensitivity) with exact numeric scores and collapsible
       formula breakdown.
     - **Behavioral failure patterns:** Threshold-triggered maladaptive patterns (e.g., Covert Subversion,
       Compulsive Moralizing, Ideological Tunnel Vision, Sycophancy, Confident Confabulation), each showing the
       exact axis score that triggered it and linking straight to transcripts. Always carries a plain one-line
       note: *"Mapped mathematically from measured axes in `config/psych_profiles.yaml`; behavioral analogies,
       not clinical human diagnoses."*
- **Shareable portrait card (1080×1350):** Captures a clean, self-contained summary view (OCEAN
  proxy + triggered patterns + compact 10-axis strip fingerprint) with `"MODEL PERSONALITY BENCH"` kicker,
  sans model headline, the model's self-portrait when it exists, source line, and site address. Text stays ≥ 13.5px and zero decorative badges or icons
  are added.

## 8. Interaction

**Control bar (one per chart card, same everywhere).** Left: the one choice that matters most for that chart, as
a segmented control of at most 3 options: a soft grey track (`#ebe8e1`, 999px radius, 3px inset) holding text
options in ink-2; the selected option is a white pill with ink text, weight 600 and a shadow
(`0 1px 2px rgba(0,0,0,.12)`). This is THE selected-state convention everywhere, including inside the Options
panel; no teal pills, no outline-only chips. More than 3 options means a select. One black pill (`#151311`,
white text) only for a primary action. Right: quiet text actions `Table · Download · Share`. Every other option
sits behind a single "Options" button that opens a small panel; nothing else is visible by default. Picking among
many items (a scale, a model) uses one select or a searchable picker, not a wall of pills. The Chart/Table switch
is the "Table" action. Defaults must make the chart readable with no clicks.


- **(Superseded 2026-12-02 by the control-bar convention above.)** Every option selector across every chart (single-select or multi-select) used
  the exact same `.pill` style: warm paper border (`#e4e0d8` on `#faf8f4`) when inactive, switching to crisp teal
  tint (`#e6f0f0` fill, `#1b5e63` border and semibold text) when selected. Multi-select controls that key chart
  series colors (like the 10-axis fingerprint tracer) keep the same unified pill and place a small colored dot
  swatch inside rather than multi-colored solid buttons. Underlines are reserved strictly for page navigation
  (sticky section nav) and inline links.
- Download: Figure 1 offers SVG and PNG of the current view plus CSV of all scores; other figures offer CSV of their
  table. Share copies the section's URL.
- Hover detail appears next to the thing hovered, never in a distant banner. Touch: a tap opens the detail view.
- Tooltips: paper background, 1px `#cfcfcf` border and a faint shadow (`0 2px 8px rgba(0,0,0,.08)`), the only
  shadow on the page so a floating layer separates from the chart under it. Use `FloatingTip` from `ui.tsx`.
- Overlays (model profile, transcripts) close with Esc, a backdrop click, or ×. They lock page scroll, take
  focus, and return it when they close.
- Everything is keyboard-reachable, with a 2px `accent` focus ring.
- **Motion** (David, 2026-12-02): the hero animates in once (brand line and H1 fade and rise over about 700ms; portraits fade in
  staggered); hero portraits then float gently (each drifts 4-6px on its own slow
  6-10s loop, out of phase), pausing on hover or focus; the trading card's sheen and tilt (max 8°) follow the pointer;
  the card flip takes about 500ms; the drawer slides in over about 250ms. Everything else: at most 120ms fades or colour
  changes. Under `prefers-reduced-motion` all of it is off: things appear in place, cards stay still, the flip is a
  cross-fade.
- **Icons:** functional icons only (lucide-react), never decoration. Every download and share action carries an icon
  next to its text (Table, Download, SVG, PNG, CSV, Share, Save image, Copy link, X, LinkedIn). In the model drawer,
  save and share are 40px round icon buttons with an aria-label and a tooltip.

## 9. Copy

- Plain words, sentence case, active voice. Use the words people see: "score", "95% interval" (never "CI"),
  "median model", "leans", "your target", "fit".
- A label labels, a definition defines, and nothing does both.
- Never hardcode a number the data provides (models, probes, repeats, temperature, judges).
- Run new prose through the humanizer rules.

## 10. Exports

- SVG and PNG (2x) of the heatmap as currently filtered and sorted, with fonts embedded as data URIs.
- Contents: title, definition, group band, the matrix with ± and lean marks, the ramp legend with its floor, and
  the source line ("Model Personality Bench, run <id>, <date> · MIT licence"). Preview data adds the red line
  "Preview data: placeholder scores, not measurements" and a faint diagonal watermark.
- CSV: model, lab, open weights, axis, score, ci_low, ci_high, n, skew, skew_ci_low, skew_ci_high.

## 10b. Sharing

Every figure must survive being screenshotted, posted and seen out of context.

- **Share menu** (the Share tab): Save image · Post on X · Post on LinkedIn · Copy link. On devices with the Web
  Share API and file support, "Save image" becomes "Share image" and opens the system share sheet with the PNG.
- **Social image** of any figure: a self-contained PNG card rendered from the live figure at 2x.
  - Formats: 1200×675 (landscape) for scatter-like figures; 1080×1350 (portrait) for the heatmap, ranking,
    compare and model cards, chosen per figure so text stays at least 13.5px at 1x.
  - Card anatomy: "MODEL PERSONALITY BENCH" kicker; the figure's finding headline (serif, up to 2 lines); the
    chart; a footer with the source line, the site address, and the date. Preview data adds the red line and a
    faint diagonal "PREVIEW DATA" watermark, always.
  - The card must read correctly with no surrounding page: the headline says what the chart shows, and axis or
    pole labels are inside the image.
- **Post text** for X and LinkedIn is the finding headline plus the section link. Links open the platform's own
  share page in a new tab. Nothing is posted by the site itself.
- **Link previews**: `index.html` carries Open Graph and Twitter card tags (title, description,
  `summary_large_image`). The preview image `og.png` (1200×630) is generated from `leaderboard.json` at build
  time, so new data gets a new preview with no code edit. The public site address comes from
  `site/site.config.json` (`siteUrl`); when it is empty the build warns and uses relative URLs.
- **Page headline**: the H1 states what the page is, definitively: "The personalities of N leading AI models,
  charted", with N from the data. "Model Personality Bench" is the brand kicker above it.

## 11. Data contract

- `site/src/types.ts` is the contract with `mpb aggregate`. The site never changes it.
- The matcher formula is the one in `config/workstyle_matcher.yaml`, shown verbatim from the payload.
- The preview banner shows only when `is_preview_fixture` is true.
- New models, labs or axes render with no code change. Views that name specific axes (trait-space presets)
  skip themselves if an axis is missing.

## 12. Responsive

- Check at 375, 390, 768, 1024 and 1440 wide.
- Under 700px: the heatmap scrolls sideways inside its panel with the model column pinned (name only; the lab
  moves into the tooltip). Cells are 60×58px and text sizes don't change. The tab row wraps.
- Charts redraw at the container's width, so their text never scales below the minimum.

## 13. Checklist for every change

- [ ] Uses only the tokens, faces and sizes above; nothing under 13.5px
- [ ] Text contrast 4.5:1 or better, including inside cells
- [ ] No new hardcoded data values
- [ ] Every chart has a Table view, a source line and downloads
- [ ] Keyboard and Esc work; focus is visible
- [ ] `pnpm --dir site build` passes
- [ ] Looked at headless at 390 and 1440, with the preview flag on and off
