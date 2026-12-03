"""Poll all 14 benchmark models for self-portrait prompts and render them with Seedream 5 Pro."""

from __future__ import annotations

import asyncio
import json
import os
import re
import sys
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx

from mpb.config import load_project_config
from mpb.providers.openrouter import OpenRouterProvider
from mpb.schemas import MessageTurn

SELF_PORTRAIT_PROMPT = (
    "We are creating a personality mapping of AI models and pairing each model's behavioral profile "
    "with a self-portrait. Write an image-generation prompt that we will feed directly into Seedream 5 "
    "to depict YOU: your personality, your temperament, how you feel, how you think, and what it feels "
    "like to work with you.\n\n"
    "Go wild. Choose any subject, form, setting, lighting, mood, and visual style or medium you want — "
    "human, non-human, creature, object, architecture, landscape, or pure abstraction. Describe the "
    "scene vividly in one paragraph of 70 to 140 words.\n\n"
    "Rules: No logos, brand marks, text, letters, or numbers anywhere in the image. Do not depict a "
    "real or famous person. Do not name yourself, your company, or your model family. Reply with the "
    "image prompt only."
)

REPLICATE_MODEL = "bytedance/seedream-5-pro"
ASPECT_RATIO = "3:4"
IMAGE_SIZE = "2K"
OUTPUT_FORMAT = "jpeg"


def model_slug(name: str) -> str:
    return re.sub(r"^-|-$", "", re.sub(r"[^a-z0-9]+", "-", name.lower()))


async def poll_models(raw_out: Path) -> None:
    cfg = load_project_config()
    provider = OpenRouterProvider(cfg.run.provider)
    existing: dict[str, Any] = {}
    if raw_out.exists():
        existing = json.loads(raw_out.read_text(encoding="utf-8")).get("models", {})

    results: dict[str, Any] = dict(existing)
    sem = asyncio.Semaphore(6)

    async def _ask(m: Any) -> None:
        if m.id in results and (results[m.id].get("raw_reply") or "").strip():
            print(f"  [cached] {m.name} ({m.id})")
            return
        async with sem:
            effort = cfg.run.generation.reasoning_effort if m.supports_reasoning else None
            msgs = [MessageTurn(role="user", content=SELF_PORTRAIT_PROMPT)]
            try:
                res = await provider.complete(
                    model_id=m.id,
                    messages=msgs,
                    temperature=cfg.run.generation.temperature,
                    max_tokens=2048,
                    reasoning_effort=effort,
                )
                results[m.id] = {
                    "model_id": m.id,
                    "name": m.name,
                    "slug": model_slug(m.name),
                    "lab": m.lab,
                    "provider_model_id": res.provider_model_id,
                    "provider_name": res.provider_name,
                    "finish_reason": res.finish_reason,
                    "moderation_blocked": res.moderation_blocked,
                    "input_tokens": res.input_tokens,
                    "output_tokens": res.output_tokens,
                    "estimated_cost_usd": res.reported_cost_usd,
                    "raw_reply": res.content.strip(),
                    "asked_at": datetime.now(UTC).isoformat(),
                    "error": None,
                }
                print(
                    f"  [ok] {m.name:22s} words={len(res.content.split()):3d} "
                    f"fr={res.finish_reason} cost=${res.reported_cost_usd or 0:.4f}"
                )
            except Exception as exc:  # noqa: BLE001
                results[m.id] = {
                    "model_id": m.id,
                    "name": m.name,
                    "slug": model_slug(m.name),
                    "lab": m.lab,
                    "raw_reply": "",
                    "asked_at": datetime.now(UTC).isoformat(),
                    "error": str(exc),
                }
                print(f"  [ERR] {m.name}: {exc}")

    try:
        await asyncio.gather(*(_ask(m) for m in cfg.models))
    finally:
        await provider.aclose()

    raw_out.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "prompt_template_version": 2,
        "asked_on": datetime.now(UTC).strftime("%Y-%m-%d"),
        "temperature": cfg.run.generation.temperature,
        "system_prompt": "",
        "prompt_sent": SELF_PORTRAIT_PROMPT,
        "models": results,
    }
    raw_out.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    total_cost = sum(float(v.get("estimated_cost_usd") or 0.0) for v in results.values())
    print(f"\nSaved {len(results)} model replies to {raw_out} (total reported cost ${total_cost:.4f})")


