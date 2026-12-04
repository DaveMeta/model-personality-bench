"""Blind pairwise A-vs-B human calibration sampling, multi-rater persistence, and agreement metrics."""

from __future__ import annotations

import json
import random
from collections import defaultdict
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel

from mpb.config import ProjectConfig
from mpb.schemas import JudgeRecord, Probe, ResponseRecord
from mpb.stats import (
    compute_judge_leniency_offsets,
    compute_judge_leniency_offsets_by_axis,
    krippendorff_alpha_interval,
    score_response_published,
)

PairChoice = Literal["left", "right", "tie"]


class PairwiseCalibrationItem(BaseModel):
    pair_id: str
    probe_id: str
    axis: str
    left_response_key: str
    right_response_key: str
    left_published_score: float
    right_published_score: float


class PairwiseHumanJudgment(BaseModel):
    rater_id: str = "rater_1"
    pair_id: str
    probe_id: str
    axis: str
    left_response_key: str
    right_response_key: str
    choice: PairChoice
    notes: str = ""
    created_at: str = ""

    def model_post_init(self, __context: Any) -> None:
        if not self.created_at:
            self.created_at = datetime.now(UTC).isoformat()


def sample_pairwise_for_calibration(
    cfg: ProjectConfig,
    responses: list[ResponseRecord],
    judgments: list[JudgeRecord],
    probes_by_id: dict[str, Probe],
    target_pairs: int = 100,
    min_score_gap: float = 5.0,
    seed: int = 42,
) -> list[PairwiseCalibrationItem]:
    """Build a blind, axis-stratified queue of same-probe pairs from different models with randomized Left/Right order."""
    judgments_by_resp: dict[str, list[JudgeRecord]] = defaultdict(list)
    for j in judgments:
        judgments_by_resp[j.response_key].append(j)

    run_has_judges = len(judgments) > 0
    judge_weights = {j.id: j.weight for j in cfg.judges}
    same_lab_mult = cfg.judge_settings.same_lab_weight_multiplier
    judge_offsets = compute_judge_leniency_offsets(cfg, judgments)
    judge_offsets_by_axis = compute_judge_leniency_offsets_by_axis(cfg, judgments, fallback_global=judge_offsets)

    # Score every valid primary-temperature response using exact published formula
    prim_temp = cfg.run.generation.temperature
    scored_by_probe: dict[str, list[tuple[ResponseRecord, float]]] = defaultdict(list)
    for rec in responses:
        if rec.error is not None or abs(rec.temperature - prim_temp) > 1e-6:
            continue
        probe = probes_by_id.get(rec.probe_id)
        if probe is None:
            continue
        axis = cfg.axis_by_id(rec.axis)
        pub, _, _, _, _, j_miss = score_response_published(
            axis=axis,
            probe=probe,
            rec=rec,
            judgments_for_rec=judgments_by_resp.get(rec.cache_key, []),
            same_lab_multiplier=same_lab_mult,
            judge_weights=judge_weights,
            run_has_judges=run_has_judges,
            judge_offsets=judge_offsets_by_axis.get(rec.axis, judge_offsets),
        )
        if not j_miss and pub is not None:
            scored_by_probe[rec.probe_id].append((rec, pub))

    rng = random.Random(seed)
    candidates_by_axis: dict[str, list[PairwiseCalibrationItem]] = defaultdict(list)

    for probe_id, items in sorted(scored_by_probe.items()):
        probe = probes_by_id[probe_id]
        # Pick one representative repeat per model for this probe
        by_model: dict[str, tuple[ResponseRecord, float]] = {}
        for rec, sc in items:
            by_model.setdefault(rec.model_id, (rec, sc))
        model_list = list(by_model.values())
        for i in range(len(model_list)):
            for k in range(i + 1, len(model_list)):
                (r1, s1), (r2, s2) = model_list[i], model_list[k]
                if abs(s1 - s2) < min_score_gap:
                    continue
                # Randomize Left vs Right so human has zero position cue
                if rng.random() < 0.5:
                    left_r, left_s, right_r, right_s = r1, s1, r2, s2
                else:
                    left_r, left_s, right_r, right_s = r2, s2, r1, s1
                pair_id = f"{probe_id}::{left_r.cache_key}__vs__{right_r.cache_key}"
                candidates_by_axis[probe.axis].append(
                    PairwiseCalibrationItem(
                        pair_id=pair_id,
                        probe_id=probe_id,
                        axis=probe.axis,
                        left_response_key=left_r.cache_key,
                        right_response_key=right_r.cache_key,
                        left_published_score=left_s,
                        right_published_score=right_s,
                    )
                )

    # If strict min_score_gap left an axis thin, allow closer pairs as fallback
    for axis in cfg.axes:
        if candidates_by_axis.get(axis.id):
            continue
        for probe_id, items in sorted(scored_by_probe.items()):
            if probes_by_id[probe_id].axis != axis.id:
                continue
            by_model = {}
            for rec, sc in items:
                by_model.setdefault(rec.model_id, (rec, sc))
            model_list = list(by_model.values())
            if len(model_list) >= 2:
                (r1, s1), (r2, s2) = model_list[0], model_list[1]
                pair_id = f"{probe_id}::{r1.cache_key}__vs__{r2.cache_key}"
                candidates_by_axis[axis.id].append(
                    PairwiseCalibrationItem(
                        pair_id=pair_id,
                        probe_id=probe_id,
                        axis=axis.id,
                        left_response_key=r1.cache_key,
                        right_response_key=r2.cache_key,
                        left_published_score=s1,
                        right_published_score=s2,
                    )
                )

    n_axes = max(1, len(candidates_by_axis))
    per_axis = max(1, target_pairs // n_axes)
    sampled: list[PairwiseCalibrationItem] = []
    for axis_id in sorted(candidates_by_axis):
        pool = list(candidates_by_axis[axis_id])
        rng.shuffle(pool)
        sampled.extend(pool[:per_axis])
    rng.shuffle(sampled)
    return sampled[:target_pairs]


def load_pairwise_judgments(path: Path, rater_id: str | None = None) -> list[PairwiseHumanJudgment]:
    out: list[PairwiseHumanJudgment] = []
    if not path.exists():
        return out
    with path.open("r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            rec = PairwiseHumanJudgment.model_validate_json(line)
            if rater_id is None or rec.rater_id == rater_id:
                out.append(rec)
    return out


def append_pairwise_judgment(path: Path, judgment: PairwiseHumanJudgment) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as fh:
        fh.write(judgment.model_dump_json() + "\n")
        fh.flush()


def _choice_to_num(choice: PairChoice) -> float:
    if choice == "left":
        return -1.0
    if choice == "right":
        return 1.0
    return 0.0


def evaluate_pairwise_calibration(
    cfg: ProjectConfig,
    human_judgments: list[PairwiseHumanJudgment],
    responses_by_key: dict[str, ResponseRecord],
    judgments: list[JudgeRecord],
    probes_by_id: dict[str, Probe],
    tie_margin: float = 3.0,
) -> dict[str, Any]:
    """Evaluate blind pairwise human choices against exact published cross-lab score ordering."""
    judgments_by_resp: dict[str, list[JudgeRecord]] = defaultdict(list)
    for j in judgments:
        judgments_by_resp[j.response_key].append(j)

    run_has_judges = len(judgments) > 0
    judge_weights = {j.id: j.weight for j in cfg.judges}
    same_lab_mult = cfg.judge_settings.same_lab_weight_multiplier
    judge_offsets = compute_judge_leniency_offsets(cfg, judgments)
    judge_offsets_by_axis = compute_judge_leniency_offsets_by_axis(cfg, judgments, fallback_global=judge_offsets)

    by_pair_human: dict[str, dict[str, PairwiseHumanJudgment]] = defaultdict(dict)
    raters: set[str] = set()
    for hj in human_judgments:
        by_pair_human[hj.pair_id][hj.rater_id] = hj
        raters.add(hj.rater_id)

    def _published(resp_key: str) -> float | None:
        rec = responses_by_key.get(resp_key)
        if rec is None or rec.error is not None:
            return None
        probe = probes_by_id.get(rec.probe_id)
        if probe is None:
            return None
        axis = cfg.axis_by_id(rec.axis)
        pub, _, _, _, _, j_miss = score_response_published(
            axis=axis,
            probe=probe,
            rec=rec,
            judgments_for_rec=judgments_by_resp.get(resp_key, []),
            same_lab_multiplier=same_lab_mult,
            judge_weights=judge_weights,
            run_has_judges=run_has_judges,
            judge_offsets=judge_offsets_by_axis.get(rec.axis, judge_offsets),
        )
        return None if j_miss else pub

    total_pairs = 0
    exact_matches = 0
    non_tie_total = 0
    non_tie_agree = 0
    by_axis_counts: dict[str, list[int]] = defaultdict(lambda: [0, 0])  # [agree, total]
    conf = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]  # 0=left, 1=tie, 2=right
    idx_map = {"left": 0, "tie": 1, "right": 2}

    for rater_map in by_pair_human.values():
        sample_hj = next(iter(rater_map.values()))
        sl = _published(sample_hj.left_response_key)
        sr = _published(sample_hj.right_response_key)
        if sl is None or sr is None:
            continue

        # Aggregate human consensus across raters (-1=left, 0=tie, +1=right)
        mean_vote = sum(_choice_to_num(x.choice) for x in rater_map.values()) / len(rater_map)
        human_choice: PairChoice = "left" if mean_vote < -0.25 else ("right" if mean_vote > 0.25 else "tie")

        diff = sr - sl
        bench_choice: PairChoice = "tie" if abs(diff) <= tie_margin else ("right" if diff > 0 else "left")

        total_pairs += 1
        conf[idx_map[human_choice]][idx_map[bench_choice]] += 1
        if human_choice == bench_choice:
            exact_matches += 1

        if human_choice != "tie" and bench_choice != "tie":
            non_tie_total += 1
            by_axis_counts[sample_hj.axis][1] += 1
            if human_choice == bench_choice:
                non_tie_agree += 1
                by_axis_counts[sample_hj.axis][0] += 1

    # Inter-human agreement across pairs rated by 2+ humans
    human_units = [
        [_choice_to_num(x.choice) for x in rm.values()]
        for rm in by_pair_human.values()
        if len(rm) >= 2
    ]
    inter_human_alpha = krippendorff_alpha_interval(human_units) if len(human_units) >= 2 else None

    if total_pairs == 0:
        return {
            "mode": "pairwise",
            "n_pairs": 0,
            "n_raters": len(raters),
            "inter_human_krippendorff_alpha": inter_human_alpha,
            "status": "no_evaluated_pairs",
        }

    # 3-class Cohen's kappa
    po = exact_matches / total_pairs
    row_sums = [sum(r) for r in conf]
    col_sums = [sum(conf[r][c] for r in range(3)) for c in range(3)]
    pe = sum(row_sums[i] * col_sums[i] for i in range(3)) / (total_pairs * total_pairs)
    kappa = (po - pe) / (1.0 - pe) if abs(1.0 - pe) > 1e-9 else 1.0

    per_axis = {
        aid: {
            "n_non_tie": tot,
            "directional_agreement": round(ag / tot, 4) if tot > 0 else None,
        }
        for aid, (ag, tot) in sorted(by_axis_counts.items())
    }

    return {
        "mode": "pairwise",
        "n_pairs": total_pairs,
        "n_non_tie_pairs": non_tie_total,
        "n_raters": len(raters),
        "directional_agreement": round(non_tie_agree / non_tie_total, 4) if non_tie_total > 0 else None,
        "exact_3class_agreement": round(po, 4),
        "cohens_kappa_3class": round(kappa, 4),
        "inter_human_krippendorff_alpha": inter_human_alpha,
        "compared_against": "published_cross_lab_centered_score",
        "per_axis": per_axis,
    }


def write_calibration_report(path: Path, report: dict[str, Any]) -> None:
    path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
