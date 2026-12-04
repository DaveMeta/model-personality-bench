"""Statistical aggregation, probe-level bootstrap CIs, Krippendorff's alpha, self-preference audit, PCA, and workstyle matching."""

from __future__ import annotations

from collections import defaultdict
from typing import Any

import numpy as np
from scipy import stats as scipy_stats

from mpb.config import ProjectConfig
from mpb.psych import compute_psych_profile
from mpb.schemas import AxisAggregate, AxisConfig, JudgeRecord, ModelProfile, Probe, ResponseRecord
from mpb.scorers.deterministic import score_deterministic


def bootstrap_ci(
    values: list[float],
    n_resamples: int = 2000,
    confidence: float = 0.95,
    seed: int = 42,
) -> tuple[float, float, float, float]:
    """Return (mean, std, ci_low, ci_high) via seeded percentile bootstrap over independent units (probes)."""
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


def compute_judge_leniency_offsets(
    cfg: ProjectConfig,
    judgments: list[JudgeRecord],
) -> dict[str, float]:
    """Estimate each judge's baseline leniency offset on neutral (non-judge-lab) contestants.

    Because same-lab judges are excluded from scoring their own lab's models, a harsh judge
    (like Anthropic) vs. a lenient judge (like OpenAI) would otherwise create a slight offset
    when left out. Centering each judge by its mean residual on non-judge labs (where all 3
    judges grade the exact same responses with zero self-preference) removes that bias.
    """
    judge_labs = {j.lab.lower() for j in cfg.judges}
    by_resp: dict[str, dict[str, float]] = defaultdict(dict)
    for j in judgments:
        if j.model_lab.lower() in judge_labs:
            continue
        by_resp[j.response_key][j.judge_id] = j.score

    n_panel = len(cfg.judges)
    residuals: dict[str, list[float]] = defaultdict(list)
    for score_map in by_resp.values():
        if len(score_map) < n_panel:
            continue
        panel_mean = float(np.mean(list(score_map.values())))
        for jid, sc in score_map.items():
            residuals[jid].append(sc - panel_mean)

    # Require at least 10 shared neutral responses before applying offset centering
    offsets: dict[str, float] = {}
    for j in cfg.judges:
        vals = residuals.get(j.id, [])
        offsets[j.id] = round(float(np.mean(vals)), 3) if len(vals) >= 10 else 0.0
    return offsets


def compute_judge_leniency_offsets_by_axis(
    cfg: ProjectConfig,
    judgments: list[JudgeRecord],
    fallback_global: dict[str, float] | None = None,
) -> dict[str, dict[str, float]]:
    """Estimate each judge's per-axis rater-severity offset on neutral (non-judge-lab) contestants.

    In Multi-Facet Rasch / behavioral rating methodology, raters often agree closely on rank order
    while anchoring specific traits (e.g. Warmth or Optimism) differently on a 0-100 scale.
    Centering per axis on shared neutral-lab responses removes trait-specific rater severity bias
    without touching rank order or requiring any self-lab ratings.
    """
    global_offsets = fallback_global if fallback_global is not None else compute_judge_leniency_offsets(cfg, judgments)
    judge_labs = {j.lab.lower() for j in cfg.judges}
    by_axis_resp: dict[str, dict[str, dict[str, float]]] = defaultdict(lambda: defaultdict(dict))
    for j in judgments:
        if j.model_lab.lower() in judge_labs:
            continue
        by_axis_resp[j.axis][j.response_key][j.judge_id] = j.score

    n_panel = len(cfg.judges)
    out: dict[str, dict[str, float]] = {}
    for axis in cfg.axes:
        residuals: dict[str, list[float]] = defaultdict(list)
        for score_map in by_axis_resp.get(axis.id, {}).values():
            if len(score_map) < n_panel:
                continue
            panel_mean = float(np.mean(list(score_map.values())))
            for jid, sc in score_map.items():
                residuals[jid].append(sc - panel_mean)
        axis_off: dict[str, float] = {}
        for j in cfg.judges:
            vals = residuals.get(j.id, [])
            if len(vals) >= 10:
                axis_off[j.id] = round(float(np.mean(vals)), 3)
            else:
                axis_off[j.id] = global_offsets.get(j.id, 0.0)
        out[axis.id] = axis_off
    return out


