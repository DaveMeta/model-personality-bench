# Reproducibility Guide

Anyone can audit the datasets, verify deterministic scoring locally for free, or reproduce an entire benchmark run from scratch.

## 1. Local Setup (Zero API Spend)

```bash
git clone <repo-url>
cd model-personality-bench
uv sync --extra dev
```

Verify the environment, unit tests, and prompt dataset integrity:

```bash
uv run pytest -v
uv run mpb validate-dataset
uv run mpb list-models
uv run mpb list-axes
```

## 2. Inspect Cost Before Running Any API Calls

```bash
uv run mpb estimate-cost --mode pilot
uv run mpb estimate-cost --mode full
```

Refresh live OpenRouter token prices without spending credits:

```bash
uv run mpb sync-catalog
```

## 3. Running an Evaluation (Requires `OPENROUTER_API_KEY`)

Secrets are injected at runtime (for example via Doppler). Never commit `.env` files.

```bash
# Step 1: Generate model responses (resumable, hard budget cap enforced)
doppler run -- uv run mpb run --mode pilot --run-id pilot_v1 --confirm-spend

# Step 2: Deterministic scoring only (free)
uv run mpb score --run-id pilot_v1

# Step 3: Full blind 3-lab judge panel
doppler run -- uv run mpb score --run-id pilot_v1 --with-judges --confirm-spend

# Step 4: Blind human calibration audit (optional, recommended for publications)
uv run mpb calibrate --run-id pilot_v1 --target-total 200

# Step 5: Aggregate leaderboard, confidence intervals, PCA coords, and transcripts
uv run mpb aggregate --run-id pilot_v1 --out site/public/data/leaderboard.json
```

## 4. Verifying Published Artifacts

Every published run directory under `data/runs/<run_id>/` contains:

- `manifest.json`: exact git SHA, UTC timestamp, pinned model list, temperature, repeat count, and SHA-256 hashes of all 10 dataset JSONL files
- `responses.jsonl`: complete raw candidate transcripts, token counts, latencies, and provider model IDs
- `judgments.jsonl`: complete blind judge outputs, rationales, verbatim evidence quotes, and pair-swap flags
- `calibration_report.json`: human-vs-panel agreement metrics (Spearman rho, MAE, Cohen's kappa)
- `leaderboard.json`: final aggregated scores, 95% bootstrap CIs, PCA coordinates, and illustrative transcripts
