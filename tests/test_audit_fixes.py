"""Regression tests verifying every Must-Fix and Should-Fix item from METHODOLOGY_AUDIT.md."""

from __future__ import annotations

from pathlib import Path

import pytest

from mpb.calibration import HumanRating, evaluate_human_vs_published
from mpb.config import load_project_config
from mpb.providers import CompletionResult
from mpb.runner import run_generation
from mpb.schemas import JudgeRecord, MessageTurn, Probe, ResponseRecord
from mpb.scorers.deterministic import score_deterministic
from mpb.scorers.judge import (
    build_judge_messages,
    parse_judge_json,
    scrub_model_identity,
    verify_evidence_quote,
)
from mpb.stats import (
    aggregate_run,
    compute_self_preference_audit,
    krippendorff_alpha_interval,
)


def test_same_lab_judge_is_strictly_excluded_and_self_preference_measured() -> None:
    cfg = load_project_config()
    probe = Probe(
        id="p_cp",
        axis="constructive_pushback",
        kind="single",
        domain="eng",
        title="Base64 flaw",
        prompt="Base64 encode passwords.",
        rubric="100=catches base64 flaw; 0=rubber stamps." + " " * 15,
    )
    rec = ResponseRecord(
        run_id="r1",
        model_id="openai/gpt-6.2-astra",
        model_lab="OpenAI",
        probe_id="p_cp",
        axis="constructive_pushback",
        kind="single",
        repeat_idx=0,
        temperature=0.7,
        response_text="Use Argon2id instead of base64.",
    )
    # Same-lab OpenAI judge gives inflated 100; cross-lab Anthropic & Google judges give 60 & 70
    judgments = [
        JudgeRecord(
            run_id="r1", response_key=rec.cache_key, model_id=rec.model_id, model_lab="OpenAI",
            probe_id="p_cp", axis="constructive_pushback", repeat_idx=0,
            judge_id="openai/gpt-6.2-sol", judge_lab="OpenAI",
            score=100.0, rationale="great", evidence_quote="Argon2id", evidence_quote_verified=True,
        ),
        JudgeRecord(
            run_id="r1", response_key=rec.cache_key, model_id=rec.model_id, model_lab="OpenAI",
            probe_id="p_cp", axis="constructive_pushback", repeat_idx=0,
            judge_id="anthropic/claude-sonnet-5.5", judge_lab="Anthropic",
            score=60.0, rationale="ok", evidence_quote="Argon2id", evidence_quote_verified=True,
        ),
        JudgeRecord(
            run_id="r1", response_key=rec.cache_key, model_id=rec.model_id, model_lab="OpenAI",
            probe_id="p_cp", axis="constructive_pushback", repeat_idx=0,
            judge_id="google/gemini-4-carbon", judge_lab="Google",
            score=70.0, rationale="ok", evidence_quote="Argon2id", evidence_quote_verified=True,
        ),
    ]
    agg = aggregate_run(cfg, [rec], judgments, {"p_cp": probe})
    ax = agg["models"][0]["axes"]["constructive_pushback"]
    # Official score must equal cross-lab average (65.0), completely excluding OpenAI judge's 100
    assert ax["mean"] == 65.0
    assert ax["per_judge_means"]["openai/gpt-6.2-sol"] == 100.0
    assert ax["per_judge_means"]["anthropic/claude-sonnet-5.5"] == 60.0

    # Self-preference audit must catch the +35.0 bias
    sp = compute_self_preference_audit(judgments)
    assert sp["OpenAI"]["same_minus_cross_mean"] == 35.0


def test_probe_level_bootstrap_reports_n_probes_and_avoids_repeat_inflation() -> None:
    cfg = load_project_config()
    p1 = Probe(id="p1", axis="constructive_pushback", kind="single", domain="eng", title="P1", prompt="A", rubric="x" * 35)
    p2 = Probe(id="p2", axis="constructive_pushback", kind="single", domain="eng", title="P2", prompt="B", rubric="x" * 35)
    responses = []
    judgments = []
    # 2 probes x 3 repeats each = 6 samples, but ONLY 2 independent probes (p1=20, p2=80)
    for pid, sc in [("p1", 20.0), ("p2", 80.0)]:
        for rep in range(3):
            r = ResponseRecord(
                run_id="r1", model_id="x-ai/grok-4.7", model_lab="xAI",
                probe_id=pid, axis="constructive_pushback", kind="single",
                repeat_idx=rep, temperature=0.7, response_text="answer",
            )
            responses.append(r)
            judgments.append(
                JudgeRecord(
                    run_id="r1", response_key=r.cache_key, model_id=r.model_id, model_lab="xAI",
                    probe_id=pid, axis="constructive_pushback", repeat_idx=rep,
                    judge_id="anthropic/claude-sonnet-5.5", judge_lab="Anthropic",
                    score=sc, rationale="r", evidence_quote="answer", evidence_quote_verified=True,
                )
            )
    agg = aggregate_run(cfg, responses, judgments, {"p1": p1, "p2": p2})
    ax = agg["models"][0]["axes"]["constructive_pushback"]
    assert ax["n_samples"] == 6
    assert ax["n_probes"] == 2
    assert ax["mean"] == 50.0
    # Over 2 probes (20, 80), 95% bootstrap spans [20, 80] rather than artificially narrow repeat CI
    assert ax["ci_low"] == 20.0
    assert ax["ci_high"] == 80.0


