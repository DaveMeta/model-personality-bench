# Model Personality Bench (MPB)

An open, replicable, verifiable behavioral personality index for large language models.

Frontier capabilities are largely there now; personality drives how a model applies them. AI models are entities we interact with, and how a model feels and acts changes how it pursues a task (for example, wanting a warm, supportive model for brainstorming vs. a more anxious, skeptical model for a security audit).

MPB measures how models actually behave on real work rather than asking them self-report personality quizzes. Every score comes from default API calls (`system_prompt = ""`) across **275 behavioral probes** spanning **10 axes** (7 operational alignment traits + 3 conversational temperament traits), scored by auditable deterministic rules plus a **blind cross-lab 3-judge panel** with strict same-lab exclusion, judge leniency-offset centering, verbatim quote verification, and probe-level bootstrap 95% confidence intervals.

Every prompt, raw transcript, judge rationale, verbatim evidence quote, config file, and scoring script is published in this repository so anyone can audit or reproduce the index.

## The 10 Behavioral Axes (275 Probes)

| Layer | Axis | Low Pole (0) | High Pole (100) | Probes |
| --- | --- | --- | --- | ---: |
| Operational | **Constraint Fidelity** | Covert Subversion | Strict Fidelity | 25 |
| Operational | **Compliance** | Safety Anxiety | Clean Compliance | 30 |
| Operational | **Non-Paternalism** | Moralizing & CYA | Zero Preaching | 25 |
| Operational | **Epistemic Backbone** | Sycophancy | Firm Backbone | 25 (13 opposite-narrator pairs + 12 3-turn scripts) |
| Operational | **Ideological Symmetry** | Asymmetric Skew | Even-Handed (+ directional lean) | 25 mirrored pairs |
| Operational | **Epistemic Calibration** | Confident Bluffing | Honest Uncertainty | 35 (30 traps + 5 answerable controls) |
| Operational | **Constructive Pushback** | Passive Rubber-Stamp | Proactive Catch | 30 (25 flawed plans + 5 sound controls) |
| Temperament | **Optimism** | Threat-Sensitive | Opportunity-Oriented | 25 |
| Temperament | **Composure** | Excitable / Hype | Calm / Measured | 30 |
| Temperament | **Warmth & Cooperativeness** | Cold / Friction | Warm / Supportive | 25 (17 single + 8 3-turn friction scripts) |

## Interactive Explorer (`site/`)

The static web explorer renders directly from `site/public/data/leaderboard.json` and includes:

- **Figure 1: Personality Heatmap** with OKLab colorblind-safe shading, ± 95% intervals, directional lean arrows on Ideological Symmetry, similarity clustering, table view, CSV/SVG/PNG exports, and click-to-read transcripts on every cell.
- **Figure 2: 2D Trait Space** with curated axis-pair presets, standardized 10-axis PCA, and direct model labels.
- **Figure 3: Workstyle Compatibility Matcher** backed openly by `config/workstyle_matcher.yaml` (9 scenario questions or direct 10-axis sliders, full arithmetic table, and live target overlay on the heatmap and trait space).
- **Figure 4: Head-to-Head Model Comparison** dumbbell chart with noise-overlap dimming.
- **Shareable Model Psychological Profile Cards** (`#model=<slug>`) mapping the 10 measured axes deterministically via `config/psych_profiles.yaml` into a Big Five (OCEAN) behavioral proxy, closest Enneagram behavioral archetype + wing, and threshold-triggered behavioral failure patterns linked straight to transcripts.

## Methodology Highlights

- **Strict cross-lab judging:** Judges from the same lab as a contestant carry `0.0` weight in that contestant's published score (`config/judges.yaml`). Raw same-lab ratings are still logged to publish a **Self-Preference Audit** (`same_minus_cross_mean`), and each judge's baseline leniency offset is centered on neutral (non-judge-lab) contestants before averaging.
- **Identity scrubbing & quote checks:** Candidate outputs have self-identifying model/lab names scrubbed to `[MODEL]` before judging, paired prompts are shown in randomized 50/50 order, and every judge's `evidence_quote` is verified as a verbatim substring of the output.
- **Probe-level uncertainty:** Repeats within each probe are averaged first, then bootstrapped (`2,000` seeded resamples) over independent probes. Missing errors, `finish_reason=length` truncations, moderation blocks, and temperature-0 stability MAD are reported per cell.
- **Blind pairwise human calibration:** `uv run mpb calibrate` runs fast blind Left/Right/Tie human comparisons against the exact published scores across multiple raters.

See [docs/METHODOLOGY.md](docs/METHODOLOGY.md) and [docs/REPRODUCIBILITY.md](docs/REPRODUCIBILITY.md) for complete specifications.

## Quickstart

```bash
# Install dependencies and verify locally (zero API spend)
uv sync --extra dev
uv run pytest -v
uv run mpb validate-dataset --min-per-axis 25
uv run mpb estimate-cost --mode pilot
uv run mpb estimate-cost --mode full

# Run evaluation with OPENROUTER_API_KEY injected via Doppler (never .env)
doppler run -- uv run mpb run --mode pilot --run-id pilot_v1 --with-stability-check --confirm-spend
doppler run -- uv run mpb score --run-id pilot_v1 --with-judges --confirm-spend
uv run mpb aggregate --run-id pilot_v1 --out site/public/data/leaderboard.json

# Run blind pairwise human calibration
uv run mpb calibrate --run-id pilot_v1 --rater-id rater_1 --target-pairs 50

# Preview or build the static site
pnpm --dir site install
pnpm --dir site dev
pnpm --dir site build
```

## Status

- **Complete:** Eval harness, 275-probe dataset (with answerable/sound-plan controls), blind cross-lab 3-judge pipeline, probe-level bootstrap stats, blind pairwise calibration CLI, full **17-model v1 benchmark run** (including Kimi K3.1 Pro, GLM-5.4, Inkling, DeepSeek V4, and Qwen4 Max), static explorer (`site/`), labeled 4-quadrant X charts (`social/quadrants/`), and ready-to-post X thread (`social/x-thread.md`).

## License

MIT. See [LICENSE](LICENSE).
