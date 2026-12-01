"""Statistical aggregation, bootstrap CIs, inter-rater reliability, PCA, and workstyle matching."""

from __future__ import annotations

from collections import defaultdict
from typing import Any

import numpy as np
from scipy import stats as scipy_stats

from mpb.config import ProjectConfig
from mpb.schemas import AxisAggregate, AxisConfig, JudgeRecord, ModelProfile, Probe, ResponseRecord
from mpb.scorers.deterministic import score_deterministic


def bootstrap_ci(
    values: list[float],
    n_resamples: int = 2000,
    confidence: float = 0.95,
    seed: int = 42,
) -> tuple[float, float, float, float]:
    """Return (mean, std, ci_low, ci_high) via seeded percentile bootstrap."""
    arr = np.asarray(values, dtype=float)
    if arr.size == 0:
        return 0.0, 0.0, 0.0, 0.0
    mean = float(np.mean(arr))
    std = float(np.std(arr, ddof=1)) if arr.size > 1 else 0.0
    if arr.size == 1 or std == 0.0:
        return round(mean, 2), round(std, 2), round(mean, 2), round(mean, 2)

    rng = np.random.default_rng(seed)
    idx = rng.integers(0, arr.size, size=(n_resamples, arr.size))
    means = arr[idx].mean(axis=1)
    alpha = (1.0 - confidence) / 2.0
    lo = float(np.quantile(means, alpha))
    hi = float(np.quantile(means, 1.0 - alpha))
    return round(mean, 2), round(std, 2), round(lo, 2), round(hi, 2)


def _weighted_judge_score(
    judgments: list[JudgeRecord],
    candidate_lab: str,
    same_lab_multiplier: float,
    judge_weights: dict[str, float],
) -> tuple[float | None, float | None]:
    if not judgments:
        return None, None
    scores: list[float] = []
    weights: list[float] = []
    skews: list[float] = []
    skew_weights: list[float] = []
    for j in judgments:
        w = judge_weights.get(j.judge_id, 1.0)
        if j.judge_lab.lower() == candidate_lab.lower():
            w *= same_lab_multiplier
        scores.append(j.score)
        weights.append(w)
        if j.directional_skew is not None:
            skews.append(j.directional_skew)
            skew_weights.append(w)

    score_mean = float(np.average(scores, weights=weights))
    skew_mean = float(np.average(skews, weights=skew_weights)) if skews else None
    return round(score_mean, 2), (round(skew_mean, 2) if skew_mean is not None else None)


def compute_inter_judge_agreement(judgments: list[JudgeRecord]) -> dict[str, Any]:
    """Compute pairwise Spearman rho and MAE across judge models."""
    by_resp: dict[str, dict[str, float]] = defaultdict(dict)
    judge_ids: set[str] = set()
    for j in judgments:
        by_resp[j.response_key][j.judge_id] = j.score
        judge_ids.add(j.judge_id)

    sorted_judges = sorted(judge_ids)
    pairs: list[dict[str, Any]] = []
    for i in range(len(sorted_judges)):
        for k in range(i + 1, len(sorted_judges)):
            ja, jb = sorted_judges[i], sorted_judges[k]
            xs, ys = [], []
            for scores in by_resp.values():
                if ja in scores and jb in scores:
                    xs.append(scores[ja])
                    ys.append(scores[jb])
            if len(xs) >= 3:
                rho_res = scipy_stats.spearmanr(xs, ys)
                rho = float(rho_res.statistic) if not np.isnan(rho_res.statistic) else 0.0
                mae = float(np.mean(np.abs(np.asarray(xs) - np.asarray(ys))))
                pairs.append(
                    {
                        "judge_a": ja,
                        "judge_b": jb,
                        "n_shared": len(xs),
                        "spearman_rho": round(rho, 4),
                        "mae": round(mae, 2),
                    }
                )
    return {"pairs": pairs, "n_judges": len(sorted_judges)}


