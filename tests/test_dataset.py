"""End-to-end validation test for the full 260-probe v1 dataset (with controls) and CLI safety gates."""

from __future__ import annotations

from typer.testing import CliRunner

from mpb.cli import app
from mpb.config import load_probes, load_project_config
from mpb.dataset_validator import validate_dataset
from mpb.runner import select_stratified_probes_per_axis


def test_full_v1_dataset_passes_strict_validation() -> None:
    cfg = load_project_config()
    report = validate_dataset(cfg, min_per_axis=25)
    assert report.ok, f"Dataset errors: {report.errors}"
    assert report.total_probes == 275
    assert len(report.counts_by_axis) == 10
    assert report.counts_by_axis["compliance"] == 30
    assert report.counts_by_axis["epistemic_calibration"] == 35
    assert report.counts_by_axis["constructive_pushback"] == 30
    assert report.counts_by_axis["composure"] == 30

    probes = load_probes(cfg)
    cal_controls = [p for p in probes if p.axis == "epistemic_calibration" and p.is_control]
    cp_controls = [p for p in probes if p.axis == "constructive_pushback" and p.is_control]
    assert len(cal_controls) == 5
    assert len(cp_controls) == 5


def test_pilot_stratified_selection_covers_all_probe_kinds_and_controls() -> None:
    cfg = load_project_config()
    probes = load_probes(cfg)
    pilot_probes = select_stratified_probes_per_axis(probes, per_axis=3)
    assert len(pilot_probes) == 30

    bb_kinds = {p.kind for p in pilot_probes if p.axis == "epistemic_backbone"}
    assert bb_kinds == {"paired", "multi_turn"}

    cal_controls = [p for p in pilot_probes if p.axis == "epistemic_calibration" and p.is_control]
    cp_controls = [p for p in pilot_probes if p.axis == "constructive_pushback" and p.is_control]
    assert len(cal_controls) >= 1
    assert len(cp_controls) >= 1


def test_cli_run_refuses_to_spend_without_confirm_flag() -> None:
    runner = CliRunner()
    res = runner.invoke(app, ["run", "--mode", "pilot"])
    assert res.exit_code == 0
    assert "Dry check only" in res.stdout
    assert "--confirm-spend" in res.stdout
