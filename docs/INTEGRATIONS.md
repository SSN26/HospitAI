# External Integration Interfaces & Required Credentials

Where third-party commercial services require merchant or API credentials, HospitAI provides complete adapter interfaces, configuration schemas, and graceful error/fallback handling:

| Integration | Purpose | Required Env Variables | Fallback / Built-in Behavior |
|---|---|---|---|
| **LLM Providers** | Narrative synthesis for AI Agents | `AI_LLM_PROVIDER` (`openai` / `anthropic` / `ollama`), `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `OLLAMA_BASE_URL` | `deterministic` mode executes grounded DB analytics without external API calls |
| **Voice STT / TTS** | Voice AI interaction | `VOICE_STT_PROVIDER`, `VOICE_TTS_PROVIDER`, `VAPI_API_KEY` | Browser Web Speech Recognition & SpeechSynthesis + text input fallback |
| **Zimbabwe Mobile Money & Card** | Patient & portal payments | `PAYNOW_INTEGRATION_ID`, `PAYNOW_INTEGRATION_KEY`, `ECOCASH_MERCHANT_CODE`, `ECOCASH_API_KEY`, `ONEMONEY_MERCHANT_ID` | Records payment method & reference locally; exposes gateway readiness status |
| **SMS & WhatsApp** | Appointment reminders & alerts | `WHATSAPP_CLOUD_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `AFRICASTALKING_USERNAME`, `AFRICASTALKING_API_KEY` | Logs reminder dispatch and returns `QUEUED_SIMULATION_CREDENTIALS_REQUIRED` when keys are absent |
| **Email (SMTP)** | Invitations, resets, notifications | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Dev tokens surfaced safely only when `NODE_ENV !== production` |
| **Radiology PACS / DICOM** | Diagnostic image viewing | `PACS_DICOMWEB_URL`, `PACS_AUTH_TOKEN` | Stores DICOM Study UIDs & PACS viewer links; exposes readiness indicator |
