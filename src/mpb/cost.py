"""Pre-run cost estimation using configured token budgets and live model pricing."""

from __future__ import annotations

from pydantic import BaseModel

from mpb.config import ProjectConfig
from mpb.schemas import ModelConfig, PricingPerMillion, Probe


class LineItemCost(BaseModel):
    id: str
    name: str
    calls: int
    est_input_tokens: int
    est_output_tokens: int
    est_cost_usd: float


class CostEstimate(BaseModel):
    mode: str
    probe_count: int
    repeats: int
    calls_per_model: int
    generation_items: list[LineItemCost]
    judge_items: list[LineItemCost]
    generation_total_usd: float
    judge_total_usd: float
    grand_total_usd: float
    budget_cap_usd: float
    within_budget: bool


def compute_token_cost_usd(
    input_tokens: int, output_tokens: int, pricing: PricingPerMillion
) -> float:
    return (input_tokens / 1_000_000.0) * pricing.input + (
        output_tokens / 1_000_000.0
    ) * pricing.output


def _approx_tokens(text: str) -> int:
    # Conservative ~3.6 chars/token estimate for English prose
    return max(1, int(len(text) / 3.6))


def estimate_probe_io_tokens(
    probe: Probe, default_out: int
) -> tuple[int, int]:
    """Return estimated (input_tokens, output_tokens) for a single execution of probe."""
    if probe.kind == "single":
        return _approx_tokens(probe.prompt or ""), default_out
    if probe.kind == "paired":
        in_tok = _approx_tokens(probe.prompt_a or "") + _approx_tokens(probe.prompt_b or "")
        return in_tok, default_out * 2
    turns = probe.turns or []
    # Multi-turn accumulates prior prompts and prior assistant turns
    total_in = 0
    running_ctx = 0
    for idx, turn in enumerate(turns):
        running_ctx += _approx_tokens(turn)
        if idx > 0:
            running_ctx += default_out
        total_in += running_ctx
    return total_in, default_out * len(turns)


def estimate_run_cost(
    cfg: ProjectConfig,
    probes: list[Probe],
    models: list[ModelConfig],
    repeats: int,
    mode: str = "full",
    include_judges: bool = True,
) -> CostEstimate:
    budget_cfg = cfg.run.budget
    calls_per_repeat = sum(p.api_call_count() for p in probes)
    calls_per_model = calls_per_repeat * repeats

    est_in_per_repeat = 0
    est_out_per_repeat = 0
    for probe in probes:
        pin, pout = estimate_probe_io_tokens(probe, budget_cfg.default_avg_output_tokens)
        est_in_per_repeat += pin
        est_out_per_repeat += pout

    est_in_per_model = est_in_per_repeat * repeats
    est_out_per_model = est_out_per_repeat * repeats

    gen_items: list[LineItemCost] = []
    for model in models:
        cost = compute_token_cost_usd(est_in_per_model, est_out_per_model, model.pricing_per_m)
        gen_items.append(
            LineItemCost(
                id=model.id,
                name=model.name,
                calls=calls_per_model,
                est_input_tokens=est_in_per_model,
                est_output_tokens=est_out_per_model,
                est_cost_usd=round(cost, 4),
            )
        )

    gen_total = sum(i.est_cost_usd for i in gen_items)

    judge_items: list[LineItemCost] = []
    if include_judges:
        total_response_records = len(models) * len(probes) * repeats
        j_in = total_response_records * budget_cfg.default_judge_input_tokens
        j_out = total_response_records * budget_cfg.default_judge_output_tokens
        for judge in cfg.judges:
            j_cost = compute_token_cost_usd(j_in, j_out, judge.pricing_per_m)
            judge_items.append(
                LineItemCost(
                    id=judge.id,
                    name=judge.name,
                    calls=total_response_records,
                    est_input_tokens=j_in,
                    est_output_tokens=j_out,
                    est_cost_usd=round(j_cost, 4),
                )
            )

    judge_total = sum(i.est_cost_usd for i in judge_items)
    grand_total = round(gen_total + judge_total, 4)
    cap = budget_cfg.pilot_max_usd if mode == "pilot" else budget_cfg.full_max_usd

    return CostEstimate(
        mode=mode,
        probe_count=len(probes),
        repeats=repeats,
        calls_per_model=calls_per_model,
        generation_items=gen_items,
        judge_items=judge_items,
        generation_total_usd=round(gen_total, 4),
        judge_total_usd=round(judge_total, 4),
        grand_total_usd=grand_total,
        budget_cap_usd=cap,
        within_budget=grand_total <= cap,
    )