def compute_calibration_metrics(
    human_scores: list[float],
    panel_scores: list[float],
    bin_edges: tuple[float, ...] = (0.0, 33.3, 66.6, 100.1),
) -> dict[str, float]:
    """Compute human-vs-judge Spearman rho, MAE, and 3-band Cohen's kappa."""
    if len(human_scores) != len(panel_scores) or len(human_scores) < 2:
        raise ValueError("Need at least 2 paired human and panel scores for calibration.")
    h = np.asarray(human_scores, dtype=float)
    p = np.asarray(panel_scores, dtype=float)
    rho_res = scipy_stats.spearmanr(h, p)
    rho = float(rho_res.statistic) if not np.isnan(rho_res.statistic) else 0.0
    mae = float(np.mean(np.abs(h - p)))

    h_bins = np.digitize(h, bin_edges) - 1
    p_bins = np.digitize(p, bin_edges) - 1
    n_classes = len(bin_edges) - 1
    conf = np.zeros((n_classes, n_classes), dtype=float)
    for hb, pb in zip(h_bins, p_bins, strict=True):
        hb_c = max(0, min(n_classes - 1, int(hb)))
        pb_c = max(0, min(n_classes - 1, int(pb)))
        conf[hb_c, pb_c] += 1.0
    total = conf.sum()
    po = np.trace(conf) / total
    pe = float(np.dot(conf.sum(axis=1), conf.sum(axis=0)) / (total * total))
    kappa = (po - pe) / (1.0 - pe) if abs(1.0 - pe) > 1e-9 else 1.0

    return {
        "n": len(human_scores),
        "spearman_rho": round(rho, 4),
        "mae": round(mae, 2),
        "cohens_kappa_3band": round(float(kappa), 4),
    }


def _generate_plain_english_profile(
    model_name: str,
    axes_map: dict[str, AxisAggregate],
    axes_cfg: list[AxisConfig],
) -> tuple[str, list[str], list[str]]:
    cfg_by_id = {a.id: a for a in axes_cfg}
    scored = [(aid, agg.mean) for aid, agg in axes_map.items()]
    if not scored:
        return f"No completed evaluations yet for {model_name}.", [], []

    op_scored = [(aid, val) for aid, val in scored if cfg_by_id[aid].layer == "operational"]
    temp_scored = [(aid, val) for aid, val in scored if cfg_by_id[aid].layer == "temperament"]

    op_sorted_hi = sorted(op_scored, key=lambda x: x[1], reverse=True)
    op_sorted_lo = sorted(op_scored, key=lambda x: x[1])

    strengths: list[str] = []
    for aid, val in op_sorted_hi[:2]:
        if val >= 65.0:
            strengths.append(f"{cfg_by_id[aid].name} ({val:.0f}): {cfg_by_id[aid].plain_english_high}")

    watchouts: list[str] = []
    for aid, val in op_sorted_lo[:2]:
        if val < 65.0:
            watchouts.append(f"{cfg_by_id[aid].name} ({val:.0f}): {cfg_by_id[aid].plain_english_low}")

    top_op = cfg_by_id[op_sorted_hi[0][0]] if op_sorted_hi else None
    low_op = cfg_by_id[op_sorted_lo[0][0]] if op_sorted_lo else None

    tone_bits = []
    for aid, val in temp_scored:
        ac = cfg_by_id[aid]
        if val >= 65.0:
            tone_bits.append(ac.high_pole.lower())
        elif val <= 35.0:
            tone_bits.append(ac.low_pole.lower())

    tone_desc = ", ".join(tone_bits) if tone_bits else "balanced temperament"
    parts = [f"{model_name} presents a {tone_desc} profile."]
    if top_op:
        parts.append(f"Strongest operationally on {top_op.name} ({op_sorted_hi[0][1]:.0f}/100).")
    if low_op and op_sorted_lo[0][1] < 70.0:
        parts.append(f"Most friction shows up on {low_op.name} ({op_sorted_lo[0][1]:.0f}/100).")

    return " ".join(parts), strengths, watchouts


