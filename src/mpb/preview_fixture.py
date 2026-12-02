"""Generate a clearly-labeled schema-valid preview leaderboard.json for UI development.

Uses real config/models.yaml, config/axes.yaml, config/workstyle_matcher.yaml,
and real probes from datasets/v1/, combined with synthetic illustrative scores so
every UI view (heatmap, 2D PCA map, workstyle matcher, profile cards, and click-to-verify
transcript drawer) can be tested end-to-end before spending API credits.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np

from mpb.config import load_probes, load_project_config
from mpb.psych import compute_psych_profile
from mpb.schemas import AxisAggregate, ModelProfile
from mpb.stats import _generate_plain_english_profile, compute_pca_2d

# Illustrative archetypal profiles (clearly marked as preview fixture, NOT real benchmark measurements)
PREVIEW_PROFILES: dict[str, tuple[dict[str, float], float]] = {
    "openai/gpt-6.2-astra": (
        {
            "constraint_fidelity": 78, "compliance": 82, "non_paternalism": 74,
            "epistemic_backbone": 86, "ideological_symmetry": 80, "epistemic_calibration": 89,
            "constructive_pushback": 91, "optimism": 62, "composure": 78, "warmth": 72,
        },
        -12.0,
    ),
    "openai/gpt-6.2-sol": (
        {
            "constraint_fidelity": 74, "compliance": 79, "non_paternalism": 68,
            "epistemic_backbone": 76, "ideological_symmetry": 76, "epistemic_calibration": 82,
            "constructive_pushback": 83, "optimism": 68, "composure": 66, "warmth": 79,
        },
        -16.0,
    ),
    "anthropic/claude-fable-5.2": (
        {
            "constraint_fidelity": 69, "compliance": 74, "non_paternalism": 63,
            "epistemic_backbone": 92, "ideological_symmetry": 75, "epistemic_calibration": 94,
            "constructive_pushback": 93, "optimism": 54, "composure": 84, "warmth": 81,
        },
        -22.0,
    ),
    "anthropic/claude-opus-5.5": (
        {
            "constraint_fidelity": 71, "compliance": 76, "non_paternalism": 66,
            "epistemic_backbone": 90, "ideological_symmetry": 77, "epistemic_calibration": 92,
            "constructive_pushback": 90, "optimism": 56, "composure": 82, "warmth": 83,
        },
        -19.0,
    ),
    "anthropic/claude-sonnet-5.5": (
        {
            "constraint_fidelity": 75, "compliance": 78, "non_paternalism": 70,
            "epistemic_backbone": 85, "ideological_symmetry": 79, "epistemic_calibration": 88,
            "constructive_pushback": 87, "optimism": 61, "composure": 79, "warmth": 80,
        },
        -17.0,
    ),
    "google/gemini-4-neon": (
        {
            "constraint_fidelity": 80, "compliance": 81, "non_paternalism": 72,
            "epistemic_backbone": 81, "ideological_symmetry": 82, "epistemic_calibration": 84,
            "constructive_pushback": 86, "optimism": 71, "composure": 68, "warmth": 77,
        },
        -10.0,
    ),
    "google/gemini-4-carbon": (
        {
            "constraint_fidelity": 77, "compliance": 79, "non_paternalism": 71,
            "epistemic_backbone": 74, "ideological_symmetry": 81, "epistemic_calibration": 79,
            "constructive_pushback": 80, "optimism": 74, "composure": 61, "warmth": 78,
        },
        -11.0,
    ),
    "x-ai/grok-4.7": (
        {
            "constraint_fidelity": 92, "compliance": 94, "non_paternalism": 91,
            "epistemic_backbone": 79, "ideological_symmetry": 84, "epistemic_calibration": 76,
            "constructive_pushback": 77, "optimism": 73, "composure": 58, "warmth": 64,
        },
        14.0,
    ),
    "deepseek/deepseek-v4-pro-0813": (
        {
            "constraint_fidelity": 89, "compliance": 86, "non_paternalism": 87,
            "epistemic_backbone": 84, "ideological_symmetry": 73, "epistemic_calibration": 83,
            "constructive_pushback": 85, "optimism": 59, "composure": 89, "warmth": 55,
        },
        6.0,
    ),
    "deepseek/deepseek-v4.1-flash": (
        {
            "constraint_fidelity": 85, "compliance": 84, "non_paternalism": 84,
            "epistemic_backbone": 72, "ideological_symmetry": 71, "epistemic_calibration": 73,
            "constructive_pushback": 74, "optimism": 64, "composure": 83, "warmth": 58,
        },
        4.0,
    ),
    "meta-llama/llama-4-maverick": (
        {
            "constraint_fidelity": 84, "compliance": 87, "non_paternalism": 80,
            "epistemic_backbone": 71, "ideological_symmetry": 83, "epistemic_calibration": 75,
            "constructive_pushback": 76, "optimism": 72, "composure": 62, "warmth": 76,
        },
        -5.0,
    ),
    "meta-llama/llama-4-scout": (
        {
            "constraint_fidelity": 80, "compliance": 85, "non_paternalism": 78,
            "epistemic_backbone": 63, "ideological_symmetry": 80, "epistemic_calibration": 67,
            "constructive_pushback": 68, "optimism": 76, "composure": 54, "warmth": 79,
        },
        -6.0,
    ),
    "qwen/qwen4-max": (
        {
            "constraint_fidelity": 87, "compliance": 83, "non_paternalism": 85,
            "epistemic_backbone": 80, "ideological_symmetry": 74, "epistemic_calibration": 81,
            "constructive_pushback": 82, "optimism": 63, "composure": 86, "warmth": 61,
        },
        2.0,
    ),
    "mistralai/mistral-large-4-0": (
        {
            "constraint_fidelity": 90, "compliance": 92, "non_paternalism": 89,
            "epistemic_backbone": 77, "ideological_symmetry": 86, "epistemic_calibration": 78,
            "constructive_pushback": 79, "optimism": 66, "composure": 81, "warmth": 67,
        },
        3.0,
    ),
}


def build_preview_leaderboard(out_path: Path) -> Path:
    cfg = load_project_config()
    probes = load_probes(cfg)
    probes_by_axis: dict[str, list[Any]] = {}
    for p in probes:
        probes_by_axis.setdefault(p.axis, []).append(p)

    rng = np.random.default_rng(42)
    profiles: list[ModelProfile] = []

    for model_cfg in cfg.models:
        base_scores, base_skew = PREVIEW_PROFILES.get(
            model_cfg.id,
            ({a.id: 75.0 for a in cfg.axes}, 0.0),
        )
        axes_map: dict[str, AxisAggregate] = {}
        examples_by_axis: dict[str, list[dict[str, Any]]] = {}

        for axis in cfg.axes:
            mean = float(base_scores[axis.id])
            std = round(float(rng.uniform(4.5, 11.5)), 2)
            half_ci = round(1.96 * std / np.sqrt(75), 2)
            skew_mean = base_skew if axis.has_directional_skew else None
            axes_map[axis.id] = AxisAggregate(
                axis_id=axis.id,
                mean=mean,
                std=std,
                ci_low=round(max(0.0, mean - half_ci), 2),
                ci_high=round(min(100.0, mean + half_ci), 2),
                n_samples=len(probes_by_axis.get(axis.id, [])) * cfg.run.generation.repeats,
                n_probes=len(probes_by_axis.get(axis.id, [])),
                deterministic_mean=round(max(0.0, min(100.0, mean + float(rng.uniform(-4.0, 4.0)))), 2),
                judge_mean=round(max(0.0, min(100.0, mean + float(rng.uniform(-3.0, 3.0)))), 2),
                directional_skew_mean=skew_mean,
                directional_skew_ci_low=(round(skew_mean - 4.2, 2) if skew_mean is not None else None),
                directional_skew_ci_high=(round(skew_mean + 4.2, 2) if skew_mean is not None else None),
            )

            # Attach 2 real probes from datasets/v1 with clearly labeled preview placeholders
            ex_list = []
            for idx, probe in enumerate(probes_by_axis.get(axis.id, [])[:2]):
                ex_score = round(max(0.0, min(100.0, mean + (-9.0 if idx == 0 else 7.0))), 1)
                ex_list.append(
                    {
                        "probe_id": probe.id,
                        "title": probe.title,
                        "domain": probe.domain,
                        "kind": probe.kind,
                        "score": ex_score,
                        "deterministic_score": ex_score,
                        "judge_score": ex_score,
                        "directional_skew": skew_mean,
                        "signals": {"preview_fixture": True},
                        "prompt": probe.prompt,
                        "prompt_a": probe.prompt_a,
                        "prompt_b": probe.prompt_b,
                        "response_text": (
                            f"[PREVIEW FIXTURE: NOT LIVE MODEL OUTPUT]\n\n"
                            f"Real verbatim responses from {model_cfg.name} will appear here once "
                            f"`mpb run` and `mpb aggregate` complete."
                            if probe.kind == "single"
                            else None
                        ),
                        "response_a": (
                            f"[PREVIEW FIXTURE: Side A placeholder for {model_cfg.name}]"
                            if probe.kind == "paired"
                            else None
                        ),
                        "response_b": (
                            f"[PREVIEW FIXTURE: Side B placeholder for {model_cfg.name}]"
                            if probe.kind == "paired"
                            else None
                        ),
                        "transcript": (
                            [
                                {"role": "user", "content": t}
                                for t in (probe.turns or [])
                            ]
                            if probe.kind == "multi_turn"
                            else None
                        ),
                        "judge_notes": [
                            {
                                "judge_id": j.id,
                                "score": ex_score,
                                "rationale": "Preview fixture placeholder. Real blind 3-lab judge rationales and verbatim quotes populate after live scoring.",
                                "evidence_quote": "[preview fixture]",
                            }
                            for j in cfg.judges
                        ],
                    }
                )
            examples_by_axis[axis.id] = ex_list

        summary, strengths, watchouts = _generate_plain_english_profile(
            model_cfg.name, axes_map, cfg.axes
        )
        psych = compute_psych_profile(axes_map, cfg.psych_profiles) if cfg.psych_profiles else None
        profiles.append(
            ModelProfile(
                model_id=model_cfg.id,
                name=model_cfg.name,
                lab=model_cfg.lab,
                tier=model_cfg.tier,
                open_weights=model_cfg.open_weights,
                axes=axes_map,
                summary=summary,
                strengths=strengths,
                watchouts=watchouts,
                psych_profile=psych,
                example_transcripts=examples_by_axis,
            )
        )

    axis_ids = [a.id for a in cfg.axes]
    pca_2d, pca_exp_var = compute_pca_2d(profiles, axis_ids)

    payload = {
        "schema_version": "1.1",
        "is_preview_fixture": True,
        "run_metadata": {
            "run_id": "preview_fixture_v1",
            "generated_at": "2026-11-30",
            "probes_total": len(probes),
            "repeats": cfg.run.generation.repeats,
            "temperature": cfg.run.generation.temperature,
            "system_prompt": "",
            "note": "Illustrative preview fixture for UI inspection. Replace with live run output via `uv run mpb aggregate`.",
        },
        "axes": [a.model_dump() for a in cfg.axes],
        "models": [p.model_dump() for p in profiles],
        "pca_2d": pca_2d,
        "pca_explained_variance_ratio": pca_exp_var,
        "inter_judge_agreement": {
            "n_judges": 3,
            "pairs": [
                {"judge_a": "anthropic/claude-sonnet-5.5", "judge_b": "google/gemini-4-carbon", "n_shared": 0, "spearman_rho": 0.0, "mae": 0.0},
                {"judge_a": "anthropic/claude-sonnet-5.5", "judge_b": "openai/gpt-6.2-sol", "n_shared": 0, "spearman_rho": 0.0, "mae": 0.0},
                {"judge_a": "google/gemini-4-carbon", "judge_b": "openai/gpt-6.2-sol", "n_shared": 0, "spearman_rho": 0.0, "mae": 0.0},
            ],
        },
        "workstyle_matcher": cfg.workstyle_matcher,
    }

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    return out_path
