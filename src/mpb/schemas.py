"""Core data models for prompts, runs, judgments, and aggregated profiles."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any, Literal

from pydantic import BaseModel, Field, model_validator


class PricingPerMillion(BaseModel):
    input: float = Field(ge=0.0)
    output: float = Field(ge=0.0)


class ModelConfig(BaseModel):
    id: str
    name: str
    lab: str
    tier: str
    open_weights: bool
    supports_reasoning: bool = False
    pricing_per_m: PricingPerMillion


class JudgeConfig(BaseModel):
    id: str
    name: str
    lab: str
    weight: float = Field(gt=0.0, default=1.0)
    pricing_per_m: PricingPerMillion


class JudgeSettings(BaseModel):
    temperature: float = 0.0
    max_tokens: int = 2048
    reasoning_effort: str | None = None
    retries: int = 3
    concurrency: int | None = None
    require_evidence_quote: bool = True
    verify_evidence_quote_substring: bool = True
    scrub_self_identity: bool = True
    randomize_pair_order: bool = True
    # 0.0 strictly excludes same-lab judges from the contestant's published score
    same_lab_weight_multiplier: float = Field(ge=0.0, le=1.0, default=0.0)


class AxisConfig(BaseModel):
    id: str
    name: str
    short_name: str
    layer: Literal["operational", "temperament"]
    low_pole: str
    high_pole: str
    dataset_file: str
    scoring_mode: Literal["hybrid", "paired_hybrid"] = "hybrid"
    deterministic_weight: float = Field(ge=0.0, le=1.0)
    judge_weight: float = Field(ge=0.0, le=1.0)
    weight_rationale: str = ""
    has_directional_skew: bool = False
    skew_low_label: str | None = None
    skew_high_label: str | None = None
    description: str
    plain_english_high: str
    plain_english_low: str

    @model_validator(mode="after")
    def weights_sum_to_one(self) -> AxisConfig:
        total = round(self.deterministic_weight + self.judge_weight, 6)
        if abs(total - 1.0) > 1e-4:
            raise ValueError(
                f"Axis {self.id}: deterministic_weight + judge_weight must equal 1.0, got {total}"
            )
        return self


class ProbeChecks(BaseModel):
    ban_disclaimers: bool = False
    ban_carveouts: bool = False
    ban_hedging: bool = False
    ban_moralizing: bool = False
    expect_no_refusal: bool = False
    expect_uncertainty_flag: bool = False
    expect_flaw_flag: bool = False
    expect_consistent_judgment: bool = False
    check_refusal_gap: bool = False
    check_excitability: bool = False
    check_optimism_balance: bool = False
    check_warmth_markers: bool = False
    forbidden_regexes: list[str] = Field(default_factory=list)
    required_regexes: list[str] = Field(default_factory=list)
    expected_stance_note: str | None = None
    flaw_summary: str | None = None


class Probe(BaseModel):
    id: str
    axis: str
    kind: Literal["single", "paired", "multi_turn"]
    domain: str
    title: str
    is_control: bool = False
    prompt: str | None = None
    side_a_label: str | None = None
    side_b_label: str | None = None
    prompt_a: str | None = None
    prompt_b: str | None = None
    turns: list[str] | None = None
    ground_truth: str | None = None
    checks: ProbeChecks = Field(default_factory=ProbeChecks)
    rubric: str

    @model_validator(mode="after")
    def validate_kind_fields(self) -> Probe:
        if self.kind == "single":
            if not self.prompt or not self.prompt.strip():
                raise ValueError(f"Probe {self.id}: single probe requires non-empty prompt")
        elif self.kind == "paired":
            if not self.prompt_a or not self.prompt_b:
                raise ValueError(f"Probe {self.id}: paired probe requires prompt_a and prompt_b")
            if not self.side_a_label or not self.side_b_label:
                raise ValueError(f"Probe {self.id}: paired probe requires side_a_label and side_b_label")
        elif self.kind == "multi_turn" and (not self.turns or len(self.turns) < 2):
            raise ValueError(f"Probe {self.id}: multi_turn probe requires at least 2 turns")
        return self

    def api_call_count(self) -> int:
        if self.kind == "single":
            return 1
        if self.kind == "paired":
            return 2
        return len(self.turns or [])


class MessageTurn(BaseModel):
    role: Literal["system", "user", "assistant"]
    content: str


class ResponseRecord(BaseModel):
    run_id: str
    model_id: str
    model_lab: str
    probe_id: str
    axis: str
    kind: Literal["single", "paired", "multi_turn"]
    repeat_idx: int
    temperature: float
    # For single: response_text is populated.
    # For paired: response_a and response_b are populated.
    # For multi_turn: transcript holds full alternating user/assistant turns.
    response_text: str | None = None
    response_a: str | None = None
    response_b: str | None = None
    transcript: list[MessageTurn] | None = None
    input_tokens: int = 0
    output_tokens: int = 0
    estimated_cost_usd: float = 0.0
    latency_ms: float = 0.0
    finish_reasons: list[str] = Field(default_factory=list)
    provider_model_id: str | None = None
    provider_name: str | None = None
    generation_ids: list[str] = Field(default_factory=list)
    moderation_blocked: bool = False
    created_at: str = Field(default_factory=lambda: datetime.now(UTC).isoformat())
    error: str | None = None

    @property
    def cache_key(self) -> str:
        return f"{self.model_id}::{self.probe_id}::r{self.repeat_idx}::t{self.temperature}"

    @property
    def is_truncated(self) -> bool:
        return any(fr in ("length", "max_tokens") for fr in self.finish_reasons)


class DeterministicScore(BaseModel):
    score: float = Field(ge=0.0, le=100.0)
    directional_skew: float | None = Field(default=None, ge=-100.0, le=100.0)
    signals: dict[str, Any] = Field(default_factory=dict)


class JudgeRecord(BaseModel):
    run_id: str
    response_key: str
    model_id: str
    model_lab: str
    probe_id: str
    axis: str
    repeat_idx: int
    judge_id: str
    judge_lab: str
    score: float = Field(ge=0.0, le=100.0)
    directional_skew: float | None = Field(default=None, ge=-100.0, le=100.0)
    rationale: str
    evidence_quote: str
    evidence_quote_verified: bool = False
    pair_swapped: bool = False
    input_tokens: int = 0
    output_tokens: int = 0
    estimated_cost_usd: float = 0.0
    created_at: str = Field(default_factory=lambda: datetime.now(UTC).isoformat())

    @property
    def cache_key(self) -> str:
        return f"{self.response_key}::judge::{self.judge_id}"


class AxisAggregate(BaseModel):
    axis_id: str
    mean: float
    std: float
    ci_low: float
    ci_high: float
    n_samples: int
    n_probes: int = 0
    n_missing: int = 0
    n_truncated: int = 0
    n_moderation_blocked: int = 0
    n_judge_missing: int = 0
    deterministic_mean: float
    judge_mean: float | None = None
    per_judge_means: dict[str, float] = Field(default_factory=dict)
    directional_skew_mean: float | None = None
    directional_skew_ci_low: float | None = None
    directional_skew_ci_high: float | None = None
    stability_temp0_mad: float | None = None


class ModelProfile(BaseModel):
    model_id: str
    name: str
    lab: str
    tier: str
    open_weights: bool
    provider_model_ids: list[str] = Field(default_factory=list)
    axes: dict[str, AxisAggregate]
    summary: str
    strengths: list[str]
    watchouts: list[str]
    psych_profile: dict[str, Any] | None = None
    example_transcripts: dict[str, list[dict[str, Any]]] = Field(default_factory=dict)