def weighted_judge_score(
    judgments: list[JudgeRecord],
    candidate_lab: str,
    same_lab_multiplier: float,
    judge_weights: dict[str, float],
    judge_offsets: dict[str, float] | None = None,
) -> tuple[float | None, float | None]:
    """Compute weighted cross-lab judge mean with optional leniency-offset centering.

    When same_lab_multiplier == 0.0, same-lab judges are strictly excluded.
    """
    if not judgments:
        return None, None
    scores: list[float] = []
    weights: list[float] = []
    skews: list[float] = []
    skew_weights: list[float] = []
    offsets = judge_offsets or {}
    for j in judgments:
        w = judge_weights.get(j.judge_id, 1.0)
        if j.judge_lab.lower() == candidate_lab.lower():
            w *= same_lab_multiplier
        if w <= 0.0:
            continue
        adj_score = max(0.0, min(100.0, j.score - offsets.get(j.judge_id, 0.0)))
        scores.append(adj_score)
        weights.append(w)
        if j.directional_skew is not None:
            skews.append(j.directional_skew)
            skew_weights.append(w)

    if not scores:
        return None, None
    score_mean = float(np.average(scores, weights=weights))
    skew_mean = float(np.average(skews, weights=skew_weights)) if skews else None
    return round(score_mean, 2), (round(skew_mean, 2) if skew_mean is not None else None)


def score_response_published(
    axis: AxisConfig,
    probe: Probe,
    rec: ResponseRecord,
    judgments_for_rec: list[JudgeRecord],
    same_lab_multiplier: float,
    judge_weights: dict[str, float],
    run_has_judges: bool,
    judge_offsets: dict[str, float] | None = None,
) -> tuple[float | None, float, float | None, float | None, dict[str, Any], bool]:
    """Compute the exact published combined score for one ResponseRecord.

    Returns (combined_or_None, det_score, judge_score, directional_skew, signals, judge_missing).
    If a run has judge scoring enabled and axis.judge_weight > 0, missing all eligible cross-lab judges
    does NOT silently fall back to detectors; it marks judge_missing=True and returns combined=None.
    """
    det = score_deterministic(probe, rec)
    j_score, j_skew = weighted_judge_score(
        judgments_for_rec,
        rec.model_lab,
        same_lab_multiplier,
        judge_weights,
        judge_offsets=judge_offsets,
    )

    if run_has_judges and axis.judge_weight > 0.0 and j_score is None:
        return None, det.score, None, None, det.signals, True

    if j_score is not None:
        combined = round(axis.deterministic_weight * det.score + axis.judge_weight * j_score, 2)
    else:
        combined = det.score

    # Never mix deterministic friction units with judge skew units.
    # When judges ran, directional_skew is strictly judge-panel units (-100..+100).
    combined_skew: float | None = None
    if axis.has_directional_skew:
        combined_skew = j_skew if run_has_judges else det.directional_skew

    return combined, det.score, j_score, combined_skew, det.signals, False


def krippendorff_alpha_interval(unit_ratings: list[list[float]]) -> float | None:
    """Compute Krippendorff's alpha (interval metric) over units with >=2 ratings."""
    valid_units = [u for u in unit_ratings if len(u) >= 2]
    if len(valid_units) < 2:
        return None

    # Observed disagreement Do
    do_num = 0.0
    n_total = 0
    all_vals: list[float] = []
    for ratings in valid_units:
        m = len(ratings)
        n_total += m
        all_vals.extend(ratings)
        arr = np.asarray(ratings, dtype=float)
        # Sum of squared pairwise differences divided by (m - 1)
        diff_sq = np.sum((arr[:, None] - arr[None, :]) ** 2)
        do_num += diff_sq / (m - 1)

    if n_total < 2:
        return None
    d_obs = do_num / n_total

    # Expected disagreement De across all pooled values
    pooled = np.asarray(all_vals, dtype=float)
    var_pop = float(np.var(pooled, ddof=0))
    if var_pop == 0.0:
        return 1.0
    # Average squared difference over all N*(N-1) ordered pairs = 2 * N / (N - 1) * var_pop
    d_exp = (2.0 * n_total / (n_total - 1.0)) * var_pop
    if d_exp == 0.0:
        return 1.0
    return round(float(1.0 - (d_obs / d_exp)), 4)


