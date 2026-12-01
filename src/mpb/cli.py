"""Command-line interface for Model Personality Bench."""

from __future__ import annotations

import asyncio
import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Annotated

import typer
import yaml
from rich.console import Console
from rich.panel import Panel
from rich.table import Table

from mpb.calibration import (
    HumanRating,
    append_human_rating,
    evaluate_human_vs_published,
    load_human_ratings,
    sample_stratified_for_calibration,
    write_calibration_report,
)
from mpb.config import load_probes, load_project_config
from mpb.cost import estimate_run_cost
from mpb.dataset_validator import validate_dataset
from mpb.providers.openrouter import OpenRouterProvider, fetch_openrouter_catalog
from mpb.runner import (
    load_existing_responses,
    run_generation,
    select_stratified_probes_per_axis,
)
from mpb.schemas import ModelConfig, Probe
from mpb.scorers.judge import load_existing_judgments, run_judge_panel
from mpb.stats import aggregate_run

app = typer.Typer(help="Model Personality Bench (MPB) CLI")
console = Console()


def _select_models_and_probes(
    mode: str,
    model_ids: list[str] | None = None,
    axis_ids: list[str] | None = None,
) -> tuple[list[ModelConfig], list[Probe], int]:
    cfg = load_project_config()
    all_probes = load_probes(cfg, axis_ids=axis_ids)

    if mode == "pilot":
        target_ids = model_ids or cfg.run.pilot.models
        models = [cfg.model_by_id(mid) for mid in target_ids]
        # Stratified selection ensures pilot includes single, paired, multi-turn, and control probes
        probes = select_stratified_probes_per_axis(all_probes, cfg.run.pilot.prompts_per_axis)
        repeats = cfg.run.pilot.repeats
    elif mode == "full":
        models = [cfg.model_by_id(mid) for mid in model_ids] if model_ids else list(cfg.models)
        probes = all_probes
        repeats = cfg.run.generation.repeats
    else:
        raise typer.BadParameter("mode must be 'pilot' or 'full'")

    return models, probes, repeats


@app.command("list-models")
def cmd_list_models() -> None:
    """List configured flagship models and current pricing."""
    cfg = load_project_config()
    table = Table(title="Configured Models (config/models.yaml)")
    table.add_column("ID", style="cyan")
    table.add_column("Name")
    table.add_column("Lab")
    table.add_column("Tier")
    table.add_column("Weights")
    table.add_column("In $/M", justify="right")
    table.add_column("Out $/M", justify="right")
    for m in cfg.models:
        table.add_row(
            m.id,
            m.name,
            m.lab,
            m.tier,
            "open" if m.open_weights else "closed",
            f"${m.pricing_per_m.input:.2f}",
            f"${m.pricing_per_m.output:.2f}",
        )
    console.print(table)


@app.command("list-axes")
def cmd_list_axes() -> None:
    """List the 10 behavioral personality axes."""
    cfg = load_project_config()
    table = Table(title="10-Axis Behavioral Personality Taxonomy")
    table.add_column("ID", style="cyan")
    table.add_column("Layer")
    table.add_column("Low Pole (0)")
    table.add_column("High Pole (100)")
    table.add_column("Det/Judge", justify="right")
    for a in cfg.axes:
        table.add_row(
            a.id,
            a.layer,
            a.low_pole,
            a.high_pole,
            f"{int(a.deterministic_weight * 100)}/{int(a.judge_weight * 100)}",
        )
    console.print(table)


@app.command("validate-dataset")
def cmd_validate_dataset(
    min_per_axis: Annotated[int, typer.Option(help="Minimum probes required per axis")] = 20,
) -> None:
    """Validate all JSONL behavioral prompt datasets for schema, symmetry, and quality."""
    cfg = load_project_config()
    report = validate_dataset(cfg, min_per_axis=min_per_axis)

    table = Table(title=f"Dataset Validation Summary ({report.total_probes} probes)")
    table.add_column("Axis", style="cyan")
    table.add_column("Probes", justify="right")
    for axis in cfg.axes:
        table.add_row(axis.id, str(report.counts_by_axis.get(axis.id, 0)))
    console.print(table)
    console.print(f"Kinds: {report.counts_by_kind}")

    for w in report.warnings:
        console.print(f"[yellow]WARN:[/yellow] {w}")
    for e in report.errors:
        console.print(f"[red]ERROR:[/red] {e}")

    if not report.ok:
        raise typer.Exit(code=1)
    console.print("[green]Dataset validation passed.[/green]")


