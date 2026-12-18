import os
from pydantic import BaseModel


class Settings(BaseModel):
    shared_secret: str = os.getenv("AI_ENGINE_SHARED_SECRET", "hospitai-dev-internal-secret-change-in-prod")
    llm_provider: str = os.getenv("AI_LLM_PROVIDER", "deterministic")
    openai_api_key: str = os.getenv("OPENAI_API_KEY", "")
    openai_model: str = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
    anthropic_api_key: str = os.getenv("ANTHROPIC_API_KEY", "")
    anthropic_model: str = os.getenv("ANTHROPIC_MODEL", "claude-3-5-sonnet-latest")
    ollama_base_url: str = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
    ollama_model: str = os.getenv("OLLAMA_MODEL", "llama3.1")
    voice_stt_provider: str = os.getenv("VOICE_STT_PROVIDER", "webspeech")
    voice_tts_provider: str = os.getenv("VOICE_TTS_PROVIDER", "webspeech")


settings = Settings()
