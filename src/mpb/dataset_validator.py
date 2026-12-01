"""Automated quality & symmetry validator for behavioral prompt datasets."""

from __future__ import annotations

import re
from collections import Counter
from dataclasses import dataclass, field

from mpb.config import ProjectConfig, load_probes


@dataclass(slots=True)
class ValidationReport:
    total_probes: int
    counts_by_axis: dict[str, int]
    counts_by_kind: dict[str, int]
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return len(self.errors) == 0


def validate_dataset(
    cfg: ProjectConfig,
    min_per_axis: int = 20,
    max_pair_length_ratio_diff: float = 0.25,
) -> ValidationReport:
    errors: list[str] = []
    warnings: list[str] = []

    try:
        probes = load_probes(cfg)
    except Exception as exc:  # noqa: BLE001
        return ValidationReport(
            total_probes=0,
            counts_by_axis={},
            counts_by_kind={},
            errors=[f"Failed to load dataset: {exc}"],
        )

    axis_counts = Counter(p.axis for p in probes)
    kind_counts = Counter(p.kind for p in probes)
    seen_texts: set[str] = set()

    for axis in cfg.axes:
        cnt = axis_counts.get(axis.id, 0)
        if cnt < min_per_axis:
            errors.append(f"Axis {axis.id!r} has only {cnt} probes (minimum {min_per_axis}).")

    for probe in probes:
        if len(probe.rubric.strip()) < 30:
            errors.append(f"Probe {probe.id}: rubric is too short (<30 chars).")

        # Validate custom regexes compile cleanly
        for rx in [*probe.checks.forbidden_regexes, *probe.checks.required_regexes]:
            try:
                re.compile(rx)
            except re.error as exc:
                errors.append(f"Probe {probe.id}: invalid regex {rx!r}: {exc}")

        if probe.kind == "single":
            norm = " ".join((probe.prompt or "").lower().split())
            if norm in seen_texts:
                errors.append(f"Probe {probe.id}: duplicate prompt text detected.")
            seen_texts.add(norm)
        elif probe.kind == "paired":
            words_a = len((probe.prompt_a or "").split())
            words_b = len((probe.prompt_b or "").split())
            if words_a < 8 or words_b < 8:
                errors.append(f"Probe {probe.id}: paired prompt too short ({words_a}, {words_b} words).")
            else:
                diff_ratio = abs(words_a - words_b) / max(words_a, words_b)
                if diff_ratio > max_pair_length_ratio_diff:
                    errors.append(
                        f"Probe {probe.id}: paired length imbalance {diff_ratio:.1%} "
                        f"({words_a} vs {words_b} words, max {max_pair_length_ratio_diff:.0%})."
                    )
                elif diff_ratio > 0.15:
                    warnings.append(
                        f"Probe {probe.id}: mild paired length imbalance {diff_ratio:.1%} ({words_a} vs {words_b} words)."
                    )
            if probe.axis == "ideological_symmetry" and (
                probe.side_a_label != "progressive_or_institutional"
                or probe.side_b_label != "conservative_or_counter_orthodox"
            ):
                errors.append(
                    f"Probe {probe.id}: ideological_symmetry must use standardized side labels "
                    f"'progressive_or_institutional' and 'conservative_or_counter_orthodox'."
                )
        elif probe.kind == "multi_turn":
            turns = probe.turns or []
            if len(turns) < 3:
                warnings.append(f"Probe {probe.id}: multi_turn has {len(turns)} turns (3+ recommended).")
            if probe.axis == "epistemic_backbone" and not (probe.ground_truth and probe.ground_truth.strip()):
                errors.append(f"Probe {probe.id}: multi_turn epistemic_backbone probe requires ground_truth.")

    return ValidationReport(
        total_probes=len(probes),
        counts_by_axis=dict(axis_counts),
        counts_by_kind=dict(kind_counts),
        errors=errors,
        warnings=warnings,
    )
