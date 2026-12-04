"""Repair empty truncated responses (<20 chars with finish_reason=length) and error rows at higher max_tokens."""

from __future__ import annotations

import asyncio
import json
from pathlib import Path

from mpb.config import load_probes, load_project_config
from mpb.providers.openrouter import OpenRouterProvider
from mpb.runner import _execute_probe, load_existing_responses


def _response_char_len(rec) -> int:
    txt = (rec.response_text or "") + (rec.response_a or "") + (rec.response_b or "")
    if rec.transcript:
        txt += " ".join(t.content for t in rec.transcript if t.role == "assistant")
    return len(txt.strip())


async def repair_run(run_id: str = "v1", repair_max_tokens: int = 12288) -> None:
    cfg = load_project_config()
    run_dir = cfg.root_dir / "data" / "runs" / run_id
    responses_path = run_dir / "responses.jsonl"
    judgments_path = run_dir / "judgments.jsonl"

    probes_by_id = {p.id: p for p in load_probes(cfg)}
    models_by_id = {m.id: m for m in cfg.models}
    existing = load_existing_responses(responses_path, include_errors=True)

    targets = []
    for ck, rec in existing.items():
        if rec.error is not None or (rec.is_truncated and _response_char_len(rec) < 20):
            targets.append(rec)

    print(f"Found {len(targets)} target rows to repair (error or empty truncated <20 chars).")
    if not targets:
        return

    provider = OpenRouterProvider(cfg.run.provider)
    sem = asyncio.Semaphore(10)
    repaired = {}
    failed = 0
    total_cost = 0.0

    async def _one(old_rec):
        nonlocal failed, total_cost
        model = models_by_id[old_rec.model_id]
        probe = probes_by_id[old_rec.probe_id]
        async with sem:
            try:
                new_rec = await _execute_probe(
                    provider=provider,
                    model=model,
                    probe=probe,
                    run_id=run_id,
                    repeat_idx=old_rec.repeat_idx,
                    temperature=old_rec.temperature,
                    max_tokens=repair_max_tokens,
                    system_prompt=cfg.run.generation.system_prompt,
                    reasoning_effort=cfg.run.generation.reasoning_effort,
                )
                chars = _response_char_len(new_rec)
                total_cost += new_rec.estimated_cost_usd
                if chars >= 20:
                    repaired[old_rec.cache_key] = new_rec
                    print(f"  [ok] {model.name:20s} {probe.id:12s} r{old_rec.repeat_idx} chars={chars:5d} cost=${new_rec.estimated_cost_usd:.4f}")
                else:
                    failed += 1
                    print(f"  [still-empty] {model.name:20s} {probe.id:12s} fr={new_rec.finish_reasons} chars={chars}")
            except Exception as exc:  # noqa: BLE001
                failed += 1
                print(f"  [ERR] {model.name:20s} {probe.id:12s}: {exc}")

    try:
        await asyncio.gather(*(_one(r) for r in targets))
    finally:
        await provider.aclose()

    print(f"\nRepaired {len(repaired)}/{len(targets)} rows (still failed: {failed}, spend=${total_cost:.3f}).")
    if not repaired:
        return

    # Rewrite responses.jsonl with repaired records replacing old broken rows
    repaired_keys = set(repaired.keys())
    new_resp_lines: list[str] = []
    seen_replaced: set[str] = set()
    with responses_path.open("r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            d = json.loads(line)
            ck = f"{d['model_id']}::{d['probe_id']}::r{d['repeat_idx']}::t{d['temperature']}"
            if ck in repaired_keys:
                if ck not in seen_replaced:
                    new_resp_lines.append(repaired[ck].model_dump_json())
                    seen_replaced.add(ck)
                continue
            new_resp_lines.append(line)
    # In case any repaired key wasn't already present cleanly
    for ck, rec in repaired.items():
        if ck not in seen_replaced:
            new_resp_lines.append(rec.model_dump_json())
    responses_path.write_text("\n".join(new_resp_lines) + "\n", encoding="utf-8")

    # Drop stale judgments for repaired response_keys so all 4 judges score the fresh responses
    if judgments_path.exists():
        kept_j: list[str] = []
        dropped_j = 0
        with judgments_path.open("r", encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line:
                    continue
                d = json.loads(line)
                if d.get("response_key") in repaired_keys:
                    dropped_j += 1
                    continue
                kept_j.append(line)
        judgments_path.write_text("\n".join(kept_j) + "\n", encoding="utf-8")
        print(f"Dropped {dropped_j} stale judgments for repaired responses so all judges rescore them.")


if __name__ == "__main__":
    asyncio.run(repair_run())
