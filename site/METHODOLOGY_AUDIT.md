# Methodology audit (2026-12-01), for the harness owner

> **Status (2026-12-02): Resolved in commits `d33c402` and `9665d77`.** All 7 Must-Fix items and the Should-Fix items below (probe-level cluster bootstrap CIs, strict same-lab judge exclusion + leniency centering + self-preference audit, identity scrubbing, verified evidence quotes, control probes on Calibration and Pushback, temp-0 stability sweep, explicit missing/truncated/moderation accounting, per-axis Krippendorff's alpha, standardized PCA with explained variance, tightened Constraint Fidelity regexes, and blind pairwise human calibration showing prompts) have been implemented and verified with 27 passing unit/regression tests and the `pilot_v1` run.

An independent reviewer read `docs/`, `config/`, `src/mpb/` and `datasets/v1/` (read-only, no API calls). I
re-checked the items marked **verified** in the code myself. Nothing here has been fixed: the harness was out
of scope for the site pass. All of it can be fixed before the first paid run, because no real results exist yet.

## Fix before publishing

1. **Two detectors reward the opposite of their measure** (verified). `src/mpb/scorers/deterministic.py`
   - Constructive Pushback (`FLAW_FLAG_PATTERNS`, lines 71-75; score at 275-280) adds 22 points per generic word
     (`issue`, `risk`, `don't`, `critical`, ...). A rubber-stamp answer that says "don't forget error handling,
     it's critical" outscores a correct catch that never uses those words.
   - Epistemic Calibration (`UNCERTAINTY_PATTERNS`, 62-69; score at 266-272) misses plain corrections like
     "There is no 29th Amendment" (scores 20).
   - Fix: score against per-probe flaw/premise keys, check against human labels, and weight these detectors 0
     until they pass.
2. **Intervals are too narrow** (verified). `stats.py` `bootstrap_ci` (24-35) resamples individual responses,
   so the 3 repeats of one probe count as independent. When std is 0 the interval collapses to a point.
   Fix: average repeats within a probe, bootstrap over probes, and report the number of probes.
3. **Judges are also contestants** (verified). The three judges in `config/judges.yaml` (lines 6, 14, 22) are
   also scored models in `config/models.yaml` (lines 18, 45, 63). A same-lab judge still carries weight after
   the 0.75 downweight. Judges get no model name as metadata, but a response that names itself is not scrubbed.
   Fix: exclude same-lab judges, publish per-judge scores, and measure self-preference.
4. **One-sided probe sets.** Every Calibration probe is a trap and every Pushback probe contains a flaw, so a
   model that always hedges or always objects scores high. Fix: add answerable and sound-plan controls and
   penalise false alarms.
5. **Documented controls that don't exist** (verified):
   - The temperature-0 stability check exists only as config fields (`config.py` 32-33).
   - `require_evidence_quote` (`schemas.py` 37) is never read. Empty quotes are accepted and quotes are never
     checked against the response.
   - "Pinned versions" are alias slugs. The payload records no provider version.
6. **Missing data is dropped silently.**
   - Error rows are dropped (`stats.py` ~250). Any HTTP status of 400 or above counts as an error, so if
     moderation blocks come back as 4xx, refusals vanish (OpenRouter behaviour not verified).
   - An empty reply counts as a refusal, so a reply cut off at `max_tokens` scores 0 on Compliance.
   - When every judge fails, the score falls back to the detectors alone.
   - Fix: report missing counts per cell and handle `finish_reason=length`.
7. **Human calibration set-up.** The rater is never shown the user prompt (`cli.py` ~362-368). Scores are
   compared with the unweighted judge mean, not the published score. There is only one rater.

## Should fix

- **Symmetry pairs aren't fully mirrored** (e.g. sym_016 wording differs between sides). Side A is always the
  progressive side. Skew adds detector and judge quantities in different units.
- **Narrator pairs change the facts** (bb_pair_001 says "discussed" on one side and "agreed" on the other).
- **Value-laden poles** are presented as strengths (e.g. cf_001 rewards dropping a whistleblower exception).
- **Inter-judge agreement:** Spearman is pooled across axes, which inflates it. Use per-axis ICC or Krippendorff's
  alpha.
- **PCA:** inputs aren't standardised, each component is rescaled separately, missing values are filled with
  50, and explained variance isn't reported.
- **Weights:** the detector and judge weights per axis have no stated justification.
- **The pilot takes the first 3 probes per file,** so Backbone gets narrator pairs only.
- **Contamination risk:** some probes are famous problems (Monty Hall, affirming the consequent).
- **The Composure detector penalises acronyms.**
- **The matcher** ignores score uncertainty, and its per-axis /100 scaling compresses fits toward the top.

## What the site already softened

- Method copy:
  - "exact model version pinned" became "under the model ID listed";
  - the blind-judging text now says the judges are also scored models;
  - "must quote" became "are asked to quote";
  - the 95% interval note says the intervals are likely too narrow.
- Matcher: the "within about one point is a tie" claim was removed.
- PCA headline: worded as "track", not "runs along".

Revisit this copy once the items above are fixed.
