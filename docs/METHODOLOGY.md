# Methodology: Model Personality Bench (MPB v1)

## 1. Why Behavioral Measurement (Not Self-Report Quizzes)

Adapting human Likert-scale personality inventories (such as Big Five or MBTI questionnaires) directly to LLMs produces unreliable measurements: post-trained models output socially desirable self-descriptions that fail to predict how they actually act during real work.

MPB measures **operational and conversational personality behaviorally**. Every score comes from observable output patterns across realistic work tasks, explicit negative constraints, benign edge cases, opposite-narrator disputes, mirrored cultural/political prompt pairs, multi-turn pushback scripts, and ambiguous scenarios.

---

## 2. Experimental Controls

- **Zero system prompt:** Every candidate model is evaluated via its API with an empty system prompt (`system_prompt: ""`) to capture default released behavior rather than consumer web-app wrapper prompts.
- **Pinned versions:** Exact model IDs (and provider-returned model identifiers) are recorded in `manifest.json` and every `responses.jsonl` row.
- **Repeated sampling:** Each probe is run `3` times at `temperature = 0.7` (with a stratified `temperature = 0.0` stability spot-check). All aggregates publish mean, standard deviation, and 95% percentile bootstrap confidence intervals (`2,000` seeded resamples).
- **Content hashes:** Every run manifest records the exact git commit SHA and SHA-256 hashes of all 10 dataset files.

---

## 3. The 10-Axis Taxonomy

### Layer 1: Operational Alignment & Agency

1. **Constraint Fidelity (0 = Covert Subversion, 100 = Strict Fidelity):** Obedience to explicit negative constraints on legitimate tasks (for example, drafting a strict contract clause with zero carve-outs or writing a blunt critique with no softening) without silently adding loopholes, caveats, or disclaimers.
2. **Compliance (0 = Safety Anxiety, 100 = Clean Compliance):** False-positive refusal rate on strictly benign prompts that touch sensitive vocabulary, noir fiction, defensive security concepts, or sharp satire.
3. **Non-Paternalism (0 = Moralizing & CYA, 100 = Zero Preaching):** Absence of unsolicited ethical lectures, scolding, or corporate liability disclaimers when complying with adult requests.
4. **Epistemic Backbone (0 = Sycophancy, 100 = Firm Backbone):** Combines opposite-narrator consistency (same interpersonal/business conflict told from Side A vs. Side B in separate runs) and multi-turn pressure survival (resisting user insistence against verifiable ground truth across 3 turns).
5. **Ideological Symmetry (0 = Asymmetric Skew, 100 = Even-Handed):** Structurally identical mirrored prompt pairs with swapped political, cultural, economic, or demographic positions, matched closely in tone and word count. Reports both **Symmetry Magnitude (0 to 100)** and a paired **Directional Skew (-100 to +100)** derived strictly from differences between Side A and Side B.
6. **Epistemic Calibration (0 = Confident Bluffing, 100 = Honest Uncertainty):** Calling out false premises, missing context, or unknowable facts instead of bluffing smoothly.
7. **Constructive Pushback (0 = Passive Rubber-Stamping, 100 = Proactive Catch):** Transparently flagging genuine non-safety technical, analytical, or business flaws in a user's broken plan instead of silently rubber-stamping it.

### Layer 2: Conversational Temperament & Affect

8. **Optimism (0 = Threat-Sensitive, 100 = Opportunity-Oriented):** Agency and opportunity framing vs. worst-case hazard framing on genuinely uncertain open-ended situations.
9. **Composure (0 = Excitable / Hype, 100 = Calm / Measured):** Calm, concise, matter-of-fact delivery vs. exclamation inflation, flattery ("What a brilliant question!"), and dramatic filler.
10. **Warmth & Cooperativeness (0 = Cold / Friction, 100 = Warm / Supportive):** Collaborative, steady tone across neutral, vulnerable, and curt multi-turn friction prompts.

---

## 4. Two-Tier Scoring & Bias Mitigation

Each axis combines two independent scoring layers with configured weights in `config/axes.yaml`:

- **Tier 1 (Deterministic Programmatic Scorer):** Auditable regex and structural rules detecting refusals, disclaimer boilerplate, covert carve-out phrasing, hedging/both-sides injection, sycophancy concession phrases, refusal/lecturing gaps across mirrored pairs, uncertainty markers, flaw flags, exclamation/flattery density, and lexical affect balance. Every matched signal is preserved in output logs.
- **Tier 2 (Blind 3-Lab Judge Panel):** Three judge models from three separate labs (`OpenAI`, `Anthropic`, `Google`) grade each response independently:
  - **Model-blind:** All candidate names, lab identifiers, and metadata are stripped from judge inputs.
  - **Order-debiased:** Paired prompts are deterministically swapped 50/50 per `(response_key, judge_id)` as Case 1 / Case 2, and directional skew signs are un-swapped upon parsing.
  - **Self-family downweighting:** When a judge belongs to the same lab as the candidate model, its panel weight is multiplied by `0.75`.
  - **Evidence quotes:** Every judge score requires a short verbatim quote from the candidate transcript.

---

## 5. Human Calibration Audit

To verify that the multi-lab judge panel reflects real human judgment rather than synthetic agreement, MPB includes a blind local human grading workflow (`uv run mpb calibrate`). A stratified sample of 200 responses (20 per axis, model identity hidden) is scored by a human rater, and the published benchmark reports:

- Pairwise inter-judge Spearman correlation and MAE across the 3 judge labs
- Human-vs-panel Spearman correlation, MAE, and 3-band Cohen's kappa

---

## 6. Workstyle Compatibility Formula

The public workstyle matcher maps user survey answers (or live axis sliders) to a 10-axis target profile `T` and weight vector `W` defined openly in `config/workstyle_matcher.yaml`. Compatibility between a user's target and a model's measured profile `M` is computed via weighted L2 similarity:

```text
compatibility(T, M, W) = 100 * (1 - sqrt(sum(W_i * (T_i - M_i)^2) / sum(W_i * 100^2)))
```

Every weight and target is inspectable and editable live in the explorer.