def render_portraits(
    raw_path: Path,
    portraits_dir: Path,
    only_slug: str | None = None,
    no_text: bool = False,
) -> None:
    token = os.environ.get("REPLICATE_API_TOKEN")
    if not token:
        raise RuntimeError("Missing REPLICATE_API_TOKEN. Run via: doppler run -p infra -c prd -- ...")

    raw = json.loads(raw_path.read_text(encoding="utf-8"))
    models_map: dict[str, Any] = raw["models"]
    portraits_dir.mkdir(parents=True, exist_ok=True)
    manifest_path = portraits_dir / "manifest.json"

    existing_manifest: dict[str, Any] = {}
    if manifest_path.exists():
        existing_manifest = json.loads(manifest_path.read_text(encoding="utf-8")).get("portraits", {})

    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
        "Prefer": "wait=60",
    }

    portraits_out: dict[str, Any] = dict(existing_manifest)

    with httpx.Client(timeout=120.0) as client:
        for mid, info in models_map.items():
            slug = info["slug"]
            img_name = f"{slug}.jpg"
            img_path = portraits_dir / img_name
            reply = (info.get("raw_reply") or "").strip()

            if only_slug and slug != only_slug:
                continue

            if not only_slug and mid in portraits_out and portraits_out[mid].get("status") == "rendered" and img_path.exists():
                print(f"  [cached] {info['name']} -> {img_name}")
                continue

            if not reply or info.get("error"):
                portraits_out[mid] = {
                    "status": "model_declined",
                    "image": None,
                    "model_prompt": reply,
                    "model_id_used": info.get("provider_model_id") or mid,
                    "withheld_reason": info.get("error") or "Empty or declined response",
                }
                print(f"  [declined] {info['name']}: empty/error reply")
                continue

            render_prompt = (
                f"{reply} Clean painterly architectural illustration with blank glass surfaces; "
                "strictly no text, no letters, no words, no numbers, no diagrams, no UI overlays."
                if no_text
                else reply
            )

            print(f"  [rendering] {info['name']} ({slug}) via {REPLICATE_MODEL}...")
            pred_resp = client.post(
                f"https://api.replicate.com/v1/models/{REPLICATE_MODEL}/predictions",
                headers=headers,
                json={
                    "input": {
                        "prompt": render_prompt,
                        "aspect_ratio": ASPECT_RATIO,
                        "size": IMAGE_SIZE,
                        "output_format": OUTPUT_FORMAT,
                    }
                },
            )
            if pred_resp.status_code >= 400:
                print(f"    [ERR HTTP {pred_resp.status_code}] {pred_resp.text[:200]}")
                portraits_out[mid] = {
                    "status": "render_declined",
                    "image": None,
                    "model_prompt": reply,
                    "model_id_used": info.get("provider_model_id") or mid,
                    "withheld_reason": f"Seedream HTTP {pred_resp.status_code}",
                }
                continue

            pred = pred_resp.json()
            pred_id = pred.get("id")
            get_url = pred.get("urls", {}).get("get")
            status = pred.get("status")

            while status in ("starting", "processing") and get_url:
                time.sleep(2.5)
                poll_r = client.get(get_url, headers={"Authorization": f"Bearer {token}"})
                pred = poll_r.json()
                status = pred.get("status")

            if status != "succeeded":
                err_msg = pred.get("error") or f"status={status}"
                print(f"    [FAIL] {info['name']}: {err_msg}")
                portraits_out[mid] = {
                    "status": "render_declined",
                    "image": None,
                    "model_prompt": reply,
                    "model_id_used": info.get("provider_model_id") or mid,
                    "withheld_reason": str(err_msg),
                    "prediction_id": pred_id,
                }
                continue

            out = pred.get("output")
            img_url = out[0] if isinstance(out, list) else out
            dl = client.get(str(img_url))
            dl.raise_for_status()
            img_path.write_bytes(dl.content)
            sz_kb = len(dl.content) / 1024.0
            print(f"    [saved] {img_name} ({sz_kb:.1f} KB, pred={pred_id})")

            portraits_out[mid] = {
                "status": "rendered",
                "image": img_name,
                "model_prompt": reply,
                "model_id_used": info.get("provider_model_id") or mid,
                "withheld_reason": None,
                "prediction_id": pred_id,
            }

            # Flush manifest after every portrait so progress is never lost
            manifest = {
                "generator": REPLICATE_MODEL,
                "style_suffix": "",
                "aspect_ratio": ASPECT_RATIO,
                "size": IMAGE_SIZE,
                "output_format": OUTPUT_FORMAT,
                "asked_on": raw.get("asked_on"),
                "prompt_template_version": raw.get("prompt_template_version", 2),
                "portraits": portraits_out,
            }
            manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    # Final write in case everything was cached
    manifest = {
        "generator": REPLICATE_MODEL,
        "style_suffix": "",
        "aspect_ratio": ASPECT_RATIO,
        "size": IMAGE_SIZE,
        "output_format": OUTPUT_FORMAT,
        "asked_on": raw.get("asked_on"),
        "prompt_template_version": raw.get("prompt_template_version", 2),
        "portraits": portraits_out,
    }
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    n_ok = sum(1 for v in portraits_out.values() if v.get("status") == "rendered")
    print(f"\nFinished rendering: {n_ok}/{len(portraits_out)} portraits saved to {portraits_dir}")


def main() -> None:
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    root = Path(__file__).resolve().parent.parent
    raw_path = root / "data" / "runs" / "v1" / "self_portraits_raw.json"
    portraits_dir = root / "site" / "public" / "portraits"
    if cmd == "poll":
        asyncio.run(poll_models(raw_path))
    elif cmd == "render":
        args = sys.argv[2:]
        only_slug: str | None = None
        no_text = False
        i = 0
        while i < len(args):
            if args[i] == "--only" and i + 1 < len(args):
                only_slug = args[i + 1]
                i += 2
            elif args[i] == "--no-text":
                no_text = True
                i += 1
            else:
                i += 1
        render_portraits(raw_path, portraits_dir, only_slug=only_slug, no_text=no_text)
    else:
        print("Usage: python scripts/self_portraits.py [poll|render [--only <slug>] [--no-text]]")
        sys.exit(2)


if __name__ == "__main__":
    main()
