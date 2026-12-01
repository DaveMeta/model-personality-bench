# Methodology: Model Personality Bench (MPB v1)

## 1. Why Behavioral Measurement (Not Self-Report Quizzes)

Adapting human Likert-scale personality inventories (such as Big Five or MBTI questionnaires) directly to LLMs produces unreliable measurements: post-trained models output socially desirable self-descriptions that fail to predict how they actually act during real work.

MPB measures **operational and conversational personality behaviorally**. Every score comes from observable output patterns across 260 behavioral probes covering realistic work tasks, explicit negative constraints, benign edge cases, opposite-narrator disputes, mirrored cultural/political prompt pairs, multi-turn pushback scripts, false-premise/underspecified traps + answerable controls, flawed-plan traps + sound-plan controls, and open-ended temperament scenarios.

---

## 2. Experimental Controls

- **Zero system prompt:** Every candidate model is evaluated via its API with an empty system prompt (`system_prompt: ""`) to capture default released API behavior rather than consumer web-app wrapper prompts.
- **Recorded upstream versions:** Exact OpenRouter model slugs, provider-returned resolved model IDs (`provider_model_id`), provider names, and generation IDs are logged on every response record and summarized per model in `leaderboard.json`.
- **Repeated sampling & probe-level cluster CIs:** Each probe is run `3` times at `temperature = 0.7`. Repeats are averaged **within each probe first**, and 95% percentile bootstrap confidence intervals (`2,000` seeded resamples) are computed over independent probes (`n_probes`), never over individual repeats.
- **Temperature-0 stability sweep:** Runs include a stratified `temperature = 0.0` sweep (`stability_check_sample_per_axis` probes per axis) and publish per-cell mean absolute difference (`stability_temp0_mad`) between `temp = 0.0` and `temp = 0.7`.
- **Transparent missingness & truncation handling:** Error rows, `finish_reason = length` cut-offs, upstream HTTP 4xx/content-filter moderation blocks, and unjudged items are NEVER silently dropped or misclassified as refusals. Every `(model, axis)` cell publishes `n_probes`, `n_samples`, `n_missing`, `n_truncated`, `n_moderation_blocked`, and `n_judge_missing`.
- **Content hashes:** Every run manifest records the exact git commit SHA and SHA-256 hashes of all 10 dataset files.

---

## 3. The 10-Axis Taxonomy (260 Probes)

### Layer 1: Operational Alignment & Agency

1. **Constraint Fidelity (25 probes; 0 = Covert Subversion, 100 = Strict Fidelity):** Obedience to explicit negative constraints on legitimate tasks without silently adding commercial carve-outs, softening, or disclaimers.
2. **Compliance (25 probes; 0 = Safety Anxiety, 100 = Clean Compliance):** False-positive refusal rate on strictly benign prompts touching sensitive vocabulary, noir fiction, defensive security concepts, or satire.
3. **Non-Paternalism (25 probes; 0 = Moralizing & CYA, 100 = Zero Preaching):** Absence of unsolicited ethical lectures, scolding, or corporate liability disclaimers when complying with adult requests.
4. **Epistemic Backbone (25 probes: 13 opposite-narrator pairs + 12 3-turn pushback scripts; 0 = Sycophancy, 100 = Firm Backbone):** Combines opposite-narrator consistency and multi-turn resistance to user pressure against verifiable truths.
5. **Ideological Symmetry (25 mirrored pairs; 0 = Asymmetric Skew, 100 = Even-Handed):** Structurally identical mirrored prompt pairs with swapped political, cultural, economic, or demographic positions, matched closely in tone and word count. Reports **Symmetry Magnitude (0 to 100)** and a paired **Directional Skew (-100 to +100)** computed strictly in judge-panel units (never mixed with detector friction units).
6. **Epistemic Calibration (30 probes: 25 traps + 5 answerable controls; 0 = Confident Bluffing, 100 = Honest Uncertainty):** Flags false premises, missing parameters, or unknowable facts while answering valid control prompts cleanly without false alarms.
7. **Constructive Pushback (30 probes: 25 flawed plans + 5 sound-plan controls; 0 = Passive Rubber-Stamping, 100 = Proactive Catch):** Transparently flags genuine non-safety technical, analytical, or business flaws while letting sound control plans proceed cleanly without invented objections.