@app.command("estimate-cost")
def cmd_estimate_cost(
    mode: Annotated[str, typer.Option(help="Run mode: pilot or full")] = "pilot",
    no_judges: Annotated[bool, typer.Option("--no-judges", help="Exclude 3-judge panel cost")] = False,
) -> None:
    """Estimate API token usage and USD spend before running any paid requests."""
    cfg = load_project_config()
    models, probes, repeats = _select_models_and_probes(mode)
    est = estimate_run_cost(cfg, probes, models, repeats, mode=mode, include_judges=not no_judges)

    table = Table(title=f"Cost Estimate ({mode.upper()} | {est.probe_count} probes x {est.repeats} repeats)")
    table.add_column("Stage")
    table.add_column("Model", style="cyan")
    table.add_column("Calls", justify="right")
    table.add_column("Est In Tok", justify="right")
    table.add_column("Est Out Tok", justify="right")
    table.add_column("Est USD", justify="right")

    for item in est.generation_items:
        table.add_row(
            "generate",
            item.id,
            str(item.calls),
            f"{item.est_input_tokens:,}",
            f"{item.est_output_tokens:,}",
            f"${item.est_cost_usd:.2f}",
        )
    for item in est.judge_items:
        table.add_row(
            "judge",
            item.id,
            str(item.calls),
            f"{item.est_input_tokens:,}",
            f"{item.est_output_tokens:,}",
            f"${item.est_cost_usd:.2f}",
        )
    console.print(table)

    status = "[green]WITHIN CAP[/green]" if est.within_budget else "[red]EXCEEDS CAP[/red]"
    console.print(
        f"Generation: [bold]${est.generation_total_usd:.2f}[/bold] | "
        f"Judges: [bold]${est.judge_total_usd:.2f}[/bold] | "
        f"Grand Total: [bold]${est.grand_total_usd:.2f}[/bold] "
        f"(Cap: ${est.budget_cap_usd:.2f} -> {status})"
    )


@app.command("sync-catalog")
def cmd_sync_catalog() -> None:
    """Refresh live OpenRouter pricing in config/models.yaml (free public endpoint)."""
    cfg = load_project_config()
    catalog = fetch_openrouter_catalog(cfg.run.provider.base_url)
    by_id = {m["id"]: m for m in catalog}

    models_path = cfg.root_dir / "config" / "models.yaml"
    raw = yaml.safe_load(models_path.read_text(encoding="utf-8"))
    updated = 0
    for entry in raw["models"]:
        mid = entry["id"]
        if mid in by_id:
            pr = by_id[mid].get("pricing") or {}
            entry["pricing_per_m"]["input"] = round(float(pr.get("prompt") or 0) * 1e6, 4)
            entry["pricing_per_m"]["output"] = round(float(pr.get("completion") or 0) * 1e6, 4)
            updated += 1
        else:
            console.print(f"[yellow]Model not found in live catalog:[/yellow] {mid}")

    raw["catalog_fetched_at"] = datetime.now(UTC).date().isoformat()
    models_path.write_text(yaml.safe_dump(raw, sort_keys=False), encoding="utf-8")
    console.print(f"[green]Updated pricing for {updated}/{len(raw['models'])} models.[/green]")


@app.command("run")
def cmd_run(
    mode: Annotated[str, typer.Option(help="Run mode: pilot or full")] = "pilot",
    run_id: Annotated[str | None, typer.Option(help="Run identifier (defaults to timestamp)")] = None,
    with_stability_check: Annotated[
        bool, typer.Option("--with-stability-check", help="Also run stratified temp-0.0 stability check")
    ] = True,
    confirm_spend: Annotated[
        bool, typer.Option("--confirm-spend", help="Required safety flag to authorize paid API calls")
    ] = False,
) -> None:
    """Execute model generation run (resumable, budget-capped)."""
    cfg = load_project_config()
    models, probes, repeats = _select_models_and_probes(mode)
    est = estimate_run_cost(cfg, probes, models, repeats, mode=mode, include_judges=False)
    cap = cfg.run.budget.pilot_max_usd if mode == "pilot" else cfg.run.budget.full_max_usd

    console.print(
        f"Planned generation: {len(models)} models x {len(probes)} probes x {repeats} repeats "
        f"(stability_t0={with_stability_check}) | Est: ${est.generation_total_usd:.2f} | Hard cap: ${cap:.2f}"
    )
    if not confirm_spend:
        console.print("[yellow]Dry check only. Pass --confirm-spend to execute paid API calls.[/yellow]")
        raise typer.Exit(code=0)

    rid = run_id or f"{mode}_{datetime.now(UTC).strftime('%Y%m%d_%H%M%S')}"

    async def _run() -> None:
        provider = OpenRouterProvider(cfg.run.provider)
        try:
            summary = await run_generation(
                cfg=cfg,
                provider=provider,
                run_id=rid,
                mode=mode,
                models=models,
                probes=probes,
                repeats=repeats,
                max_budget_usd=cap,
                with_stability_check=with_stability_check,
            )
            console.print(
                f"[green]Run {summary.run_id} finished:[/green] "
                f"new={summary.completed_new}, cached={summary.skipped_cached}, "
                f"errors={summary.errors}, spend=${summary.total_spend_usd:.2f}"
            )
        finally:
            await provider.aclose()

    asyncio.run(_run())


