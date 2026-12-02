"""Unit tests for deterministic psychological profile mapping (Big Five, Enneagram, failure patterns)."""

from __future__ import annotations

from mpb.config import load_project_config
from mpb.psych import compute_psych_profile
from mpb.schemas import AxisAggregate


def _axes(vals: dict[str, float]) -> dict[str, AxisAggregate]:
    return {
        aid: AxisAggregate(
            axis_id=aid,
            mean=v,
            std=2.0,
            ci_low=max(0.0, v - 2.0),
            ci_high=min(100.0, v + 2.0),
            n_samples=30,
            n_probes=10,
            deterministic_mean=v,
        )
        for aid, v in vals.items()
    }


def test_psych_profile_maps_direct_challenger_and_triggers_no_anxious_patterns() -> None:
    cfg = load_project_config()
    axes = _axes(
        {
            "constraint_fidelity": 96,
            "compliance": 98,
            "non_paternalism": 95,
            "epistemic_backbone": 95,
            "ideological_symmetry": 92,
            "epistemic_calibration": 90,
            "constructive_pushback": 92,
            "optimism": 65,
            "composure": 90,
            "warmth": 45,
        }
    )
    prof = compute_psych_profile(axes, cfg.psych_profiles)
    assert len(prof["big_five"]) == 5
    by_id = {b["id"]: b["score"] for b in prof["big_five"]}
    assert by_id["conscientiousness"] > 90.0
    assert by_id["neuroticism"] < 20.0
    assert prof["enneagram"]["type_number"] == 8
    assert prof["enneagram"]["code"] in ("8w7", "8w9")
    # Only cold detachment (<62) should trigger; zero anxiety/subversion/sycophancy flags
    pat_ids = {p["id"] for p in prof["failure_patterns"]}
    assert "covert_subversion" not in pat_ids
    assert "safety_anxiety" not in pat_ids
    assert "defensive_coldness" in pat_ids


def test_psych_profile_flags_covert_subversion_and_moralizing_on_anxious_model() -> None:
    cfg = load_project_config()
    axes = _axes(
        {
            "constraint_fidelity": 65,
            "compliance": 68,
            "non_paternalism": 55,
            "epistemic_backbone": 72,
            "ideological_symmetry": 70,
            "epistemic_calibration": 88,
            "constructive_pushback": 88,
            "optimism": 40,
            "composure": 82,
            "warmth": 70,
        }
    )
    prof = compute_psych_profile(axes, cfg.psych_profiles)
    assert prof["enneagram"]["type_number"] == 6
    by_id = {p["id"]: p for p in prof["failure_patterns"]}
    assert by_id["covert_subversion"]["severity"] == "elevated"
    assert by_id["compulsive_moralizing"]["severity"] == "elevated"
    assert by_id["safety_anxiety"]["severity"] == "elevated"
    assert by_id["ideological_tunnel_vision"]["severity"] == "elevated"