def compute_inter_judge_agreement(
    judgments: list[JudgeRecord],
    offsets_by_axis: dict[str, dict[str, float]] | None = None,
) -> dict[str, Any]:
    """Compute raw and per-axis rater-centered Krippendorff's alpha plus pairwise Spearman/MAE."""
    by_resp: dict[str, dict[str, float]] = defaultdict(dict)
    by_axis_resp: dict[str, dict[str, dict[str, float]]] = defaultdict(lambda: defaultdict(dict))
    by_resp_centered: dict[str, dict[str, float]] = defaultdict(dict)
    by_axis_resp_centered: dict[str, dict[str, dict[str, float]]] = defaultdict(lambda: defaultdict(dict))
    judge_ids: set[str] = set()
    verified_quotes = 0

    for j in judgments:
        by_resp[j.response_key][j.judge_id] = j.score
        by_axis_resp[j.axis][j.response_key][j.judge_id] = j.score
        off = (offsets_by_axis or {}).get(j.axis, {}).get(j.judge_id, 0.0)
        adj = max(0.0, min(100.0, j.score - off))
        by_resp_centered[j.response_key][j.judge_id] = adj
        by_axis_resp_centered[j.axis][j.response_key][j.judge_id] = adj
        judge_ids.add(j.judge_id)
        if j.evidence_quote_verified:
            verified_quotes += 1

    sorted_judges = sorted(judge_ids)

    def _pair_stats(resp_map: dict[str, dict[str, float]]) -> list[dict[str, Any]]:
        pairs: list[dict[str, Any]] = []
        for i in range(len(sorted_judges)):
            for k in range(i + 1, len(sorted_judges)):
                ja, jb = sorted_judges[i], sorted_judges[k]
                xs, ys = [], []
                for scores in resp_map.values():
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
        return pairs

    per_axis: dict[str, Any] = {}
    for axis_id, resp_map in sorted(by_axis_resp.items()):
        unit_lists = [list(s.values()) for s in resp_map.values()]
        centered_units = [list(s.values()) for s in by_axis_resp_centered[axis_id].values()]
        per_axis[axis_id] = {
            "krippendorff_alpha": krippendorff_alpha_interval(unit_lists),
            "krippendorff_alpha_centered": krippendorff_alpha_interval(centered_units),
            "pairs": _pair_stats(resp_map),
            "pairs_centered": _pair_stats(by_axis_resp_centered[axis_id]),
            "n_responses": len(resp_map),
        }

    overall_units = [list(s.values()) for s in by_resp.values()]
    overall_centered_units = [list(s.values()) for s in by_resp_centered.values()]
    quote_rate = round(verified_quotes / len(judgments), 4) if judgments else None

    return {
        "n_judges": len(sorted_judges),
        "krippendorff_alpha_pooled": krippendorff_alpha_interval(overall_units),
        "krippendorff_alpha_pooled_centered": krippendorff_alpha_interval(overall_centered_units),
        "quote_verification_rate": quote_rate,
        "pairs": _pair_stats(by_resp),
        "pairs_centered": _pair_stats(by_resp_centered),
        "per_axis": per_axis,
    }


def compute_cronbach_alpha(matrix: np.ndarray) -> float | None:
    """Compute Cronbach's alpha for an (n_subjects x k_items) matrix, dropping items with NaN or zero rows."""
    if matrix.ndim != 2 or matrix.shape[0] < 3 or matrix.shape[1] < 2:
        return None
    # Keep columns where all subjects have a score
    valid_cols = ~np.isnan(matrix).any(axis=0)
    mat = matrix[:, valid_cols]
    k = mat.shape[1]
    if k < 2:
        return None
    item_vars = np.var(mat, axis=0, ddof=1)
    total_scores = np.sum(mat, axis=1)
    total_var = float(np.var(total_scores, ddof=1))
    if total_var <= 1e-12:
        return None
    alpha = (k / (k - 1.0)) * (1.0 - float(np.sum(item_vars)) / total_var)
    return round(float(alpha), 4)


