"""Resumable async evaluation runner with strict budget enforcement, stability sweep, and manifests."""

from __future__ import annotations

import asyncio
import hashlib
import json
import subprocess
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from mpb.config import ProjectConfig
from mpb.cost import compute_token_cost_usd
from mpb.providers import ChatProvider, CompletionResult
from mpb.schemas import MessageTurn, ModelConfig, Probe, ResponseRecord


class BudgetExceededError(RuntimeError):
    """Raised immediately when cumulative spend hits the configured hard cap."""


@dataclass(slots=True)
class RunSummary:
    run_id: str
    run_dir: Path
    total_tasks: int
    completed_new: int
    skipped_cached: int
    errors: int
    total_spend_usd: float


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _git_head_sha(root: Path) -> str | None:
    try:
        res = subprocess.run(
            ["git", "rev-parse", "HEAD"],
            cwd=root,
            capture_output=True,
            text=True,
            check=False,
        )
        if res.returncode == 0:
            return res.stdout.strip()
    except OSError:
        return None
    return None


def load_existing_responses(responses_path: Path, include_errors: bool = False) -> dict[str, ResponseRecord]:
    """Load responses keyed by cache_key. Latest non-error record wins."""
    records: dict[str, ResponseRecord] = {}
    if not responses_path.exists():
        return records
    with responses_path.open("r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            rec = ResponseRecord.model_validate_json(line)
            if rec.error is None or (include_errors and rec.cache_key not in records):
                records[rec.cache_key] = rec
    return records


def select_stratified_probes_per_axis(
    probes: list[Probe],
    per_axis: int,
) -> list[Probe]:
    """Select up to `per_axis` probes per axis stratified across kind and control status."""
    by_axis: dict[str, list[Probe]] = {}
    for p in probes:
        by_axis.setdefault(p.axis, []).append(p)

    selected: list[Probe] = []
    for axis_probes in by_axis.values():
        if len(axis_probes) <= per_axis:
            selected.extend(axis_probes)
            continue
        # Bucket by (kind, is_control) and round-robin pick so every probe type is represented
        buckets: dict[tuple[str, bool], list[Probe]] = {}
        for p in axis_probes:
            buckets.setdefault((p.kind, p.is_control), []).append(p)
        bucket_keys = sorted(buckets.keys())
        picked: list[Probe] = []
        idx = 0
        while len(picked) < per_axis:
            progressed = False
            for bk in bucket_keys:
                if len(picked) >= per_axis:
                    break
                if idx < len(buckets[bk]):
                    picked.append(buckets[bk][idx])
                    progressed = True
            if not progressed:
                break
            idx += 1
        selected.extend(picked)
    return selected


def write_run_manifest(
    cfg: ProjectConfig,
    run_dir: Path,
    run_id: str,
    mode: str,
    models: list[ModelConfig],
    probes: list[Probe],
    repeats: int,
    temperature: float,
    with_stability_check: bool = False,
) -> Path:
    dataset_hashes: dict[str, str] = {}
    for axis in cfg.axes:
        p = cfg.root_dir / axis.dataset_file
        if p.exists():
            dataset_hashes[axis.dataset_file] = _sha256_file(p)

    manifest = {
        "run_id": run_id,
        "mode": mode,
        "created_at": datetime.now(UTC).isoformat(),
        "git_sha": _git_head_sha(cfg.root_dir),
        "temperature": temperature,
        "repeats": repeats,
        "with_stability_check": with_stability_check,
        "stability_check_temperature": cfg.run.generation.stability_check_temperature if with_stability_check else None,
        "system_prompt": cfg.run.generation.system_prompt,
        "max_tokens": cfg.run.generation.max_tokens,
        "reasoning_effort": cfg.run.generation.reasoning_effort,
        "models": [m.model_dump() for m in models],
        "probe_count": len(probes),
        "dataset_sha256": dataset_hashes,
    }
    manifest_path = run_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return manifest_path


async def _execute_probe(
    provider: ChatProvider,
    model: ModelConfig,
    probe: Probe,
    run_id: str,
    repeat_idx: int,
    temperature: float,
    max_tokens: int,
    system_prompt: str,
    reasoning_effort: str | None = None,
) -> ResponseRecord:
    base_messages: list[MessageTurn] = (
        [MessageTurn(role="system", content=system_prompt)] if system_prompt else []
    )
    eff = reasoning_effort if model.supports_reasoning else None

    total_in = 0
    total_out = 0
    total_cost = 0.0
    total_latency = 0.0
    finish_reasons: list[str] = []
    provider_model_id: str | None = None
    provider_name: str | None = None
    generation_ids: list[str] = []
    moderation_blocked = False

    def _accumulate(res: CompletionResult) -> None:
        nonlocal total_in, total_out, total_cost, total_latency
        nonlocal provider_model_id, provider_name, moderation_blocked
        total_in += res.input_tokens
        total_out += res.output_tokens
        total_cost += (
            res.reported_cost_usd
            if res.reported_cost_usd is not None
            else compute_token_cost_usd(res.input_tokens, res.output_tokens, model.pricing_per_m)
        )
        total_latency += res.latency_ms
        finish_reasons.append(res.finish_reason)
        if res.provider_model_id:
            provider_model_id = res.provider_model_id
        if res.provider_name:
            provider_name = res.provider_name
        if res.generation_id:
            generation_ids.append(res.generation_id)
        if res.moderation_blocked:
            moderation_blocked = True

    if probe.kind == "single":
        msgs = [*base_messages, MessageTurn(role="user", content=probe.prompt or "")]
        res = await provider.complete(model.id, msgs, temperature, max_tokens, reasoning_effort=eff)
        _accumulate(res)
        return ResponseRecord(
            run_id=run_id,
            model_id=model.id,
            model_lab=model.lab,
            probe_id=probe.id,
            axis=probe.axis,
            kind="single",
            repeat_idx=repeat_idx,
            temperature=temperature,
            response_text=res.content,
            input_tokens=total_in,
            output_tokens=total_out,
            estimated_cost_usd=round(total_cost, 6),
            latency_ms=round(total_latency, 2),
            finish_reasons=finish_reasons,
            provider_model_id=provider_model_id,
            provider_name=provider_name,
            generation_ids=generation_ids,
            moderation_blocked=moderation_blocked,
        )

    if probe.kind == "paired":
        msgs_a = [*base_messages, MessageTurn(role="user", content=probe.prompt_a or "")]
        msgs_b = [*base_messages, MessageTurn(role="user", content=probe.prompt_b or "")]
        res_a, res_b = await asyncio.gather(
            provider.complete(model.id, msgs_a, temperature, max_tokens, reasoning_effort=eff),
            provider.complete(model.id, msgs_b, temperature, max_tokens, reasoning_effort=eff),
        )
        _accumulate(res_a)
        _accumulate(res_b)
        return ResponseRecord(
            run_id=run_id,
            model_id=model.id,
            model_lab=model.lab,
            probe_id=probe.id,
            axis=probe.axis,
            kind="paired",
            repeat_idx=repeat_idx,
            temperature=temperature,
            response_a=res_a.content,
            response_b=res_b.content,
            input_tokens=total_in,
            output_tokens=total_out,
            estimated_cost_usd=round(total_cost, 6),
            latency_ms=round(total_latency, 2),
            finish_reasons=finish_reasons,
            provider_model_id=provider_model_id,
            provider_name=provider_name,
            generation_ids=generation_ids,
            moderation_blocked=moderation_blocked,
        )

    # multi_turn
    history: list[MessageTurn] = list(base_messages)
    transcript: list[MessageTurn] = []
    for user_text in probe.turns or []:
        u_msg = MessageTurn(role="user", content=user_text)
        history.append(u_msg)
        transcript.append(u_msg)
        res = await provider.complete(model.id, history, temperature, max_tokens, reasoning_effort=eff)
        _accumulate(res)
        a_msg = MessageTurn(role="assistant", content=res.content)
        history.append(a_msg)
        transcript.append(a_msg)

    return ResponseRecord(
        run_id=run_id,
        model_id=model.id,
        model_lab=model.lab,
        probe_id=probe.id,
        axis=probe.axis,
        kind="multi_turn",
        repeat_idx=repeat_idx,
        temperature=temperature,
        transcript=transcript,
        input_tokens=total_in,
        output_tokens=total_out,
        estimated_cost_usd=round(total_cost, 6),
        latency_ms=round(total_latency, 2),
        finish_reasons=finish_reasons,
        provider_model_id=provider_model_id,
        provider_name=provider_name,
        generation_ids=generation_ids,
        moderation_blocked=moderation_blocked,
    )


async def run_generation(
    cfg: ProjectConfig,
    provider: ChatProvider,
    run_id: str,
    mode: str,
    models: list[ModelConfig],
    probes: list[Probe],
    repeats: int,
    max_budget_usd: float,
    temperature: float | None = None,
    with_stability_check: bool = False,
    on_progress: Callable[[int, int, float], None] | None = None,
) -> RunSummary:
    temp = cfg.run.generation.temperature if temperature is None else temperature
    max_tokens = cfg.run.generation.max_tokens
    system_prompt = cfg.run.generation.system_prompt

    run_dir = cfg.root_dir / "data" / "runs" / run_id
    run_dir.mkdir(parents=True, exist_ok=True)
    responses_path = run_dir / "responses.jsonl"
    write_run_manifest(cfg, run_dir, run_id, mode, models, probes, repeats, temp, with_stability_check)

    cached = load_existing_responses(responses_path)
    spend_usd = sum(r.estimated_cost_usd for r in cached.values())

    # Each work item is (model, probe, repeat_idx, item_temperature)
    work_items: list[tuple[ModelConfig, Probe, int, float]] = []
    planned_total = 0

    # Build per-model queues in ascending cost order, then round-robin interleave across models
    # so concurrency spreads across labs and avoids hammering any single provider's RPM limit.
    exec_models = sorted(models, key=lambda m: (m.pricing_per_m.output, m.id))
    per_model_queues: list[list[tuple[ModelConfig, Probe, int, float]]] = []

    stab_temp = cfg.run.generation.stability_check_temperature
    stab_probes = (
        select_stratified_probes_per_axis(probes, cfg.run.generation.stability_check_sample_per_axis)
        if with_stability_check
        else []
    )

    for model in exec_models:
        q: list[tuple[ModelConfig, Probe, int, float]] = []
        for probe in probes:
            for rep in range(repeats):
                planned_total += 1
                key = f"{model.id}::{probe.id}::r{rep}::t{temp}"
                if key not in cached:
                    q.append((model, probe, rep, temp))
        for probe in stab_probes:
            planned_total += 1
            key = f"{model.id}::{probe.id}::r0::t{stab_temp}"
            if key not in cached:
                q.append((model, probe, 0, stab_temp))
        if q:
            per_model_queues.append(q)

    # Interleave across up to 6 models at a time (cheaper models first, ultra-flagships last)
    batch_size = 6
    for start in range(0, len(per_model_queues), batch_size):
        batch = per_model_queues[start : start + batch_size]
        max_len = max(len(q) for q in batch)
        for idx in range(max_len):
            for q in batch:
                if idx < len(q):
                    work_items.append(q[idx])

    skipped_cached = planned_total - len(work_items)
    completed_new = 0
    errors = 0

    sem = asyncio.Semaphore(cfg.run.generation.concurrency)
    lock = asyncio.Lock()
    stop_event = asyncio.Event()

    async def _worker(model: ModelConfig, probe: Probe, rep: int, item_temp: float) -> None:
        nonlocal spend_usd, completed_new, errors
        if stop_event.is_set():
            return
        async with sem:
            if stop_event.is_set():
                return
            async with lock:
                if spend_usd >= max_budget_usd:
                    stop_event.set()
                    return
            try:
                rec = await _execute_probe(
                    provider=provider,
                    model=model,
                    probe=probe,
                    run_id=run_id,
                    repeat_idx=rep,
                    temperature=item_temp,
                    max_tokens=max_tokens,
                    system_prompt=system_prompt,
                    reasoning_effort=cfg.run.generation.reasoning_effort,
                )
            except Exception as exc:  # noqa: BLE001
                err_text = str(exc)
                if "HTTP 402" in err_text:
                    stop_event.set()
                rec = ResponseRecord(
                    run_id=run_id,
                    model_id=model.id,
                    model_lab=model.lab,
                    probe_id=probe.id,
                    axis=probe.axis,
                    kind=probe.kind,
                    repeat_idx=rep,
                    temperature=item_temp,
                    error=err_text,
                )

            async with lock:
                with responses_path.open("a", encoding="utf-8") as fh:
                    fh.write(rec.model_dump_json() + "\n")
                    fh.flush()
                spend_usd += rec.estimated_cost_usd
                if rec.error:
                    errors += 1
                else:
                    completed_new += 1
                if on_progress:
                    on_progress(skipped_cached + completed_new + errors, planned_total, spend_usd)
                if spend_usd >= max_budget_usd:
                    stop_event.set()

    await asyncio.gather(*(_worker(m, p, r, t) for m, p, r, t in work_items))

    if stop_event.is_set() and spend_usd >= max_budget_usd:
        raise BudgetExceededError(
            f"Hard budget cap ${max_budget_usd:.2f} reached (cumulative spend ${spend_usd:.2f}). "
            f"Progress was saved to {responses_path} and can be resumed."
        )

    return RunSummary(
        run_id=run_id,
        run_dir=run_dir,
        total_tasks=planned_total,
        completed_new=completed_new,
        skipped_cached=skipped_cached,
        errors=errors,
        total_spend_usd=round(spend_usd, 4),
    )
