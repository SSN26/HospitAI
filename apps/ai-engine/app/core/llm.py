from __future__ import annotations
import httpx
from app.core.config import settings


class LLMProviderAdapter:
    """Pluggable LLM adapter supporting OpenAI, Anthropic, local Ollama, and deterministic grounded mode."""

    async def synthesize_narrative(self, system_prompt: str, user_prompt: str, grounded_facts: str) -> str | None:
        provider = settings.llm_provider.lower()
        if provider == "openai" and settings.openai_api_key:
            return await self._call_openai(system_prompt, user_prompt, grounded_facts)
        if provider == "anthropic" and settings.anthropic_api_key:
            return await self._call_anthropic(system_prompt, user_prompt, grounded_facts)
        if provider == "ollama":
            return await self._call_ollama(system_prompt, user_prompt, grounded_facts)
        return None

    async def _call_openai(self, system_prompt: str, user_prompt: str, grounded_facts: str) -> str | None:
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                res = await client.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={"Authorization": f"Bearer {settings.openai_api_key}"},
                    json={
                        "model": settings.openai_model,
                        "temperature": 0.1,
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": f"Question: {user_prompt}\n\nVerified Database Facts:\n{grounded_facts}"},
                        ],
                    },
                )
                if res.status_code == 200:
                    return res.json()["choices"][0]["message"]["content"]
        except Exception:
            return None
        return None

    async def _call_anthropic(self, system_prompt: str, user_prompt: str, grounded_facts: str) -> str | None:
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                res = await client.post(
                    "https://api.anthropic.com/v1/messages",
                    headers={
                        "x-api-key": settings.anthropic_api_key,
                        "anthropic-version": "2023-06-01",
                    },
                    json={
                        "model": settings.anthropic_model,
                        "max_tokens": 700,
                        "system": system_prompt,
                        "messages": [
                            {"role": "user", "content": f"Question: {user_prompt}\n\nVerified Database Facts:\n{grounded_facts}"}
                        ],
                    },
                )
                if res.status_code == 200:
                    return res.json()["content"][0]["text"]
        except Exception:
            return None
        return None

    async def _call_ollama(self, system_prompt: str, user_prompt: str, grounded_facts: str) -> str | None:
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                res = await client.post(
                    f"{settings.ollama_base_url}/api/chat",
                    json={
                        "model": settings.ollama_model,
                        "stream": False,
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": f"Question: {user_prompt}\n\nVerified Database Facts:\n{grounded_facts}"},
                        ],
                    },
                )
                if res.status_code == 200:
                    return res.json()["message"]["content"]
        except Exception:
            return None
        return None


llm_adapter = LLMProviderAdapter()
