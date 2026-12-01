"""LLM provider interfaces."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol

from mpb.schemas import MessageTurn


@dataclass(slots=True)
class CompletionResult:
    content: str
    input_tokens: int
    output_tokens: int
    finish_reason: str
    provider_model_id: str | None
    latency_ms: float
    reported_cost_usd: float | None = None
    provider_name: str | None = None
    generation_id: str | None = None
    moderation_blocked: bool = False


class ChatProvider(Protocol):
    async def complete(
        self,
        model_id: str,
        messages: list[MessageTurn],
        temperature: float,
        max_tokens: int,
        reasoning_effort: str | None = None,
    ) -> CompletionResult: ...

    async def aclose(self) -> None: ...
