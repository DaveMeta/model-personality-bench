"""End-to-end validation test for the full 250-probe v1 dataset and CLI safety gates."""

from __future__ import annotations

from typer.testing import CliRunner

from mpb.cli import app
from mpb.config import load_project_config
from mpb.dataset_validator import validate_dataset


def test_full_v1_dataset_passes_strict_validation() -> None:
    cfg = load_project_config()
    report = validate_dataset(cfg, min_per_axis=25)
    assert report.ok, f"Dataset errors: {report.errors}"
    assert report.total_probes == 250
    assert len(report.counts_by_axis) == 10
    assert all(count == 25 for count in report.counts_by_axis.values())


def test_cli_run_refuses_to_spend_without_confirm_flag() -> None:
    runner = CliRunner()
    res = runner.invoke(app, ["run", "--mode", "pilot"])
    assert res.exit_code == 0
    assert "Dry check only" in res.stdout
    assert "--confirm-spend" in res.stdout
