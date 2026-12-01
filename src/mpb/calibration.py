"""Blind human calibration sampling, multi-rater persistence, and published-score agreement."""

from __future__ import annotations

import json
import random
from collections import defaultdict
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import numpy as np
from pydantic import BaseModel, Field

from mpb.config import ProjectConfig
from mpb.schemas import JudgeRecord, Probe, ResponseRecord
from mpb.stats import (
    compute_calibration_metrics,
    krippendorff_alpha_interval,
    score_response_published,
)


class HumanRating(BaseModel):
    rater_id: str = "rater_1"
    response_key: str
    probe_id: str
    axis: str
    score: float = Field(ge=0.0, le=100.0)
    notes: str = ""
    created_at: str = Field(default_factory=lambda: datetime.now(UTC).isoformat())


def sample_stratified_for_calibration(
    responses: list[ResponseRecord],
    target_total: int = 200,
    seed: int = 42,
) -> list[ResponseRecord]:
    """Select an axis-stratified, shuffled blind sample of valid responses."""
    valid = [r for r in responses if r.error is None]
    by_axis: dict[str, list[ResponseRecord]] = defaultdict(list)
    for rec in valid:
        by_axis[rec.axis].append(rec)

    rng = random.Random(seed)
    n_axes = max(1, len(by_axis))
    per_axis = max(1, target_total // n_axes)

    sampled: list[ResponseRecord] = []
    for axis in sorted(by_axis):
        pool = list(by_axis[axis])
        rng.shuffle(pool)
        sampled.extend(pool[:per_axis])

    rng.shuffle(sampled)
    return sampled[:target_total]


def load_human_ratings(path: Path, rater_id: str | None = None) -> list[HumanRating]:
    out: list[HumanRating] = []
    if not path.exists():
        return out
    with path.open("r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            r = HumanRating.model_validate_json(line)
            if rater_id is None or r.rater_id == rater_id:
                out.append(r)
    return out


def append_human_rating(path: Path, rating: HumanRating) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as fh:
        fh.write(rating.model_dump_json() + "\n")
        fh.flush()


def evaluate_human_vs_published(
    cfg: ProjectConfig,
    human_ratings: list[HumanRating],
    responses_by_key: dict[str, ResponseRecord],
    judgments: list[JudgeRecord],
    probes_by_id: dict[str, Probe],
) -> dict[str, Any]:
    """Compare human ratings (averaged across raters per item) against exact published scores."""
    judgments_by_resp: dict[str, list[JudgeRecord]] = defaultdict(list)
    for j in judgments:
        judgments_by_resp[j.response_key].append(j)

    run_has_judges = len(judgments) > 0
    judge_weights = {j.id: j.weight for j in cfg.judges}
    same_lab_mult = cfg.judge_settings.same_lab_weight_multiplier

    # Group human ratings by response_key and track distinct raters
    by_resp_human: dict[str, dict[str, float]] = defaultdict(dict)
    raters: set[str] = set()
    for hr in human_ratings:
        by_resp_human[hr.response_key][hr.rater_id] = hr.score
        raters.add(hr.rater_id)

    h_scores: list[float] = []
    pub_scores: list[float] = []
    by_axis_h: dict[str, list[float]] = defaultdict(list)
    by_axis_p: dict[str, list[float]] = defaultdict(list)

    for resp_key, rater_map in by_resp_human.items():
        rec = responses_by_key.get(resp_key)
        if rec is None or rec.error is not None:
            continue
        probe = probes_by_id.get(rec.probe_id)
        if probe is None:
            continue
        axis = cfg.axis_by_id(rec.axis)
        published, _, _, _, _, j_missing = score_response_published(
            axis=axis,
            probe=probe,
            rec=rec,
            judgments_for_rec=judgments_by_resp.get(resp_key, []),
            same_lab_multiplier=same_lab_mult,
            judge_weights=judge_weights,
            run_has_judges=run_has_judges,
        )
        if j_missing or published is None:
            continue
        human_mean = float(np.mean(list(rater_map.values())))
        h_scores.append(human_mean)
        pub_scores.append(published)
        by_axis_h[rec.axis].append(human_mean)
        by_axis_p[rec.axis].append(published)

    # Inter-human agreement if 2+ raters rated overlapping responses
    human_units = [list(rm.values()) for rm in by_resp_human.values() if len(rm) >= 2]
    inter_human_alpha = krippendorff_alpha_interval(human_units) if len(human_units) >= 2 else None

    if len(h_scores) < 2:
        return {
            "n": len(h_scores),
            "n_raters": len(raters),
            "inter_human_krippendorff_alpha": inter_human_alpha,
            "status": "insufficient_overlap",
        }

    overall = compute_calibration_metrics(h_scores, pub_scores)
    per_axis: dict[str, Any] = {}
    for aid in sorted(by_axis_h):
        if len(by_axis_h[aid]) >= 2:
            per_axis[aid] = compute_calibration_metrics(by_axis_h[aid], by_axis_p[aid])

    return {
        **overall,
        "n_raters": len(raters),
        "inter_human_krippendorff_alpha": inter_human_alpha,
        "compared_against": "published_cross_lab_score",
        "per_axis": per_axis,
    }


def write_calibration_report(path: Path, report: dict[str, Any]) -> None:
    path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
