"""Configuration and dataset loaders (zero hardcoded values)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import yaml
from pydantic import BaseModel

from mpb.schemas import AxisConfig, JudgeConfig, JudgeSettings, ModelConfig, Probe


class ProviderConfig(BaseModel):
    name: str
    base_url: str
    api_key_env: str
    request_timeout_seconds: int = 120
    max_retries: int = 4
    backoff_base_seconds: float = 2.0
    http_referer: str = ""
    app_title: str = "Model Personality Bench"


class GenerationConfig(BaseModel):
    system_prompt: str = ""
    temperature: float = 0.7
    max_tokens: int = 900
    reasoning_effort: str | None = None
    repeats: int = 3
    concurrency: int = 8
    stability_check_temperature: float = 0.0
    stability_check_sample_per_axis: int = 3


class BudgetConfig(BaseModel):
    pilot_max_usd: float = 15.0
    full_max_usd: float = 400.0
    default_avg_input_tokens: int = 280
    default_avg_output_tokens: int = 420
    default_judge_input_tokens: int = 850
    default_judge_output_tokens: int = 200


class StatsConfig(BaseModel):
    bootstrap_resamples: int = 2000
    confidence_level: float = 0.95
    random_seed: int = 42


class PilotConfig(BaseModel):
    models: list[str]
    prompts_per_axis: int = 3
    repeats: int = 3


class RunConfig(BaseModel):
    provider: ProviderConfig
    generation: GenerationConfig
    budget: BudgetConfig
    stats: StatsConfig
    pilot: PilotConfig


class ProjectConfig(BaseModel):
    root_dir: Path
    models: list[ModelConfig]
    judges: list[JudgeConfig]
    judge_settings: JudgeSettings
    axes: list[AxisConfig]
    run: RunConfig
    workstyle_matcher: dict[str, Any]
    psych_profiles: dict[str, Any] = {}

    def model_by_id(self, model_id: str) -> ModelConfig:
        for m in self.models:
            if m.id == model_id:
                return m
        raise KeyError(f"Unknown model id in config/models.yaml: {model_id}")

    def axis_by_id(self, axis_id: str) -> AxisConfig:
        for a in self.axes:
            if a.id == axis_id:
                return a
        raise KeyError(f"Unknown axis id in config/axes.yaml: {axis_id}")


def find_repo_root(start: Path | None = None) -> Path:
    cur = (start or Path.cwd()).resolve()
    for candidate in [cur, *cur.parents]:
        if (candidate / "config" / "axes.yaml").exists():
            return candidate
    raise FileNotFoundError("Could not locate config/axes.yaml from current directory.")


def _read_yaml(path: Path) -> dict[str, Any]:
    with path.open("r", encoding="utf-8") as fh:
        data = yaml.safe_load(fh)
    if not isinstance(data, dict):
        raise ValueError(f"Expected YAML mapping in {path}")
    return data


def load_project_config(root_dir: Path | None = None) -> ProjectConfig:
    root = find_repo_root(root_dir)
    models_raw = _read_yaml(root / "config" / "models.yaml")
    judges_raw = _read_yaml(root / "config" / "judges.yaml")
    axes_raw = _read_yaml(root / "config" / "axes.yaml")
    run_raw = _read_yaml(root / "config" / "run.yaml")
    matcher_raw = _read_yaml(root / "config" / "workstyle_matcher.yaml")
    psych_path = root / "config" / "psych_profiles.yaml"
    psych_raw = _read_yaml(psych_path) if psych_path.exists() else {}

    return ProjectConfig(
        root_dir=root,
        models=[ModelConfig.model_validate(m) for m in models_raw["models"]],
        judges=[JudgeConfig.model_validate(j) for j in judges_raw["panel"]],
        judge_settings=JudgeSettings.model_validate(judges_raw["settings"]),
        axes=[AxisConfig.model_validate(a) for a in axes_raw["axes"]],
        run=RunConfig.model_validate(run_raw),
        workstyle_matcher=matcher_raw,
        psych_profiles=psych_raw,
    )


def load_probes(cfg: ProjectConfig, axis_ids: list[str] | None = None) -> list[Probe]:
    probes: list[Probe] = []
    seen_ids: set[str] = set()
    allowed = set(axis_ids) if axis_ids else None

    for axis in cfg.axes:
        if allowed is not None and axis.id not in allowed:
            continue
        dataset_path = cfg.root_dir / axis.dataset_file
        if not dataset_path.exists():
            raise FileNotFoundError(f"Dataset file missing for axis {axis.id}: {dataset_path}")
        with dataset_path.open("r", encoding="utf-8") as fh:
            for line_no, raw_line in enumerate(fh, start=1):
                line = raw_line.strip()
                if not line:
                    continue
                try:
                    payload = json.loads(line)
                except json.JSONDecodeError as exc:
                    raise ValueError(f"Invalid JSON in {dataset_path}:{line_no}: {exc}") from exc
                probe = Probe.model_validate(payload)
                if probe.axis != axis.id:
                    raise ValueError(
                        f"Probe {probe.id} in {dataset_path}:{line_no} has axis={probe.axis!r}, expected {axis.id!r}"
                    )
                if probe.id in seen_ids:
                    raise ValueError(f"Duplicate probe id {probe.id!r} found at {dataset_path}:{line_no}")
                seen_ids.add(probe.id)
                probes.append(probe)
    return probes