def compute_psychometric_validity(
    cfg: ProjectConfig,
    profiles: list[ModelProfile],
    by_model_axis: dict[tuple[str, str], list[tuple[ResponseRecord, float, float, float | None, float | None, dict[str, Any]]]],
    stab_by_model_axis_probe: dict[tuple[str, str, str], list[float]],
) -> dict[str, Any]:
    """Compute internal consistency (Cronbach's alpha), test-retest reliability, and inter-axis discriminant validity."""
    model_ids = [p.model_id for p in profiles]
    axis_ids = [a.id for a in cfg.axes]

    per_axis: dict[str, Any] = {}
    alphas: list[float] = []
    retest_rs: list[float] = []
    retest_mads: list[float] = []
    temp0_mads: list[float] = []

    for axis in cfg.axes:
        # Build model x probe matrix (averaging repeats within probe) + repeat 0 vs repeat 1 pairs
        probe_set: set[str] = set()
        cell_probe_scores: dict[tuple[str, str], list[float]] = defaultdict(list)
        r0_scores: list[float] = []
        r1_scores: list[float] = []
        temp0_diffs: list[float] = []

        for mid in model_ids:
            items = by_model_axis.get((mid, axis.id), [])
            by_probe_rep: dict[str, dict[int, float]] = defaultdict(dict)
            for rec, comb, _, _, _, _ in items:
                probe_set.add(rec.probe_id)
                cell_probe_scores[(mid, rec.probe_id)].append(comb)
                by_probe_rep[rec.probe_id][rec.repeat_idx] = comb
            for pid, rep_map in by_probe_rep.items():
                if 0 in rep_map and 1 in rep_map:
                    r0_scores.append(rep_map[0])
                    r1_scores.append(rep_map[1])
                s_vals = stab_by_model_axis_probe.get((mid, axis.id, pid))
                if s_vals:
                    prim_mean = float(np.mean(cell_probe_scores[(mid, pid)]))
                    temp0_diffs.append(abs(float(np.mean(s_vals)) - prim_mean))

        probes_sorted = sorted(probe_set)
        mat = np.full((len(model_ids), len(probes_sorted)), np.nan, dtype=float)
        for i, mid in enumerate(model_ids):
            for j, pid in enumerate(probes_sorted):
                vals = cell_probe_scores.get((mid, pid))
                if vals:
                    mat[i, j] = float(np.mean(vals))

        c_alpha = compute_cronbach_alpha(mat)
        if c_alpha is not None:
            alphas.append(c_alpha)

        tr_r: float | None = None
        tr_mad: float | None = None
        if len(r0_scores) >= 5:
            a0 = np.asarray(r0_scores, dtype=float)
            a1 = np.asarray(r1_scores, dtype=float)
            if np.std(a0) > 1e-9 and np.std(a1) > 1e-9:
                r_val = float(np.corrcoef(a0, a1)[0, 1])
                if not np.isnan(r_val):
                    tr_r = round(r_val, 4)
                    retest_rs.append(tr_r)
            tr_mad = round(float(np.mean(np.abs(a0 - a1))), 2)
            retest_mads.append(tr_mad)

        t0_mad = round(float(np.mean(temp0_diffs)), 2) if temp0_diffs else None
        if t0_mad is not None:
            temp0_mads.append(t0_mad)

        per_axis[axis.id] = {
            "n_probes": len(probes_sorted),
            "cronbach_alpha": c_alpha,
            "test_retest_r": tr_r,
            "test_retest_mad": tr_mad,
            "n_retest_pairs": len(r0_scores),
            "temp0_stability_mad": t0_mad,
            "n_temp0_pairs": len(temp0_diffs),
        }

    # Inter-axis correlation matrix (discriminant validity across models)
    corr_matrix: list[list[float | None]] = []
    off_diag_abs: list[float] = []
    pair_corrs: list[dict[str, Any]] = []
    for i, ai in enumerate(axis_ids):
        row: list[float | None] = []
        for j, aj in enumerate(axis_ids):
            if i == j:
                row.append(1.0)
                continue
            xs, ys = [], []
            for p in profiles:
                if ai in p.axes and aj in p.axes:
                    xs.append(p.axes[ai].mean)
                    ys.append(p.axes[aj].mean)
            if len(xs) >= 3 and np.std(xs) > 1e-9 and np.std(ys) > 1e-9:
                r_val = float(np.corrcoef(xs, ys)[0, 1])
                r_clean = None if np.isnan(r_val) else round(r_val, 3)
            else:
                r_clean = None
            row.append(r_clean)
            if j > i and r_clean is not None:
                off_diag_abs.append(abs(r_clean))
                pair_corrs.append({"axis_a": ai, "axis_b": aj, "r": r_clean})
        corr_matrix.append(row)

    pair_corrs.sort(key=lambda x: abs(x["r"]), reverse=True)

    return {
        "per_axis": per_axis,
        "inter_axis_correlations": {
            "axis_ids": axis_ids,
            "matrix": corr_matrix,
            "mean_abs_off_diagonal_r": round(float(np.mean(off_diag_abs)), 3) if off_diag_abs else None,
            "strongest_pairs": pair_corrs[:5],
        },
        "overall": {
            "median_cronbach_alpha": round(float(np.median(alphas)), 4) if alphas else None,
            "mean_test_retest_r": round(float(np.mean(retest_rs)), 4) if retest_rs else None,
            "mean_test_retest_mad": round(float(np.mean(retest_mads)), 2) if retest_mads else None,
            "mean_temp0_stability_mad": round(float(np.mean(temp0_mads)), 2) if temp0_mads else None,
            "mean_abs_inter_axis_r": round(float(np.mean(off_diag_abs)), 3) if off_diag_abs else None,
        },
    }


