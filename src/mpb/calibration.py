"""Blind human calibration sampling & persistence helpers."""

from __future__ import annotations

import json
import random
from collections import defaultdict
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from pydantic import BaseModel, Field

from mpb.schemas import JudgeRecord, ResponseRecord
from mpb.stats import compute_calibration_metrics


class HumanRating(BaseModel):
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


def load_human_ratings(path: Path) -> dict[str, HumanRating]:
    out: dict[str, HumanRating] = {}
    if not path.exists():
        return out
    with path.open("r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            r = HumanRating.model_validate_json(line)
            out[r.response_key] = r
    return out


def append_human_rating(path: Path, rating: HumanRating) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as fh:
        fh.write(rating.model_dump_json() + "\n")
        fh.flush()


def evaluate_human_vs_panel(
    human_ratings: dict[str, HumanRating],
    judgments: list[JudgeRecord],
) -> dict[str, Any]:
    by_resp: dict[str, list[float]] = defaultdict(list)
    for j in judgments:
        by_resp[j.response_key].append(j.score)

    h_scores: list[float] = []
    p_scores: list[float] = []
    for key, hr in human_ratings.items():
        if key in by_resp and by_resp[key]:
            h_scores.append(hr.score)
            p_scores.append(sum(by_resp[key]) / len(by_resp[key]))

    if len(h_scores) < 2:
        return {"n": len(h_scores), "status": "insufficient_overlap"}
    return compute_calibration_metrics(h_scores, p_scores)


def write_calibration_report(path: Path, report: dict[str, Any]) -> None:
    path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
