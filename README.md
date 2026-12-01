# Model Personality Bench (MPB)

An open, replicable, verifiable behavioral personality index for large language models.

MPB measures how major LLMs actually behave on real work across **10 behavioral axes** (7 operational alignment traits + 3 conversational temperament traits) using negative-constraint tasks, benign edge cases, opposite-narrator pairs, mirrored ideological pairs, multi-turn pushback scripts, and open-ended scenarios.

See [PLAN.md](PLAN.md) for the full project roadmap and methodology design.

## Quickstart

```bash
uv sync --extra dev
uv run mpb validate-dataset
uv run mpb estimate-cost --mode pilot
```

Secrets are injected via Doppler (never `.env`):

```bash
doppler run -- uv run mpb run --mode pilot
```