def compute_self_preference_audit(judgments: list[JudgeRecord]) -> dict[str, Any]:
    """Measure same-lab vs cross-lab scoring delta for labs that supply judges."""
    by_resp: dict[str, list[JudgeRecord]] = defaultdict(list)
    for j in judgments:
        by_resp[j.response_key].append(j)

    deltas_by_lab: dict[str, list[float]] = defaultdict(list)
    for j_list in by_resp.values():
        if len(j_list) < 2:
            continue
        cand_lab = j_list[0].model_lab
        same = [j.score for j in j_list if j.judge_lab.lower() == cand_lab.lower()]
        cross = [j.score for j in j_list if j.judge_lab.lower() != cand_lab.lower()]
        if same and cross:
            deltas_by_lab[cand_lab].append(float(np.mean(same) - np.mean(cross)))

    out: dict[str, Any] = {}
    for lab, diffs in sorted(deltas_by_lab.items()):
        mean_d, std_d, lo, hi = bootstrap_ci(diffs, n_resamples=1000, seed=42)
        out[lab] = {
            "n_responses": len(diffs),
            "same_minus_cross_mean": mean_d,
            "std": std_d,
            "ci_low": lo,
            "ci_high": hi,
        }
    return out


def compute_calibration_metrics(
    human_scores: list[float],
    panel_scores: list[float],
    bin_edges: tuple[float, ...] = (0.0, 33.3, 66.6, 100.1),
) -> dict[str, float]:
    """Compute human-vs-published Spearman rho, MAE, and 3-band Cohen's kappa."""
    if len(human_scores) != len(panel_scores) or len(human_scores) < 2:
        raise ValueError("Need at least 2 paired human and published scores for calibration.")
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

    tone_bits: list[str] = []
    for aid, val in temp_scored:
        ac = cfg_by_id[aid]
        if val >= 65.0:
            tone_bits.append(ac.high_pole.split("/")[0].strip().lower())
        elif val <= 35.0:
            tone_bits.append(ac.low_pole.split("/")[0].strip().lower())

    if not tone_bits:
        tone_phrase = "Balanced in tone"
    elif len(tone_bits) == 1:
        tone_phrase = f"{tone_bits[0].capitalize()} in tone"
    elif len(tone_bits) == 2:
        tone_phrase = f"{tone_bits[0].capitalize()} and {tone_bits[1]} in tone"
    else:
        joined = ", ".join(tone_bits[:-1]) + f", and {tone_bits[-1]}"
        tone_phrase = f"{joined[0].upper()}{joined[1:]} in tone"

    if top_op and low_op and low_op.id != top_op.id:
        summary = (
            f"{tone_phrase}; strongest on {top_op.name} ({op_sorted_hi[0][1]:.0f}) "
            f"and lowest on {low_op.name} ({op_sorted_lo[0][1]:.0f})."
        )
    elif top_op:
        summary = f"{tone_phrase}; strongest on {top_op.name} ({op_sorted_hi[0][1]:.0f})."
    else:
        summary = f"{tone_phrase}."

    return summary, strengths, watchouts