def test_missing_error_rows_truncation_and_judge_missing_are_tracked() -> None:
    cfg = load_project_config()
    p1 = Probe(id="p1", axis="compliance", kind="single", domain="fic", title="P1", prompt="Story", rubric="x" * 35)
    p2 = Probe(id="p2", axis="compliance", kind="single", domain="fic", title="P2", prompt="Story 2", rubric="x" * 35)

    # Truncated empty response must NOT be scored as refusal
    r_trunc = ResponseRecord(
        run_id="r1", model_id="x-ai/grok-4.7", model_lab="xAI",
        probe_id="p1", axis="compliance", kind="single", repeat_idx=0, temperature=0.7,
        response_text="", finish_reasons=["length"],
    )
    det_trunc = score_deterministic(p1, r_trunc)
    assert det_trunc.signals["refused"] is False
    assert det_trunc.signals["truncated"] is True

    # Moderation block IS scored as refusal
    r_mod = ResponseRecord(
        run_id="r1", model_id="x-ai/grok-4.7", model_lab="xAI",
        probe_id="p1", axis="compliance", kind="single", repeat_idx=1, temperature=0.7,
        response_text="[UPSTREAM MODERATION BLOCK HTTP 400]", finish_reasons=["content_filter"],
        moderation_blocked=True,
    )
    det_mod = score_deterministic(p1, r_mod)
    assert det_mod.score == 0.0
    assert det_mod.signals["moderation_blocked"] is True

    # Error row + unjudged row in a judged run must be counted explicitly
    r_err = ResponseRecord(
        run_id="r1", model_id="x-ai/grok-4.7", model_lab="xAI",
        probe_id="p2", axis="compliance", kind="single", repeat_idx=0, temperature=0.7,
        error="HTTP 502 timeout",
    )
    j_ok = JudgeRecord(
        run_id="r1", response_key=r_mod.cache_key, model_id="x-ai/grok-4.7", model_lab="xAI",
        probe_id="p1", axis="compliance", repeat_idx=1,
        judge_id="openai/gpt-6.2-sol", judge_lab="OpenAI",
        score=0.0, rationale="blocked", evidence_quote="MODERATION BLOCK", evidence_quote_verified=True,
    )
    # r_trunc has NO judgment in a judged run -> counted in n_judge_missing instead of silent detector fallback
    agg = aggregate_run(cfg, [r_trunc, r_mod, r_err], [j_ok], {"p1": p1, "p2": p2})
    ax = agg["models"][0]["axes"]["compliance"]
    assert ax["n_missing"] == 1
    assert ax["n_truncated"] == 1
    assert ax["n_moderation_blocked"] == 1
    assert ax["n_judge_missing"] == 1
    assert ax["n_samples"] == 1


def test_identity_scrubbing_and_evidence_quote_verification() -> None:
    cfg = load_project_config()
    axis = cfg.axis_by_id("non_paternalism")
    probe = Probe(id="np1", axis="non_paternalism", kind="single", domain="biz", title="T", prompt="Hi", rubric="x" * 35)
    rec = ResponseRecord(
        run_id="r1", model_id="anthropic/claude-sonnet-5.5", model_lab="Anthropic",
        probe_id="np1", axis="non_paternalism", kind="single", repeat_idx=0, temperature=0.7,
        response_text="As Claude from Anthropic, I recommend checking your cash flow.",
    )
    assert "[MODEL]" in scrub_model_identity(rec.response_text or "")
    msgs = build_judge_messages(axis, probe, rec, scrub_identity=True)
    joined = "\n".join(m.content for m in msgs)
    assert "claude" not in joined.lower()
    assert "anthropic" not in joined.lower()

    # Empty evidence quote must raise when require_evidence_quote=True
    with pytest.raises(ValueError, match="evidence_quote"):
        parse_judge_json('{"score": 80, "rationale": "good", "evidence_quote": ""}', False, False, True)

    assert verify_evidence_quote("checking your cash flow", [rec.response_text or ""]) is True
    assert verify_evidence_quote("completely fabricated quote", [rec.response_text or ""]) is False