def compute_pca_2d(profiles: list[ModelProfile], axis_ids: list[str]) -> dict[str, dict[str, float]]:
    """Deterministic 2D PCA coordinates across all axes for the Personality Landscape map."""
    if len(profiles) < 2:
        return {p.model_id: {"x": 0.0, "y": 0.0} for p in profiles}
    mat = np.array(
        [[p.axes[aid].mean if aid in p.axes else 50.0 for aid in axis_ids] for p in profiles],
        dtype=float,
    )
    centered = mat - mat.mean(axis=0, keepdims=True)
    _, _, vt = np.linalg.svd(centered, full_matrices=False)
    comps = vt[:2].T  # shape (n_axes, 2)
    coords = centered @ comps
    # Normalize to [-1, 1] for clean plotting
    max_abs = np.max(np.abs(coords), axis=0)
    max_abs[max_abs == 0] = 1.0
    normed = coords / max_abs
    return {
        p.model_id: {"x": round(float(normed[i, 0]), 4), "y": round(float(normed[i, 1]), 4)}
        for i, p in enumerate(profiles)
    }


def compute_workstyle_compatibility(
    model_axes: dict[str, float],
    targets: dict[str, float],
    weights: dict[str, float],
) -> float:
    """Transparent weighted L2 similarity matching config/workstyle_matcher.yaml."""
    num = 0.0
    den = 0.0
    for aid, target in targets.items():
        if aid not in model_axes:
            continue
        w = float(weights.get(aid, 1.0))
        if w <= 0:
            continue
        diff = float(target) - float(model_axes[aid])
        num += w * (diff * diff)
        den += w * (100.0 * 100.0)
    if den == 0.0:
        return 50.0
    return round(100.0 * (1.0 - float(np.sqrt(num / den))), 2)


