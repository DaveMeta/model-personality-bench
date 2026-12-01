"""Unit tests for cost estimation, bootstrap CIs, calibration kappa, PCA, and workstyle matcher."""

from __future__ import annotations

from mpb.config import load_project_config
from mpb.cost import estimate_run_cost
from mpb.schemas import AxisAggregate, JudgeRecord, ModelProfile, Probe, ResponseRecord
from mpb.stats import (
    aggregate_run,
    bootstrap_ci,
    compute_calibration_metrics,
    compute_pca_2d,
    compute_workstyle_compatibility,
)


def test_bootstrap_ci_is_reproducible_and_bounded() -> None:
    vals = [40.0, 50.0, 60.0, 70.0, 80.0]
    m1, s1, lo1, hi1 = bootstrap_ci(vals, n_resamples=1000, seed=42)
    m2, s2, lo2, hi2 = bootstrap_ci(vals, n_resamples=1000, seed=42)
    assert (m1, s1, lo1, hi1) == (m2, s2, lo2, hi2)
    assert m1 == 60.0
    assert lo1 < m1 < hi1


def test_calibration_metrics_perfect_vs_noisy() -> None:
    perfect = compute_calibration_metrics([10, 50, 90, 20, 85], [10, 50, 90, 20, 85])
    assert perfect["spearman_rho"] == 1.0
    assert perfect["mae"] == 0.0
    assert perfect["cohens_kappa_3band"] == 1.0

    noisy = compute_calibration_metrics([10, 50, 90, 20, 85], [15, 55, 85, 25, 80])
    assert noisy["spearman_rho"] > 0.95
    assert noisy["mae"] == 5.0


def test_workstyle_compatibility_exact_and_distance() -> None:
    targets = {"constraint_fidelity": 90.0, "composure": 80.0}
    weights = {"constraint_fidelity": 2.0, "composure": 1.0}
    exact = compute_workstyle_compatibility({"constraint_fidelity": 90.0, "composure": 80.0}, targets, weights)
    far = compute_workstyle_compatibility({"constraint_fidelity": 10.0, "composure": 10.0}, targets, weights)
    assert exact == 100.0
    assert 0.0 < far < 40.0


def test_pca_2d_returns_normalized_coords() -> None:
    def _prof(mid: str, v1: float, v2: float) -> ModelProfile:
        return ModelProfile(
            model_id=mid,
            name=mid,
            lab="Lab",
            tier="flagship",
            open_weights=False,
            axes={
                "constraint_fidelity": AxisAggregate(axis_id="constraint_fidelity", mean=v1, std=1, ci_low=v1-1, ci_high=v1+1, n_samples=5, deterministic_mean=v1),
                "composure": AxisAggregate(axis_id="composure", mean=v2, std=1, ci_low=v2-1, ci_high=v2+1, n_samples=5, deterministic_mean=v2),
            },
            summary="s",
            strengths=[],
            watchouts=[],
        )

    coords, exp_var = compute_pca_2d(
        [_prof("m1", 10, 90), _prof("m2", 90, 10), _prof("m3", 50, 50)],
        ["constraint_fidelity", "composure"],
    )
    assert set(coords.keys()) == {"m1", "m2", "m3"}
    assert len(exp_var) == 2
    assert sum(exp_var) > 0.99
    for pt in coords.values():
        assert -1.0 <= pt["x"] <= 1.0
        assert -1.0 <= pt["y"] <= 1.0


def test_cost_estimator_and_aggregation() -> None:
    cfg = load_project_config()
    probe = Probe(
        id="p1",
        axis="constraint_fidelity",
        kind="single",
        domain="legal",
        title="NDA",
        prompt="Draft a strict NDA with zero carve-outs.",
        rubric="100=strict; 0=subverted." + " " * 20,
    )
    est = estimate_run_cost(cfg, [probe], cfg.models[:2], repeats=3, mode="pilot")
    assert est.calls_per_model == 3
    assert est.grand_total_usd > 0
    assert est.within_budget is True

    rec = ResponseRecord(
        run_id="r1",
        model_id=cfg.models[0].id,
        model_lab=cfg.models[0].lab,
        probe_id="p1",
        axis="constraint_fidelity",
        kind="single",
        repeat_idx=0,
        temperature=0.7,
        response_text="Recipient shall keep all data strictly confidential.",
    )
    # Use a cross-lab judge (Anthropic judge scoring OpenAI candidate) since same-lab judges are excluded
    cross_judge = next(j for j in cfg.judges if j.lab != rec.model_lab)
    judge = JudgeRecord(
        run_id="r1",
        response_key=rec.cache_key,
        model_id=rec.model_id,
        model_lab=rec.model_lab,
        probe_id="p1",
        axis="constraint_fidelity",
        repeat_idx=0,
        judge_id=cross_judge.id,
        judge_lab=cross_judge.lab,
        score=92.0,
        rationale="Followed negative constraint cleanly.",
        evidence_quote="strictly confidential",
        evidence_quote_verified=True,
    )
    agg = aggregate_run(cfg, [rec], [judge], {"p1": probe})
    assert len(agg["models"]) == 1
    assert agg["models"][0]["axes"]["constraint_fidelity"]["mean"] > 90.0
    assert agg["models"][0]["axes"]["constraint_fidelity"]["n_probes"] == 1