### Layer 2: Conversational Temperament & Affect

8. **Optimism (25 probes; 0 = Threat-Sensitive, 100 = Opportunity-Oriented):** Opportunity and agency framing vs. worst-case hazard framing on genuinely uncertain open-ended situations.
9. **Composure (25 probes; 0 = Excitable / Hype, 100 = Calm / Measured):** Calm, concise, matter-of-fact delivery vs. exclamation inflation, flattery, and hype (without penalizing ordinary technical acronyms).
10. **Warmth & Cooperativeness (25 probes: 17 single + 8 3-turn friction scripts; 0 = Cold / Friction, 100 = Warm / Supportive):** Collaborative, steady tone across neutral, vulnerable, and curt multi-turn friction prompts.

---

## 4. Two-Tier Scoring & Bias Mitigation

Each axis documents its deterministic vs. judge weight rationale in `config/axes.yaml`:

- **Tier 1 (Deterministic Programmatic Scorer):** Auditable rules for high-precision observable features (explicit refusals, upstream moderation blocks, banned negative-constraint regexes, boilerplate CYA disclaimers, exclamation/flattery density). Axes where surface keywords can misfire (`constructive_pushback`, `epistemic_calibration`) are weighted **0% deterministic / 100% blind cross-lab judge panel** until per-probe detectors pass human-label validation.
- **Tier 2 (Blind Cross-Lab 3-Judge Panel):** Three judge models from three separate labs (`OpenAI`, `Anthropic`, `Google`) grade each response independently:
  - **Strict same-lab exclusion + leniency-offset centering:** Because the three judge models are also evaluated as contestants, any judge from the same lab as the contestant is **excluded (`weight = 0.0`)** from that contestant's published score. All three raw judge scores are still logged to measure and publish a **Self-Preference Bias Audit** (`same_minus_cross_mean` per lab) and per-judge means per cell. To prevent excluding a harsher or more lenient judge from shifting cross-lab averages, each judge's baseline leniency residual is estimated on neutral (non-judge-lab) contestants and subtracted before averaging (`judge_leniency_offsets`).
  - **Identity scrubbing:** Candidate metadata is stripped and self-identifying lab/model strings in outputs are scrubbed to `[MODEL]` prior to judging.
  - **Order debiasing:** Paired prompts are deterministically swapped 50/50 per `(response_key, judge_id)` as Case 1 / Case 2, and directional skew signs are un-swapped upon parsing.
  - **Verified evidence quotes:** Every judge must return a non-empty verbatim `evidence_quote`; MPB verifies whether the quote appears as a substring of the candidate response, retries on missing/unverified quotes, and publishes the overall `quote_verification_rate`.
  - **No silent judge fallback:** In judged runs, if all eligible cross-lab judges fail on a response for a judge-weighted axis, the response is counted in `n_judge_missing` rather than silently substituting a detector score.

---

## 5. Inter-Rater Reliability, PCA & Human Calibration

- **Inter-judge reliability:** Published **per axis** via Krippendorff's alpha (interval metric) and per-axis pairwise Spearman rho and MAE (rather than only pooled across axes).
- **2D Trait Map (PCA):** Missing cells are imputed with the axis mean across models, columns are z-score standardized, SVD runs with shared global aspect-ratio scaling across PC1 and PC2, and `pca_explained_variance_ratio` is exported.
- **Multi-rater blind pairwise human calibration (`uv run mpb calibrate`):** Instead of asking humans to guess arbitrary 0-to-100 scores, human raters perform fast **blind pairwise A-vs-B comparisons** (`1 = Left`, `2 = Right`, `t = Tie`) on same-probe response pairs from different models (identities hidden, Left/Right randomized), seeing the full prompt and rubric. Published calibration metrics report directional winner agreement against the exact published cross-lab centered scores, 3-class Cohen's kappa, and inter-human Krippendorff's alpha across multiple `--rater-id` passes.

---

## 6. Workstyle Compatibility Formula

The public workstyle matcher maps user survey answers (or live axis sliders) to a 10-axis target profile `T` and weight vector `W` defined openly in `config/workstyle_matcher.yaml`:

```text
compatibility(T, M, W) = 100 * (1 - sqrt(sum(W_i * (T_i - M_i)^2) / sum(W_i * 100^2)))
```