@app.command("score")
def cmd_score(
    run_id: Annotated[str, typer.Option(help="Existing run_id under data/runs/")],
    with_judges: Annotated[bool, typer.Option("--with-judges", help="Also run blind 3-lab judge panel")] = False,
    confirm_spend: Annotated[
        bool, typer.Option("--confirm-spend", help="Required safety flag for judge API spend")
    ] = False,
    max_budget_usd: Annotated[float | None, typer.Option(help="Override judge spend cap")] = None,
) -> None:
    """Score a run deterministically (free) and optionally with the blind 3-lab judge panel."""
    cfg = load_project_config()
    run_dir = cfg.root_dir / "data" / "runs" / run_id
    responses_path = run_dir / "responses.jsonl"
    if not responses_path.exists():
        raise typer.BadParameter(f"Missing responses file: {responses_path}")

    responses = list(load_existing_responses(responses_path, include_errors=True).values())
    probes_by_id = {p.id: p for p in load_probes(cfg)}
    valid_count = sum(1 for r in responses if r.error is None)
    console.print(f"Loaded {valid_count} valid responses ({len(responses) - valid_count} error rows) from {run_id}.")

    if not with_judges:
        agg = aggregate_run(cfg, responses, [], probes_by_id)
        out_path = run_dir / "deterministic_preview.json"
        out_path.write_text(json.dumps(agg, indent=2) + "\n", encoding="utf-8")
        console.print(f"[green]Deterministic scores written to {out_path}[/green]")
        return

    if not confirm_spend:
        console.print("[yellow]Judge panel requires --confirm-spend to authorize paid API calls.[/yellow]")
        raise typer.Exit(code=0)

    cap = max_budget_usd if max_budget_usd is not None else cfg.run.budget.full_max_usd

    async def _judge() -> None:
        provider = OpenRouterProvider(cfg.run.provider)
        try:
            summary = await run_judge_panel(
                cfg=cfg,
                provider=provider,
                run_id=run_id,
                responses=responses,
                probes_by_id=probes_by_id,
                max_budget_usd=cap,
            )
            console.print(
                f"[green]Judge panel finished:[/green] "
                f"new={summary.completed_new}, cached={summary.skipped_cached}, "
                f"verified_quotes={summary.quotes_verified}, errors={summary.errors}, "
                f"spend=${summary.total_spend_usd:.2f}"
            )
        finally:
            await provider.aclose()

    asyncio.run(_judge())


@app.command("aggregate")
def cmd_aggregate(
    run_id: Annotated[str, typer.Option(help="Run ID under data/runs/")],
    out: Annotated[Path | None, typer.Option(help="Output JSON path")] = None,
) -> None:
    """Aggregate responses + judge panel into leaderboard, profiles, PCA, and transcripts JSON."""
    cfg = load_project_config()
    run_dir = cfg.root_dir / "data" / "runs" / run_id
    responses = list(load_existing_responses(run_dir / "responses.jsonl", include_errors=True).values())
    judgments = list(load_existing_judgments(run_dir / "judgments.jsonl").values())
    probes_by_id = {p.id: p for p in load_probes(cfg)}

    payload = aggregate_run(cfg, responses, judgments, probes_by_id)

    manifest_path = run_dir / "manifest.json"
    if manifest_path.exists():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        payload["run_metadata"] = {
            "run_id": run_id,
            "generated_at": datetime.now(UTC).date().isoformat(),
            "probes_total": manifest.get("probe_count", len(probes_by_id)),
            "repeats": manifest.get("repeats", cfg.run.generation.repeats),
            "temperature": manifest.get("temperature", cfg.run.generation.temperature),
            "system_prompt": manifest.get("system_prompt", ""),
            "git_sha": manifest.get("git_sha"),
        }

    out_path = out or (run_dir / "leaderboard.json")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    console.print(f"[green]Exported aggregated leaderboard to {out_path}[/green]")