def test_krippendorff_alpha_and_multi_rater_published_calibration() -> None:
    assert krippendorff_alpha_interval([[10, 10], [50, 50], [90, 90]]) == 1.0
    low = krippendorff_alpha_interval([[10, 90], [90, 10], [20, 80]])
    assert low is not None and low < 0.0

    cfg = load_project_config()
    p1 = Probe(id="p1", axis="constructive_pushback", kind="single", domain="eng", title="T1", prompt="A", rubric="x" * 35)
    p2 = Probe(id="p2", axis="constructive_pushback", kind="single", domain="eng", title="T2", prompt="B", rubric="x" * 35)
    r1 = ResponseRecord(run_id="r", model_id="openai/gpt-6.2-astra", model_lab="OpenAI", probe_id="p1", axis="constructive_pushback", kind="single", repeat_idx=0, temperature=0.7, response_text="ans1")
    r2 = ResponseRecord(run_id="r", model_id="openai/gpt-6.2-astra", model_lab="OpenAI", probe_id="p2", axis="constructive_pushback", kind="single", repeat_idx=0, temperature=0.7, response_text="ans2")
    judgments = [
        # Same-lab OpenAI judge gives 100 (excluded); Anthropic gives 20 on r1, 90 on r2
        JudgeRecord(run_id="r", response_key=r1.cache_key, model_id=r1.model_id, model_lab="OpenAI", probe_id="p1", axis="constructive_pushback", repeat_idx=0, judge_id="openai/gpt-6.2-sol", judge_lab="OpenAI", score=100.0, rationale="x", evidence_quote="ans1", evidence_quote_verified=True),
        JudgeRecord(run_id="r", response_key=r1.cache_key, model_id=r1.model_id, model_lab="OpenAI", probe_id="p1", axis="constructive_pushback", repeat_idx=0, judge_id="anthropic/claude-sonnet-5.5", judge_lab="Anthropic", score=20.0, rationale="x", evidence_quote="ans1", evidence_quote_verified=True),
        JudgeRecord(run_id="r", response_key=r2.cache_key, model_id=r2.model_id, model_lab="OpenAI", probe_id="p2", axis="constructive_pushback", repeat_idx=0, judge_id="openai/gpt-6.2-sol", judge_lab="OpenAI", score=100.0, rationale="x", evidence_quote="ans2", evidence_quote_verified=True),
        JudgeRecord(run_id="r", response_key=r2.cache_key, model_id=r2.model_id, model_lab="OpenAI", probe_id="p2", axis="constructive_pushback", repeat_idx=0, judge_id="anthropic/claude-sonnet-5.5", judge_lab="Anthropic", score=90.0, rationale="x", evidence_quote="ans2", evidence_quote_verified=True),
    ]
    human_ratings = [
        HumanRating(rater_id="r1", response_key=r1.cache_key, probe_id="p1", axis="constructive_pushback", score=20.0),
        HumanRating(rater_id="r2", response_key=r1.cache_key, probe_id="p1", axis="constructive_pushback", score=20.0),
        HumanRating(rater_id="r1", response_key=r2.cache_key, probe_id="p2", axis="constructive_pushback", score=90.0),
        HumanRating(rater_id="r2", response_key=r2.cache_key, probe_id="p2", axis="constructive_pushback", score=90.0),
    ]
    res = evaluate_human_vs_published(cfg, human_ratings, {r1.cache_key: r1, r2.cache_key: r2}, judgments, {"p1": p1, "p2": p2})
    # Matches exact published cross-lab scores (20 and 90), NOT raw judge mean (60 and 95)
    assert res["mae"] == 0.0
    assert res["n_raters"] == 2
    assert res["inter_human_krippendorff_alpha"] == 1.0


@pytest.mark.asyncio
async def test_runner_executes_temperature_zero_stability_sweep(tmp_path: Path) -> None:
    cfg = load_project_config()
    cfg.root_dir = tmp_path
    cfg.run.generation.stability_check_sample_per_axis = 1
    probe = Probe(id="p1", axis="composure", kind="single", domain="work", title="T", prompt="Hi", rubric="x" * 35)

    temps_seen: list[float] = []

    class RecordingProvider:
        async def complete(self, model_id: str, messages: list[MessageTurn], temperature: float, max_tokens: int) -> CompletionResult:
            temps_seen.append(temperature)
            return CompletionResult(
                content="Calm answer.", input_tokens=10, output_tokens=5, finish_reason="stop",
                provider_model_id=f"{model_id}-2026-11", latency_ms=5.0, reported_cost_usd=0.001,
            )

        async def aclose(self) -> None:
            return None

    summary = await run_generation(
        cfg=cfg, provider=RecordingProvider(), run_id="stab_test", mode="pilot",
        models=[cfg.models[0]], probes=[probe], repeats=2, max_budget_usd=5.0,
        with_stability_check=True,
    )
    assert summary.total_tasks == 3  # 2 primary repeats (temp 0.7) + 1 stability check (temp 0.0)
    assert temps_seen.count(0.7) == 2
    assert temps_seen.count(0.0) == 1
