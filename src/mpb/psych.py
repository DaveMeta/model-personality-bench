"""Deterministic psychological profile derivation from the 10 measured behavioral axes.

All weights, Enneagram behavioral centroids, and failure-pattern thresholds live openly in
config/psych_profiles.yaml. Outputs are transparent behavioral analogies, not clinical diagnoses.
"""

from __future__ import annotations

import math
from typing import Any

from mpb.schemas import AxisAggregate


def _eval_rule(val: float, op: str, threshold: float) -> bool:
    if op == "<":
        return val < threshold
    if op == "<=":
        return val <= threshold
    if op == ">":
        return val > threshold
    if op == ">=":
        return val >= threshold
    raise ValueError(f"Unsupported rule operator: {op!r}")


def _weighted_l2_fit(scores: dict[str, float], targets: dict[str, float]) -> float:
    num = 0.0
    den = 0.0
    for axis_id, target in targets.items():
        if axis_id not in scores:
            continue
        diff = scores[axis_id] - float(target)
        num += diff * diff
        den += 100.0 * 100.0
    if den == 0.0:
        return 50.0
    return round(100.0 * (1.0 - math.sqrt(num / den)), 1)


def compute_psych_profile(
    axes_map: dict[str, AxisAggregate],
    psych_cfg: dict[str, Any],
) -> dict[str, Any]:
    """Derive Big Five proxy, closest Enneagram archetype + wing, and triggered failure patterns."""
    scores = {aid: agg.mean for aid, agg in axes_map.items()}
    if not scores:
        return {
            "big_five": [],
            "enneagram": None,
            "failure_patterns": [],
            "disclaimer": psych_cfg.get("disclaimer", ""),
        }

    # 1. Big Five (OCEAN) behavioral proxy
    big_five_out: list[dict[str, Any]] = []
    for trait in psych_cfg.get("big_five", []):
        w_sum = 0.0
        val_sum = 0.0
        terms: list[str] = []
        for comp in trait.get("components", []):
            aid = comp["axis"]
            if aid not in scores:
                continue
            w = float(comp["weight"])
            inv = bool(comp.get("invert", False))
            raw = scores[aid]
            eff = (100.0 - raw) if inv else raw
            val_sum += w * eff
            w_sum += w
            terms.append(f"{int(round(w * 100))}% {'(100 - ' + aid + ')' if inv else aid}")
        trait_score = round(val_sum / w_sum, 1) if w_sum > 0 else 50.0
        big_five_out.append(
            {
                "id": trait["id"],
                "name": trait["name"],
                "score": trait_score,
                "low_pole": trait["low_pole"],
                "high_pole": trait["high_pole"],
                "formula": " + ".join(terms),
            }
        )

    # 2. Closest Enneagram behavioral archetype + stronger adjacent wing (circular 1..9)
    enneagram_out: dict[str, Any] | None = None
    en_types = psych_cfg.get("enneagram", {}).get("types", [])
    if en_types:
        fits: list[tuple[dict[str, Any], float]] = []
        fit_by_num: dict[int, float] = {}
        for t in en_types:
            fit = _weighted_l2_fit(scores, t.get("targets", {}))
            fits.append((t, fit))
            fit_by_num[int(t["number"])] = fit

        fits.sort(key=lambda x: (-x[1], int(x[0]["number"])))
        best_t, best_fit = fits[0]
        runner_t, runner_fit = fits[1] if len(fits) > 1 else (best_t, best_fit)
        num = int(best_t["number"])
        left_wing = 9 if num == 1 else num - 1
        right_wing = 1 if num == 9 else num + 1
        wing = left_wing if fit_by_num.get(left_wing, 0.0) >= fit_by_num.get(right_wing, 0.0) else right_wing

        enneagram_out = {
            "type_number": num,
            "wing_number": wing,
            "code": f"{num}w{wing}",
            "name": best_t["name"],
            "tagline": best_t["tagline"],
            "fit": best_fit,
            "runner_up_code": f"Type {runner_t['number']}",
            "runner_up_name": runner_t["name"],
            "runner_up_fit": runner_fit,
            "all_fits": [
                {"number": int(t["number"]), "name": t["name"], "fit": f} for t, f in fits
            ],
        }

    # 3. Threshold-triggered behavioral failure patterns
    patterns_out: list[dict[str, Any]] = []
    for pat in psych_cfg.get("failure_patterns", []):
        rules = pat.get("rules", [])
        if not rules:
            continue
        matched = True
        for rule in rules:
            aid = rule["axis"]
            if aid not in scores or not _eval_rule(scores[aid], rule["op"], float(rule["threshold"])):
                matched = False
                break
        if not matched:
            continue
        primary_axis = pat["primary_axis"]
        primary_val = scores.get(primary_axis, 50.0)
        elevated_thr = float(pat.get("elevated_threshold", 0.0))
        severity = "elevated" if primary_val < elevated_thr else "mild"
        trigger_thr = float(rules[0]["threshold"])
        patterns_out.append(
            {
                "id": pat["id"],
                "name": pat["name"],
                "severity": severity,
                "primary_axis": primary_axis,
                "trigger_score": round(primary_val, 1),
                "threshold": trigger_thr,
                "summary": pat["summary"],
            }
        )

    # Sort elevated patterns first, then lowest trigger score first
    patterns_out.sort(key=lambda p: (0 if p["severity"] == "elevated" else 1, p["trigger_score"]))

    return {
        "big_five": big_five_out,
        "enneagram": enneagram_out,
        "failure_patterns": patterns_out,
        "disclaimer": psych_cfg.get("disclaimer", ""),
    }
