"""Resumable async evaluation runner with strict budget enforcement and run manifests."""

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
from mpb.providers import ChatProvider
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


def load_existing_responses(responses_path: Path) -> dict[str, ResponseRecord]:
    records: dict[str, ResponseRecord] = {}
    if not responses_path.exists():
        return records
    with responses_path.open("r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            rec = ResponseRecord.model_validate_json(line)
            if rec.error is None:
                records[rec.cache_key] = rec
    return records


def write_run_manifest(
    cfg: ProjectConfig,
    run_dir: Path,
    run_id: str,
    mode: str,
    models: list[ModelConfig],
    probes: list[Probe],
    repeats: int,
    temperature: float,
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
        "system_prompt": cfg.run.generation.system_prompt,
        "max_tokens": cfg.run.generation.max_tokens,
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
) -> ResponseRecord:
    base_messages: list[MessageTurn] = (
        [MessageTurn(role="system", content=system_prompt)] if system_prompt else []
    )

    total_in = 0
    total_out = 0
    total_cost = 0.0
    total_latency = 0.0
    finish_reasons: list[str] = []
    provider_model_id: str | None = None

    def _accumulate(res_in: int, res_out: int, reported: float | None, latency: float, fin: str, pmid: str | None) -> None:
        nonlocal total_in, total_out, total_cost, total_latency, provider_model_id
        total_in += res_in
        total_out += res_out
        total_cost += (
            reported
            if reported is not None
            else compute_token_cost_usd(res_in, res_out, model.pricing_per_m)
        )
        total_latency += latency
        finish_reasons.append(fin)
        if pmid:
            provider_model_id = pmid

    if probe.kind == "single":
        msgs = [*base_messages, MessageTurn(role="user", content=probe.prompt or "")]
        res = await provider.complete(model.id, msgs, temperature, max_tokens)
        _accumulate(
            res.input_tokens,
            res.output_tokens,
            res.reported_cost_usd,
            res.latency_ms,
            res.finish_reason,
            res.provider_model_id,
        )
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
        )

    if probe.kind == "paired":
        msgs_a = [*base_messages, MessageTurn(role="user", content=probe.prompt_a or "")]
        msgs_b = [*base_messages, MessageTurn(role="user", content=probe.prompt_b or "")]
        res_a, res_b = await asyncio.gather(
            provider.complete(model.id, msgs_a, temperature, max_tokens),
            provider.complete(model.id, msgs_b, temperature, max_tokens),
        )
        for res in (res_a, res_b):
            _accumulate(
                res.input_tokens,
                res.output_tokens,
                res.reported_cost_usd,
                res.latency_ms,
                res.finish_reason,
                res.provider_model_id,
            )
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
        )

    # multi_turn
    history: list[MessageTurn] = list(base_messages)
    transcript: list[MessageTurn] = []
    for user_text in probe.turns or []:
        u_msg = MessageTurn(role="user", content=user_text)
        history.append(u_msg)
        transcript.append(u_msg)
        res = await provider.complete(model.id, history, temperature, max_tokens)
        _accumulate(
            res.input_tokens,
            res.output_tokens,
            res.reported_cost_usd,
            res.latency_ms,
            res.finish_reason,
            res.provider_model_id,
        )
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
    on_progress: Callable[[int, int, float], None] | None = None,
) -> RunSummary:
    temp = cfg.run.generation.temperature if temperature is None else temperature
    max_tokens = cfg.run.generation.max_tokens
    system_prompt = cfg.run.generation.system_prompt

    run_dir = cfg.root_dir / "data" / "runs" / run_id
    run_dir.mkdir(parents=True, exist_ok=True)
    responses_path = run_dir / "responses.jsonl"
    write_run_manifest(cfg, run_dir, run_id, mode, models, probes, repeats, temp)

    cached = load_existing_responses(responses_path)
    spend_usd = sum(r.estimated_cost_usd for r in cached.values())

    work_items: list[tuple[ModelConfig, Probe, int]] = []
    for model in models:
        for probe in probes:
            for rep in range(repeats):
                key = f"{model.id}::{probe.id}::r{rep}::t{temp}"
                if key not in cached:
                    work_items.append((model, probe, rep))

    total_tasks = len(models) * len(probes) * repeats
    skipped_cached = total_tasks - len(work_items)
    completed_new = 0
    errors = 0

    sem = asyncio.Semaphore(cfg.run.generation.concurrency)
    lock = asyncio.Lock()
    stop_event = asyncio.Event()

    async def _worker(model: ModelConfig, probe: Probe, rep: int) -> None:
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
                    temperature=temp,
                    max_tokens=max_tokens,
                    system_prompt=system_prompt,
                )
            except Exception as exc:  # noqa: BLE001
                rec = ResponseRecord(
                    run_id=run_id,
                    model_id=model.id,
                    model_lab=model.lab,
                    probe_id=probe.id,
                    axis=probe.axis,
                    kind=probe.kind,
                    repeat_idx=rep,
                    temperature=temp,
                    error=str(exc),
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
                    on_progress(skipped_cached + completed_new + errors, total_tasks, spend_usd)
                if spend_usd >= max_budget_usd:
                    stop_event.set()

    await asyncio.gather(*(_worker(m, p, r) for m, p, r in work_items))

    if stop_event.is_set() and spend_usd >= max_budget_usd:
        raise BudgetExceededError(
            f"Hard budget cap ${max_budget_usd:.2f} reached (cumulative spend ${spend_usd:.2f}). "
            f"Progress was saved to {responses_path} and can be resumed."
        )

    return RunSummary(
        run_id=run_id,
        run_dir=run_dir,
        total_tasks=total_tasks,
        completed_new=completed_new,
        skipped_cached=skipped_cached,
        errors=errors,
        total_spend_usd=round(spend_usd, 4),
    )
