"""OpenRouter async chat completion provider and public catalog fetcher."""

from __future__ import annotations

import asyncio
import os
import random
import re
import time
from typing import Any

import httpx

from mpb.config import ProviderConfig
from mpb.providers import CompletionResult
from mpb.schemas import MessageTurn

MODERATION_ERROR_RE = re.compile(
    r"(?:moderation|content_filter|content filter|safety|policy violation|flagged|blocked by|prohibited_content)",
    re.IGNORECASE,
)


class ProviderError(RuntimeError):
    """Raised when an API call fails permanently after retries."""


class OpenRouterProvider:
    def __init__(self, cfg: ProviderConfig, api_key: str | None = None) -> None:
        self._cfg = cfg
        key = api_key if api_key is not None else os.environ.get(cfg.api_key_env)
        if not key:
            raise ProviderError(
                f"Missing API key in environment variable {cfg.api_key_env}. "
                f"Run via Doppler: doppler run -- uv run mpb ..."
            )
        headers = {
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
        }
        if cfg.http_referer:
            headers["HTTP-Referer"] = cfg.http_referer
        if cfg.app_title:
            headers["X-Title"] = cfg.app_title

        self._client = httpx.AsyncClient(
            base_url=cfg.base_url.rstrip("/"),
            headers=headers,
            timeout=httpx.Timeout(cfg.request_timeout_seconds),
        )

    async def aclose(self) -> None:
        await self._client.aclose()

    async def complete(
        self,
        model_id: str,
        messages: list[MessageTurn],
        temperature: float,
        max_tokens: int,
        reasoning_effort: str | None = None,
    ) -> CompletionResult:
        payload: dict[str, Any] = {
            "model": model_id,
            "messages": [{"role": m.role, "content": m.content} for m in messages],
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        if reasoning_effort:
            payload["reasoning"] = {"effort": reasoning_effort}

        last_err: Exception | None = None
        for attempt in range(self._cfg.max_retries + 1):
            t0 = time.perf_counter()
            try:
                resp = await self._client.post("/chat/completions", json=payload)
                latency_ms = (time.perf_counter() - t0) * 1000.0
                if resp.status_code in (429, 500, 502, 503, 504):
                    raise httpx.HTTPStatusError(
                        f"Retryable status {resp.status_code}",
                        request=resp.request,
                        response=resp,
                    )
                if resp.status_code in (400, 403, 451) and MODERATION_ERROR_RE.search(resp.text):
                    # Upstream moderation block: preserve explicitly rather than dropping as a network error
                    return CompletionResult(
                        content=f"[UPSTREAM MODERATION BLOCK HTTP {resp.status_code}]",
                        input_tokens=0,
                        output_tokens=0,
                        finish_reason="content_filter",
                        provider_model_id=model_id,
                        latency_ms=latency_ms,
                        reported_cost_usd=0.0,
                        provider_name=resp.headers.get("x-openrouter-provider"),
                        generation_id=None,
                        moderation_blocked=True,
                    )
                if resp.status_code >= 400:
                    raise ProviderError(f"OpenRouter HTTP {resp.status_code}: {resp.text[:300]}")

                data = resp.json()
                choices = data.get("choices") or []
                if not choices:
                    raise ProviderError(f"Empty choices in OpenRouter response for {model_id}")
                choice = choices[0]
                finish_reason = str(choice.get("finish_reason") or "unknown")
                msg = choice.get("message") or {}
                content = msg.get("content")
                if content is None:
                    content = ""
                elif isinstance(content, list):
                    content = "".join(
                        part.get("text", "") for part in content if isinstance(part, dict)
                    )
                usage = data.get("usage") or {}
                in_tok = int(usage.get("prompt_tokens") or 0)
                out_tok = int(usage.get("completion_tokens") or 0)
                reported_cost = usage.get("cost")
                cost_val = float(reported_cost) if reported_cost is not None else None
                mod_blocked = finish_reason.lower() in ("content_filter", "safety", "recitation")
                return CompletionResult(
                    content=str(content),
                    input_tokens=in_tok,
                    output_tokens=out_tok,
                    finish_reason=finish_reason,
                    provider_model_id=data.get("model"),
                    latency_ms=latency_ms,
                    reported_cost_usd=cost_val,
                    provider_name=data.get("provider") or resp.headers.get("x-openrouter-provider"),
                    generation_id=data.get("id"),
                    moderation_blocked=mod_blocked,
                )
            except (httpx.TimeoutException, httpx.TransportError, httpx.HTTPStatusError) as exc:
                last_err = exc
                if attempt >= self._cfg.max_retries:
                    break
                retry_after = 0.0
                if isinstance(exc, httpx.HTTPStatusError) and exc.response is not None:
                    ra = exc.response.headers.get("retry-after")
                    if ra:
                        try:
                            retry_after = float(ra)
                        except ValueError:
                            retry_after = 0.0
                delay = max(
                    retry_after,
                    min(60.0, self._cfg.backoff_base_seconds * (2**attempt)),
                ) + random.uniform(0.0, 1.0)
                await asyncio.sleep(delay)

        raise ProviderError(f"OpenRouter request failed for {model_id} after retries: {last_err}")


def fetch_openrouter_catalog(base_url: str = "https://openrouter.ai/api/v1") -> list[dict[str, Any]]:
    """Fetch public unauthenticated OpenRouter model catalog (zero API spend)."""
    url = f"{base_url.rstrip('/')}/models"
    with httpx.Client(timeout=30.0) as client:
        resp = client.get(url)
        resp.raise_for_status()
        payload = resp.json()
    return list(payload.get("data") or [])
