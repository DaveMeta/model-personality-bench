# MPB explorer: design manual

Binding for all work in `site/`. Direction C, "Research grapher", chosen by David on 2026-12-01 from the
direction page (`site/design-review/index.html`, not committed). If a change needs something this manual
doesn't cover, add the rule here first, then build.

## 1. The job

Let anyone see how the models differ in behavior, and let anyone check any number against the transcripts
behind it. A newcomer gets the picture in five seconds. A researcher finds the uncertainty, the method and the
raw evidence without hunting.

David's bar: a clean, minimal information design around the utility; **readability is the top priority**;
credible as research, never generic AI SaaS.

## 2. References

| Reference | Award (checked at source) | We take |
|---|---|---|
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

- One scrolling article: a header (title, lede, and a monochrome editorial woodblock / line-drawing illustration in
  the right column, with run details moved to Method and the footer), a slim sticky section index, then five
  non-redundant panels in order: Figure 1 Matrix (H1 diverging / H2 proportional circles), Figure 2 Key findings &
  spreads (S1 ruled index + S2 spreads + plain-English 10-scale guide), Figure 3 Rankings & fingerprints (R2 ranked
  lollipop default / R1 beeswarm toggle + R3 multi-model 10-axis tracer with 2-model A − B diff column), Figure 4
  Trait map (T2 axis-projected brackets / T1 halo + inspector), Figure 5 Find your model, then Method & data (a
  plain panel with direct gzipped dataset download). Anchors: `#heatmap`, `#findings`, `#rankings`, `#trait-space`,
  `#find-your-model`, `#method`.
- Page max width 1180px; side padding 32px (16px under 640px). Panels span the full content width.
- **Panel anatomy, always in this order:**
  1. Kicker: figure number and the figure's plain name ("Figure 1 · Personality heatmap"), 14px caps, ink-3.
  2. Headline (Source Serif 4, 28px): **a finding computed from the data**, stated plainly so a reader knows what
     to take away ("Models split most on composure: Llama 4 Scout 54, DeepSeek V4 Pro 89"). Never a
     hardcoded claim; it must stay true when the data changes. If no finding applies, use a direct question.
  3. One-line definition in plain words (Source Sans 3, 17px, ink-2).
  4. Tab row: `Chart | Table | Download | Share`, then the figure's own controls on the same line or the next.
  5. The chart (or the table).
  6. Legend and notes (15px, ink-2).
  7. Foot, above a rule: "Data source: Model Personality Bench, run <id>" on the left, the licence from `config.ts` on the right (MIT, as `pyproject.toml` declares).
- Panel: 1px `rule` border, 24px padding (16px under 640px), no radius, no shadow. 32px between panels.
- Prose inside panels and in the header stays under 46rem wide.

## 5. Typography

| Role | Face | Size / line height |
|---|---|---|
| Page title | Source Serif 4, 400 | 44px / 1.1 (34px under 640px) |
| Page description | Source Serif 4 italic | 21px / 1.35 |
| Panel title | Source Serif 4, 400 | 28px / 1.2 |
| Definition, lede, prose | Source Sans 3, 400 | 17-18px / 1.55 |
| Model names, axis names | Source Sans 3, 600 | 16px |
| Scores in cells | Source Sans 3, 600, tabular | 17px |
| ± in cells | Source Sans 3, 400, tabular | 13.5px |
| Secondary labels (lab, poles, ticks) | Source Sans 3, 400 | 14px |
| Group labels | Source Sans 3, 600, caps, +0.08em | 13.5px |
| Controls and tabs | Source Sans 3 | 15-16px |
| Code | system monospace | 14px |

- **Minimum text size: 13.5px anywhere. 15px for anything people must read to use the page.**
- Fonts are self-hosted from `@fontsource-variable` packages (SIL OFL). No font CDNs.
- Tabular lining figures for every number in a chart or table.
- No em dashes in copy. En dash (–) for numeric ranges, true minus (−) for negatives.

## 6. Colour (NYT / FT Warm Editorial Palette, Approved 2026-12-02)

| Token | Hex | Use | Contrast on white |
|---|---|---|---|
| canvas | `#faf8f4` | warm alabaster page ground | |
| paper | `#ffffff` | figure panels and cards | |
| ink | `#161616` | primary text and marks | 18.0:1 |
| ink-2 | `#4a4a46` | secondary text | 8.7:1 |
| ink-3 | `#72716b` | tertiary text and ticks | 4.9:1 |
| rule | `#e4e0d8` | warm hairlines and panel borders | |
| band | `#f4f1ea` | group headers and table stripes | |
| tab-on | `#e6f0f0` | active tab background | |
| accent | `#1b5e63` | deep teal: above-median tone, links, active controls | 7.6:1 |
| you | `#b5472a` | terracotta: below-median tone, safety alerts, user target | 5.2:1 |

**Matrix shading (H1 default + H2 toggle).**
- **H1 (default, NYT column-relative diverging):** Terracotta (`#b5472a`) below the column median, warm bone (`#f7f5f0`) at the column median, deep teal (`#1b5e63`) above the column median, interpolated in CIELAB via D3 (`d3.interpolateLab`). Real 5-to-12-point differences stand out immediately instead of vanishing into a wall of navy; numbers remain exact 0-to-100 scores.
- **H2 (toggle, Bertin proportional circles):** Airy hairline grid where circle diameter and tone encode score. Numbers print inside circles only when they fit cleanly (`r >= 13.5px`); smaller circles stay clean and reveal their exact number on hover and in the tooltip.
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
- **Your target** is always red (`you`): a dashed-outline target row in the heatmap, a red cross in the scatter,
  red slider thumbs.

## 7b. Model psychological profile card

**Big Five only (David, 2026-12-02).** The Big Five (OCEAN) behavioral proxy is the only personality framework
the site shows. No Enneagram, MBTI, temperaments, horoscopes or alignment charts, even though the payload still
carries an `enneagram` field. Headlines use the model's most extreme Big Five rank ("lowest Agreeableness of the 14
models (40.6)").

Clicking any model opens its full profile card (`ModelProfileModal`), also directly addressable at
`#model=<slug>` (so shared model links open that model's card immediately).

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
  serif model headline, source line, and site address. Text stays ≥ 13.5px and zero decorative badges or icons
  are added.

## 8. Interaction

- **Unified selection convention:** Every option selector across every chart (single-select or multi-select) uses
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
- Motion: at most 120ms fades or colour changes. No entrance animations. Respect `prefers-reduced-motion`.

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