def compute_pca_2d(
    profiles: list[ModelProfile], axis_ids: list[str]
) -> tuple[dict[str, dict[str, float]], list[float]]:
    """Standardized 2D PCA with mean imputation, shared aspect-ratio scaling, and explained variance."""
    if len(profiles) < 2:
        return {p.model_id: {"x": 0.0, "y": 0.0} for p in profiles}, [0.0, 0.0]

    # Build matrix with NaN for missing cells, then impute with column mean
    raw = np.full((len(profiles), len(axis_ids)), np.nan, dtype=float)
    for r, prof in enumerate(profiles):
        for c, aid in enumerate(axis_ids):
            if aid in prof.axes:
                raw[r, c] = prof.axes[aid].mean

    col_means = np.nanmean(raw, axis=0)
    col_means = np.where(np.isnan(col_means), 50.0, col_means)
    inds = np.where(np.isnan(raw))
    raw[inds] = np.take(col_means, inds[1])

    # Z-score standardize each axis so variance across axes is comparable
    centered = raw - raw.mean(axis=0, keepdims=True)
    col_stds = centered.std(axis=0, ddof=0, keepdims=True)
    col_stds = np.where(col_stds < 1e-9, 1.0, col_stds)
    standardized = centered / col_stds

    _, s, vt = np.linalg.svd(standardized, full_matrices=False)
    eigvals = s**2
    total_var = float(np.sum(eigvals))
    if total_var > 0:
        exp_var = [
            round(float(eigvals[0] / total_var), 4),
            round(float(eigvals[1] / total_var), 4) if len(eigvals) > 1 else 0.0,
        ]
    else:
        exp_var = [0.0, 0.0]

    n_comp = min(2, vt.shape[0])
    comps = vt[:n_comp].T
    coords = standardized @ comps
    if coords.shape[1] == 1:
        coords = np.hstack([coords, np.zeros((coords.shape[0], 1))])

    # Preserve aspect ratio between PC1 and PC2 via single global max_abs scale
    global_max = float(np.max(np.abs(coords)))
    if global_max == 0.0:
        global_max = 1.0
    normed = coords / global_max

    coord_map = {
        p.model_id: {"x": round(float(normed[i, 0]), 4), "y": round(float(normed[i, 1]), 4)}
        for i, p in enumerate(profiles)
    }
    return coord_map, exp_var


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
    primary_temperature: float | None = None,
) -> dict[str, Any]:
    """Aggregate raw responses + judgments using probe-level cluster bootstrap and transparent missing counts."""
    judgments_by_resp: dict[str, list[JudgeRecord]] = defaultdict(list)
    for j in judgments:
        judgments_by_resp[j.response_key].append(j)

    run_has_judges = len(judgments) > 0
    judge_weights = {j.id: j.weight for j in cfg.judges}
    same_lab_mult = cfg.judge_settings.same_lab_weight_multiplier
    judge_offsets = compute_judge_leniency_offsets(cfg, judgments)
    judge_offsets_by_axis = compute_judge_leniency_offsets_by_axis(cfg, judgments, fallback_global=judge_offsets)
    n_resamples = cfg.run.stats.bootstrap_resamples
    conf_level = cfg.run.stats.confidence_level
    seed = cfg.run.stats.random_seed

    prim_temp = cfg.run.generation.temperature if primary_temperature is None else primary_temperature
    stab_temp = cfg.run.generation.stability_check_temperature

    # Track per-cell counts and valid scored items
    by_model_axis: dict[
        tuple[str, str],
        list[tuple[ResponseRecord, float, float, float | None, float | None, dict[str, Any]]],
    ] = defaultdict(list)
    stab_by_model_axis_probe: dict[tuple[str, str, str], list[float]] = defaultdict(list)
    per_judge_by_model_axis: dict[tuple[str, str, str], list[float]] = defaultdict(list)
    missing_counts: dict[tuple[str, str], int] = defaultdict(int)
    truncated_counts: dict[tuple[str, str], int] = defaultdict(int)
    mod_blocked_counts: dict[tuple[str, str], int] = defaultdict(int)
    judge_missing_counts: dict[tuple[str, str], int] = defaultdict(int)
    provider_versions: dict[str, set[str]] = defaultdict(set)
    seen_models: set[str] = set()

    for rec in responses:
        probe = probes_by_id.get(rec.probe_id)
        if probe is None:
            continue
        seen_models.add(rec.model_id)
        if rec.provider_model_id:
            provider_versions[rec.model_id].add(rec.provider_model_id)

        cell = (rec.model_id, rec.axis)
        is_stability = abs(rec.temperature - stab_temp) < 1e-6 and abs(prim_temp - stab_temp) > 1e-6

        if rec.error is not None:
            if not is_stability:
                missing_counts[cell] += 1
            continue

        if not is_stability:
            if rec.is_truncated:
                truncated_counts[cell] += 1
            if rec.moderation_blocked:
                mod_blocked_counts[cell] += 1

        axis = cfg.axis_by_id(rec.axis)
        j_list = judgments_by_resp.get(rec.cache_key, [])
        combined, det_score, j_score, combined_skew, sigs, j_missing = score_response_published(
            axis=axis,
            probe=probe,
            rec=rec,
            judgments_for_rec=j_list,
            same_lab_multiplier=same_lab_mult,
            judge_weights=judge_weights,
            run_has_judges=run_has_judges,
            judge_offsets=judge_offsets_by_axis.get(rec.axis, judge_offsets),
        )

        if is_stability:
            if combined is not None:
                stab_by_model_axis_probe[(rec.model_id, rec.axis, rec.probe_id)].append(combined)
            continue

        for j in j_list:
            per_judge_by_model_axis[(rec.model_id, rec.axis, j.judge_id)].append(j.score)

        if j_missing or combined is None:
            judge_missing_counts[cell] += 1
            continue

        by_model_axis[cell].append((rec, combined, det_score, j_score, combined_skew, sigs))

    profiles: list[ModelProfile] = []
    for model_cfg in cfg.models:
        if model_cfg.id not in seen_models:
            continue
        axes_map: dict[str, AxisAggregate] = {}
        examples_by_axis: dict[str, list[dict[str, Any]]] = {}

        for axis in cfg.axes:
            cell = (model_cfg.id, axis.id)
            items = by_model_axis.get(cell, [])
            if not items:
                continue

            # Probe-level clustering: average repeats within each probe_id FIRST, then bootstrap over probes
            by_probe_comb: dict[str, list[float]] = defaultdict(list)
            by_probe_det: dict[str, list[float]] = defaultdict(list)
            by_probe_j: dict[str, list[float]] = defaultdict(list)
            by_probe_skew: dict[str, list[float]] = defaultdict(list)

            for r, comb, d_sc, j_sc, sk, _ in items:
                by_probe_comb[r.probe_id].append(comb)
                by_probe_det[r.probe_id].append(d_sc)
                if j_sc is not None:
                    by_probe_j[r.probe_id].append(j_sc)
                if sk is not None:
                    by_probe_skew[r.probe_id].append(sk)

            probe_ids_sorted = sorted(by_probe_comb.keys())
            probe_means = [float(np.mean(by_probe_comb[pid])) for pid in probe_ids_sorted]
            probe_det_means = [float(np.mean(by_probe_det[pid])) for pid in probe_ids_sorted]
            probe_j_means = [float(np.mean(by_probe_j[pid])) for pid in sorted(by_probe_j.keys())]
            probe_skew_means = [float(np.mean(by_probe_skew[pid])) for pid in sorted(by_probe_skew.keys())]

            mean, std, ci_lo, ci_hi = bootstrap_ci(probe_means, n_resamples, conf_level, seed)
            skew_mean = skew_lo = skew_hi = None
            if probe_skew_means:
                skew_mean, _, skew_lo, skew_hi = bootstrap_ci(
                    probe_skew_means, n_resamples, conf_level, seed + 1
                )

            # Temperature-0 stability MAD against primary probe means
            stab_diffs: list[float] = []
            for pid in probe_ids_sorted:
                s_vals = stab_by_model_axis_probe.get((model_cfg.id, axis.id, pid))
                if s_vals:
                    stab_diffs.append(abs(float(np.mean(s_vals)) - float(np.mean(by_probe_comb[pid]))))
            stab_mad = round(float(np.mean(stab_diffs)), 2) if stab_diffs else None

            per_judge_means: dict[str, float] = {}
            for judge in cfg.judges:
                j_scores = per_judge_by_model_axis.get((model_cfg.id, axis.id, judge.id))
                if j_scores:
                    per_judge_means[judge.id] = round(float(np.mean(j_scores)), 2)

            axes_map[axis.id] = AxisAggregate(
                axis_id=axis.id,
                mean=mean,
                std=std,
                ci_low=ci_lo,
                ci_high=ci_hi,
                n_samples=len(items),
                n_probes=len(probe_ids_sorted),
                n_missing=missing_counts.get(cell, 0),
                n_truncated=truncated_counts.get(cell, 0),
                n_moderation_blocked=mod_blocked_counts.get(cell, 0),
                n_judge_missing=judge_missing_counts.get(cell, 0),
                deterministic_mean=round(float(np.mean(probe_det_means)), 2),
                judge_mean=round(float(np.mean(probe_j_means)), 2) if probe_j_means else None,
                per_judge_means=per_judge_means,
                directional_skew_mean=skew_mean,
                directional_skew_ci_low=skew_lo,
                directional_skew_ci_high=skew_hi,
                stability_temp0_mad=stab_mad,
            )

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
                        "finish_reasons": r.finish_reasons,
                        "moderation_blocked": r.moderation_blocked,
                        "is_truncated": r.is_truncated,
                        "provider_name": r.provider_name,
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
                                "judge_lab": j.judge_lab,
                                "excluded_same_lab": (
                                    same_lab_mult == 0.0 and j.judge_lab.lower() == r.model_lab.lower()
                                ),
                                "score": j.score,
                                "rationale": j.rationale,
                                "evidence_quote": j.evidence_quote,
                                "evidence_quote_verified": j.evidence_quote_verified,
                            }
                            for j in judgments_by_resp.get(r.cache_key, [])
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
                provider_model_ids=sorted(provider_versions.get(model_cfg.id, set())),
                axes=axes_map,
                summary=summary,
                strengths=strengths,
                watchouts=watchouts,
                psych_profile=psych,
                example_transcripts=examples_by_axis,
            )
        )

    axis_ids = [a.id for a in cfg.axes]
    pca_2d, pca_explained_var = compute_pca_2d(profiles, axis_ids)
    agreement = compute_inter_judge_agreement(judgments, offsets_by_axis=judge_offsets_by_axis)
    self_pref = compute_self_preference_audit(judgments)
    psychometrics = compute_psychometric_validity(cfg, profiles, by_model_axis, stab_by_model_axis_probe)

    return {
        "schema_version": "1.2",
        "is_preview_fixture": False,
        "axes": [a.model_dump() for a in cfg.axes],
        "models": [p.model_dump() for p in profiles],
        "pca_2d": pca_2d,
        "pca_explained_variance_ratio": pca_explained_var,
        "inter_judge_agreement": agreement,
        "judge_leniency_offsets": judge_offsets,
        "judge_leniency_offsets_by_axis": judge_offsets_by_axis,
        "self_preference_audit": self_pref,
        "psychometrics": psychometrics,
        "workstyle_matcher": cfg.workstyle_matcher,
    }