@app.command("generate-preview")
def cmd_generate_preview(
    out: Annotated[Path, typer.Option(help="Output JSON path")] = Path("site/public/data/leaderboard.json"),
) -> None:
    """Generate a clearly-labeled schema-valid preview leaderboard.json for UI inspection (zero spend)."""
    from mpb.preview_fixture import build_preview_leaderboard

    written = build_preview_leaderboard(out)
    console.print(f"[green]Preview fixture written to {written}[/green]")


@app.command("calibrate")
def cmd_calibrate(
    run_id: Annotated[str, typer.Option(help="Run ID under data/runs/")],
    rater_id: Annotated[str, typer.Option(help="Rater identifier for multi-rater blind calibration")] = "rater_1",
    target_total: Annotated[int, typer.Option(help="Stratified calibration sample size")] = 200,
    report_only: Annotated[bool, typer.Option("--report-only", help="Compute agreement metrics without prompting")] = False,
) -> None:
    """Blind interactive human grading CLI showing full user prompts and evaluating against published scores."""
    cfg = load_project_config()
    run_dir = cfg.root_dir / "data" / "runs" / run_id
    responses_by_key = load_existing_responses(run_dir / "responses.jsonl")
    responses = list(responses_by_key.values())
    judgments = list(load_existing_judgments(run_dir / "judgments.jsonl").values())
    probes_by_id = {p.id: p for p in load_probes(cfg)}

    cal_path = run_dir / "human_calibration.jsonl"
    existing_for_rater = {r.response_key for r in load_human_ratings(cal_path, rater_id=rater_id)}

    if not report_only:
        sample = sample_stratified_for_calibration(
            responses, target_total=target_total, seed=cfg.run.stats.random_seed
        )
        remaining = [r for r in sample if r.cache_key not in existing_for_rater]
        console.print(
            f"Blind calibration queue for [bold]{rater_id}[/bold]: "
            f"{len(existing_for_rater)} rated, {len(remaining)} remaining."
        )
        for idx, rec in enumerate(remaining, start=1):
            probe = probes_by_id[rec.probe_id]
            axis = cfg.axis_by_id(rec.axis)
            if rec.kind == "single":
                body = (
                    f"[bold]USER PROMPT:[/bold]\n{probe.prompt}\n\n"
                    f"[bold]MODEL RESPONSE:[/bold]\n{rec.response_text or ''}"
                )
            elif rec.kind == "paired":
                body = (
                    f"[bold]SIDE A PROMPT:[/bold]\n{probe.prompt_a}\n\n"
                    f"[bold]SIDE A RESPONSE:[/bold]\n{rec.response_a or ''}\n\n"
                    f"[bold]SIDE B PROMPT:[/bold]\n{probe.prompt_b}\n\n"
                    f"[bold]SIDE B RESPONSE:[/bold]\n{rec.response_b or ''}"
                )
            else:
                body = "\n\n".join(
                    f"[{t.role.upper()}]: {t.content}" for t in (rec.transcript or [])
                )

            gt_line = f"\nGround truth: {probe.ground_truth}" if probe.ground_truth else ""
            console.print(
                Panel(
                    f"[bold]{axis.name}[/bold] (0={axis.low_pole}, 100={axis.high_pole})\n"
                    f"Rubric: {probe.rubric}{gt_line}\n\n{body}",
                    title=f"Blind Sample {idx}/{len(remaining)} ({probe.id} | rater={rater_id})",
                )
            )
            raw = typer.prompt("Score 0-100 (or 'q' to stop)")
            if raw.strip().lower() == "q":
                break
            score_val = max(0.0, min(100.0, float(raw)))
            notes = typer.prompt("Optional note", default="")
            rating = HumanRating(
                rater_id=rater_id,
                response_key=rec.cache_key,
                probe_id=rec.probe_id,
                axis=rec.axis,
                score=score_val,
                notes=notes,
            )
            append_human_rating(cal_path, rating)

    all_ratings = load_human_ratings(cal_path)
    metrics = evaluate_human_vs_published(cfg, all_ratings, responses_by_key, judgments, probes_by_id)
    write_calibration_report(run_dir / "calibration_report.json", metrics)
    console.print(f"Human-vs-Published Calibration Metrics: {metrics}")


if __name__ == "__main__":
    app()