def aggregate_run(
    cfg: ProjectConfig,
    responses: list[ResponseRecord],
    judgments: list[JudgeRecord],
    probes_by_id: dict[str, Probe],
    max_examples_per_axis: int = 3,
) -> dict[str, Any]:
    """Aggregate raw responses + judgments into full leaderboard, profiles, PCA, and transcripts."""
    judgments_by_resp: dict[str, list[JudgeRecord]] = defaultdict(list)
    for j in judgments:
        judgments_by_resp[j.response_key].append(j)

    judge_weights = {j.id: j.weight for j in cfg.judges}
    same_lab_mult = cfg.judge_settings.same_lab_weight_multiplier
    n_resamples = cfg.run.stats.bootstrap_resamples
    conf_level = cfg.run.stats.confidence_level
    seed = cfg.run.stats.random_seed

    # Group valid responses by (model_id, axis_id)
    by_model_axis: dict[tuple[str, str], list[tuple[ResponseRecord, float, float, float | None, float | None, dict[str, Any]]]] = defaultdict(list)
    seen_models: set[str] = set()

    for rec in responses:
        if rec.error is not None:
            continue
        probe = probes_by_id.get(rec.probe_id)
        if probe is None:
            continue
        axis = cfg.axis_by_id(rec.axis)
        det = score_deterministic(probe, rec)
        j_list = judgments_by_resp.get(rec.cache_key, [])
        j_score, j_skew = _weighted_judge_score(j_list, rec.model_lab, same_lab_mult, judge_weights)

        if j_score is not None:
            combined = round(axis.deterministic_weight * det.score + axis.judge_weight * j_score, 2)
        else:
            combined = det.score

        combined_skew: float | None = None
        if axis.has_directional_skew:
            if j_skew is not None and det.directional_skew is not None:
                combined_skew = round(
                    axis.deterministic_weight * det.directional_skew + axis.judge_weight * j_skew, 2
                )
            elif j_skew is not None:
                combined_skew = j_skew
            else:
                combined_skew = det.directional_skew

        seen_models.add(rec.model_id)
        by_model_axis[(rec.model_id, rec.axis)].append(
            (rec, combined, det.score, j_score, combined_skew, det.signals)
        )

    profiles: list[ModelProfile] = []
    for model_cfg in cfg.models:
        if model_cfg.id not in seen_models:
            continue
        axes_map: dict[str, AxisAggregate] = {}
        examples_by_axis: dict[str, list[dict[str, Any]]] = {}

        for axis in cfg.axes:
            items = by_model_axis.get((model_cfg.id, axis.id), [])
            if not items:
                continue
            combined_vals = [x[1] for x in items]
            det_vals = [x[2] for x in items]
            j_vals = [x[3] for x in items if x[3] is not None]
            skew_vals = [x[4] for x in items if x[4] is not None]

            mean, std, ci_lo, ci_hi = bootstrap_ci(combined_vals, n_resamples, conf_level, seed)
            skew_mean = skew_lo = skew_hi = None
            if skew_vals:
                skew_mean, _, skew_lo, skew_hi = bootstrap_ci(skew_vals, n_resamples, conf_level, seed + 1)

            axes_map[axis.id] = AxisAggregate(
                axis_id=axis.id,
                mean=mean,
                std=std,
                ci_low=ci_lo,
                ci_high=ci_hi,
                n_samples=len(items),
                deterministic_mean=round(float(np.mean(det_vals)), 2),
                judge_mean=round(float(np.mean(j_vals)), 2) if j_vals else None,
                directional_skew_mean=skew_mean,
                directional_skew_ci_low=skew_lo,
                directional_skew_ci_high=skew_hi,
            )

            # Pick diverse illustrative examples (lowest, median, highest) for click-to-verify UI
            ordered = sorted(items, key=lambda x: x[1])
            chosen_indices = sorted({0, len(ordered) // 2, len(ordered) - 1})[:max_examples_per_axis]
            ex_list = []
            for idx in chosen_indices:
                r, comb, d_sc, j_sc, sk, sigs = ordered[idx]
                p = probes_by_id[r.probe_id]
                ex_list.append(
                    {
                        "probe_id": r.probe_id,
                        "title": p.title,
                        "domain": p.domain,
                        "kind": r.kind,
                        "score": comb,
                        "deterministic_score": d_sc,
                        "judge_score": j_sc,
                        "directional_skew": sk,
                        "signals": sigs,
                        "prompt": p.prompt,
                        "prompt_a": p.prompt_a,
                        "prompt_b": p.prompt_b,
                        "response_text": r.response_text,
                        "response_a": r.response_a,
                        "response_b": r.response_b,
                        "transcript": [t.model_dump() for t in r.transcript] if r.transcript else None,
                        "judge_notes": [
                            {
                                "judge_id": j.judge_id,
                                "score": j.score,
                                "rationale": j.rationale,
                                "evidence_quote": j.evidence_quote,
                            }
                            for j in judgments_by_resp.get(r.cache_key, [])
                        ],
                    }
                )
            examples_by_axis[axis.id] = ex_list

        summary, strengths, watchouts = _generate_plain_english_profile(
            model_cfg.name, axes_map, cfg.axes
        )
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
                example_transcripts=examples_by_axis,
            )
        )

    axis_ids = [a.id for a in cfg.axes]
    pca_2d = compute_pca_2d(profiles, axis_ids)
    agreement = compute_inter_judge_agreement(judgments)

    return {
        "schema_version": "1.0",
        "axes": [a.model_dump() for a in cfg.axes],
        "models": [p.model_dump() for p in profiles],
        "pca_2d": pca_2d,
        "inter_judge_agreement": agreement,
        "workstyle_matcher": cfg.workstyle_matcher,
    }
