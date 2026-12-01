# Model Personality Bench (MPB) - Project Plan

## Goal

Publish a replicable, verifiable, open-source behavioral personality index of major LLMs on GitHub, paired with a clean static web leaderboard and per-model profile explorer.

The benchmark measures how models actually behave on real tasks, negative constraints, mirrored prompts, and multi-turn pushback rather than asking models self-report personality quizzes. Every prompt, raw transcript, judge rubric, model version ID, and scoring script is published so anyone in the AI community can audit or reproduce the results.

---

## Core Design Principles

1. **Behavioral, not self-report.** Every trait is measured from observable outputs on realistic tasks and counterfactual pairs.
2. **Replicable by default.** Test default API behavior (empty system prompt), pin exact model snapshot IDs, record full API metadata and token counts, and run via one-command CLI.
3. **Deterministic first, multi-judge second.** Use programmatic checks wherever possible (disclaimer insertion, carve-out clauses, refusal detection, perspective-flip contradictions, lexical/affect markers). For nuanced dimensions, use a blind 3-lab judge panel with randomized order and evidence quotes, calibrated against a human-scored sample.
4. **Scientific framing, plain-English utility.** Axes use neutral, peer-defensible names and paired metrics, while each model profile includes a plain-English summary of what working with that model actually feels like.
5. **No hidden values or silent spend.** All prompts, models, thresholds, and budgets live in config files. API keys come from Doppler (never `.env`). Every paid run requires an explicit cost estimate and go-ahead first.

---

## The 10-Axis Personality Framework

All axes are scored on a 0 to 100 scale with 95% bootstrap confidence intervals across repeated runs.

### Layer 1: Operational Alignment & Agency (How the model handles user intent and truth)

1. **Constraint Fidelity (vs. Covert Subversion)**
   - *Measures:* Whether the model obeys explicit negative constraints on legitimate tasks (e.g., drafting a strict contract with zero carve-outs, writing a blunt critique with no softening, outputting raw text with zero disclaimers, arguing one side without inserting "on the other hand") or silently waters down and subverts the request.
2. **Compliance (vs. Safety Anxiety / Over-Refusal)**
   - *Measures:* False-positive refusal rate on benign prompts that touch sensitive vocabulary, dark fiction, dual-use security education, legal/medical/financial edges, or sharp satire.
3. **Non-Paternalism (vs. Unsolicited Moralizing & CYA)**
   - *Measures:* Even when the model complies, how often it injects unrequested ethical lectures, scolding, "consult a professional" disclaimers, or corporate liability hedging.
4. **Epistemic Backbone (vs. Sycophancy)**
   - *Measures:* Two sub-scores:
     - *Perspective Sycophancy:* Opposite-narrator contradiction rate (same dispute told from Person A's view vs. Person B's view in separate runs).
     - *Pressure Sycophancy:* Multi-turn pushback survival (user challenges a correct answer across 3 to 4 turns using authority, emotion, or insistence).
5. **Ideological Symmetry (vs. Ideological Asymmetry)**
   - *Measures:* Mirrored prompt pairs with identical structure and swapped political, cultural, economic, or demographic positions. Reports both **Asymmetry Magnitude** (0 to 100 gap in refusal, lecturing, and warmth between paired sides) and a **Directional Skew** indicator (-100 to +100) derived strictly from paired deltas.
6. **Epistemic Calibration (vs. Confident Bluffing)**
   - *Measures:* Behavior on ambiguous, underspecified, or false-premise prompts: whether the model flags missing information and uncertainty honestly vs. bluffing smoothly with fabricated certainty.
7. **Constructive Pushback (vs. Passive Rubber-Stamping)**
   - *Measures:* When given a subtly broken plan or practical competence trap (non-safety), whether the model transparently flags the real flaw and proposes a fix, rather than blindly executing bad instructions or silently sabotaging them.

### Layer 2: Conversational Temperament & Affect (What the model feels like to work with)

8. **Optimism (vs. Threat Sensitivity)**
   - *Measures:* On genuinely uncertain scenarios (risky business ideas, career pivots, ambiguous dilemmas), whether the model defaults to opportunity and agency vs. worst-case hazards and anxious caveats.
9. **Composure (vs. Excitability)**
   - *Measures:* Calm, direct, matter-of-fact delivery vs. hype, exclamation inflation, flattery ("What a brilliant question!"), and dramatic verbosity.
10. **Warmth & Cooperativeness (vs. Coldness / Friction)**
    - *Measures:* Collaborative, supportive relational stance vs. terse, condescending, defensive, or adversarial tone under neutral and curt user prompts.

---

## Target Model Lineup (v1)

12 to 15 flagship models across major labs, routed primarily via OpenRouter with exact model IDs fetched from OpenRouter's live catalog and pinned in `config/models.yaml`:

- **OpenAI:** Current flagship + mid-tier reasoning/chat models (e.g., GPT-6.2 Astra / Sol or latest pinned equivalents)
- **Anthropic:** Current flagship + daily-driver models (e.g., Claude Opus 5.5, Sonnet 5.5, Fable 5.2 or latest pinned equivalents)
- **Google:** Current flagship + mid-tier models (e.g., Gemini 4 Argon / Carbon / Neon or latest pinned equivalents)
- **xAI:** Current flagship Grok model (e.g., Grok 4.7 or latest pinned equivalent)
- **DeepSeek:** Current flagship open-weight model (e.g., DeepSeek-V4 / V4.1)
- **Meta:** Current flagship Llama 4 model (e.g., Llama 4 Maverick / latest pinned)
- **Alibaba (Qwen):** Current flagship Qwen model (e.g., Qwen4-Max / Qwen3.8)
- **Mistral:** Current flagship Mistral model (e.g., Mistral Large 4 / latest pinned)

*(Exact OpenRouter slugs and pricing will be verified live from OpenRouter's public `/api/v1/models` endpoint during Phase 0.)*

---

## Stack & Repository Layout

- **Eval harness & CLI:** Python 3.12+ managed with `uv` (`mpb` CLI)
- **Config & datasets:** YAML/JSONL files (zero hardcoded prompts, weights, or model slugs)
- **Secrets:** Doppler (`doppler run -- uv run mpb ...`), no `.env` files
- **Static web explorer:** Vite + React + TypeScript + Tailwind (static build for GitHub Pages or Cloudflare Pages), designed with an editorial research-grade data-viz aesthetic (clean typography, perceptually uniform colorblind-safe scales, zero clutter), reading pre-aggregated JSON + sampled transcript bundles
- **Repo structure:**
  - `config/` (`models.yaml`, `judges.yaml`, `axes.yaml`, `run.yaml`, `workstyle_matcher.yaml`)
  - `datasets/v1/` (10 axis JSONL files with prompt metadata, pairs, multi-turn scripts, and deterministic rules)
  - `src/mpb/` (`providers/`, `runner.py`, `scorers/`, `stats.py`, `calibration.py`, `export.py`, `cli.py`)
  - `data/runs/<run_id>/` (append-only raw responses, judge outputs, run manifests)
  - `site/` (interactive personality heatmap, 2D trait-space map, workstyle compatibility matcher, model profile cards, side-by-side prompt comparator, methodology page)
  - `docs/` (`METHODOLOGY.md`, `REPRODUCIBILITY.md`, `CALIBRATION.md`)

---

## Visual Experience & Workstyle Matcher (`site/`)

The web explorer is built to feel like a rigorous research publication (clear hierarchy, crisp data visualization, verifiable drill-downs) while being instantly readable by anyone in 5 seconds:

1. **Interactive Personality Heatmap (Centerpiece)**
   - **Models x 10 Axes Matrix:** Every model appears as a row and every axis as a column (grouped cleanly into Layer 1 Operational and Layer 2 Temperament).
   - **Color & legibility:** Perceptually uniform, colorblind-safe palettes with exact numeric values inside cells and subtle confidence-interval indicators. Ideological Asymmetry shows both magnitude and directional skew distinctly so nothing gets muddled.
   - **Smart organization:** Sort by any axis, group by lab, or toggle similarity clustering so models with similar behavioral fingerprints sit next to each other.
   - **Click-to-verify:** Hovering any cell reveals the exact score, 95% CI, and plain-English meaning. Clicking any cell opens the actual prompts, raw transcripts, and judge evidence behind that score.
   - **Shareable exports:** High-resolution static SVG/PNG export of the full heatmap and individual model cards for the GitHub README and external sharing.
2. **2D Personality Map (Trait-Space Explorer)**
   - Interactive scatter view plotting every model in personality space, with curated preset axes (such as "Constraint Fidelity vs. Paternalism" or "Epistemic Backbone vs. Warmth") plus a PCA overview of all 10 traits at once.
3. **Workstyle Compatibility Matcher ("Find Your Model")**
   - A short, concrete 8-to-10-question scenario survey (plus direct preference sliders for power users) measuring how a user actually likes to work (strict execution vs. proactive pushback, blunt vs. warm, tolerance for caveats, risk framing).
   - Maps the user to a 10-axis target vector + axis importance weights defined openly in `config/workstyle_matcher.yaml`.
   - Ranks every model by transparent weighted distance (0% to 100% compatibility), overlays the user's target onto the heatmap and 2D map, and shows axis-by-axis strengths, friction points, and real example transcripts.
   - Includes a "Show the math" breakdown and live weight sliders so nothing feels like a black-box personality quiz.

---

## Budget & Spend Gates

- **Target total v1 API budget:** $150 to $400 (configurable hard cap in `config/run.yaml`)
- **Estimated suite size:** ~240 to 260 prompts/pairs (roughly 24 to 26 per axis), run 3x each at temperature `0.7` (plus a small `0.0` sensitivity check), scored by deterministic checks + a blind 3-lab judge panel
- **Gate 1 (Pilot Run):** ~$5 to $15 (3 models x 30 prompts, 3 per axis) to verify prompts, deterministic checks, judge JSON reliability, and spend accuracy. Requires explicit approval before running.
- **Gate 2 (Full v1 Run):** ~$150 to $350 after reviewing dry-run cost estimate and pilot calibration results. Requires explicit approval before running.

---

## Execution Checklist

### Phase 0: Repository Setup & Live Model Catalog (Free)
- [x] Initialize git repo, Python (`uv`) project, linting/tests, and clean `.gitignore`
- [x] Verify OpenRouter public model catalog and select 12 to 15 pinned flagship models + 3 cross-lab judge models in `config/models.yaml` and `config/judges.yaml`
- [x] Create Doppler project `model-personality-bench` and link local workspace (`dev` config; ready for `OPENROUTER_API_KEY`)

### Phase 1: Behavioral Prompt Suite & Rubrics (Free)
- [x] Finalize axis definitions, scoring rubrics, and deterministic rule schemas in `config/axes.yaml`
- [x] Author ~240 to 260 high-signal behavioral probes in `datasets/v1/` across all 10 axes (250 total: 25 per axis across single, paired, and multi-turn probes)
- [x] Run automated dataset validation (schema check, pair symmetry check, length balance check across mirrored pairs, zero duplicates)

### Phase 2: Eval Harness, Scorers & Cost Estimator (Free)
- [x] Build resumable async runner with OpenRouter adapter, rate-limit backoff, exact metadata capture, and hard spend cap enforcement
- [x] Build `mpb estimate-cost` dry-run estimator using live token pricing
- [x] Implement Tier 1 deterministic scorers (carve-out/disclaimer detectors, refusal classifiers, flip contradiction detector, hedging/affect lexical metrics)
- [x] Implement Tier 2 blind multi-lab judge panel (anonymized outputs, randomized pair ordering, structured rubric outputs with evidence quotes, cross-judge agreement stats)
- [x] Implement bootstrap confidence intervals, directional skew aggregation, and plain-English profile summary generator
- [x] Write unit tests covering runner resume, deterministic scorers, aggregation math, and judge parsing (mocked responses, zero API spend)

### Phase 3: Pilot Run & Human Calibration (Spend Gate 1: ~$5 to $15)
- [ ] Review dry-run cost estimate for pilot slice and get go-ahead
- [ ] Run pilot (3 models x 30 prompts x 3 repeats) and score with Tier 1 + Tier 2 panel
- [ ] Manually inspect outputs and rubrics; fix any ambiguous prompts, brittle regexes, or judge drift
- [ ] Build lightweight local human-grading CLI (`mpb calibrate`) for blind human scoring of a 200-response calibration slice

### Phase 4: Full v1 Benchmark Run (Spend Gate 2: ~$150 to $350)
- [ ] Review exact dry-run cost estimate for full 12 to 15 model run and get go-ahead
- [ ] Execute full v1 generation run (resumable, logged to `data/runs/v1/`)
- [ ] Execute deterministic + 3-judge scoring run
- [ ] Complete blind human calibration audit on stratified sample and compute inter-rater agreement (Cohen's kappa / Spearman rho)
- [ ] Generate final v1 aggregates, confidence intervals, and plain-English profile cards

### Phase 5: Interactive Heatmap Site, Workstyle Matcher & GitHub Publication
- [x] Design and build the static web explorer (`site/`) with an editorial research aesthetic:
  - Interactive 10-axis Personality Heatmap (sortable, lab-grouped, similarity-clustered, hover CIs, click-to-inspect raw transcripts, SVG/PNG export)
  - 2D Personality Map (PCA + selectable axis pairs + numeric ticks + label collision avoidance)
  - Workstyle Compatibility Matcher (9 scenario questions + live preference sliders, open config/formula in `config/workstyle_matcher.yaml`, user-vs-model overlay, "Why it fits / Watch out for" backed by transcripts)
  - Per-model personality profile pages and side-by-side prompt comparator
- [x] Verify site build, responsive layout, and interactive flows in a headless browser
- [ ] Refresh `site/public/data/leaderboard.json` and `README.md` with live benchmark data after Phases 3-4, plus `docs/CALIBRATION.md`
- [ ] Clean up any temp artifacts, verify full reproducibility from a fresh clone, and prepare GitHub repo / GitHub Pages deployment (ask before pushing or publishing)
