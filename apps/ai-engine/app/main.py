from __future__ import annotations
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel
from typing import Any
from app.core.config import settings
from app.ml.models import (
    MODEL_REGISTRY,
    detect_expenditure_anomalies,
    forecast_bed_occupancy,
    forecast_patient_demand,
    predict_department_bottlenecks,
)
from app.orchestration.engine import execute_agent

app = FastAPI(
    title="HospitAI Intelligence Engine",
    version="1.0.0",
    description="Central AI Agent Orchestration, CEO Executive Intelligence, Voice Guard, and Conventional ML Engine for HospitAI.",
)


def verify_secret(x_hospitai_secret: str | None) -> None:
    if x_hospitai_secret != settings.shared_secret:
        raise HTTPException(status_code=401, detail="Unauthorized internal AI engine call")


class AgentExecuteRequest(BaseModel):
    tenant_id: str
    user_id: str
    user_role: str
    agent_key: str
    message: str
    channel: str = "TEXT"
    grounded_data: dict[str, Any] = {}


class MlInsightsRequest(BaseModel):
    daily_visits: list[int] = []
    current_occupancy_pct: float = 65.0
    total_beds: int = 10
    department_waits: list[dict[str, Any]] = []
    transactions: list[dict[str, Any]] = []


class VoiceCheckRequest(BaseModel):
    transcript: str
    user_role: str
    authenticated: bool = False


class PublicBookingRecommendRequest(BaseModel):
    need_description: str
    preferred_city: str | None = None
    visit_type: str = "IN_PERSON"
    candidates: list[dict[str, Any]] = []


SENSITIVE_VOICE_KEYWORDS = ("approve", "transfer", "dispense", "delete", "suspend", "credit note", "discharge")


@app.get("/health")
def health() -> dict[str, str]:
    return {
        "status": "ok",
        "service": "hospitai-intelligence",
        "llm_provider": settings.llm_provider,
        "stt_provider": settings.voice_stt_provider,
        "tts_provider": settings.voice_tts_provider,
    }


@app.get("/v1/models/registry")
def get_model_registry() -> dict[str, Any]:
    return {"models": MODEL_REGISTRY}


@app.post("/v1/agents/execute")
async def run_agent(
    payload: AgentExecuteRequest,
    x_hospitai_secret: str | None = Header(default=None),
) -> dict[str, Any]:
    verify_secret(x_hospitai_secret)
    return await execute_agent(
        agent_key=payload.agent_key,
        user_role=payload.user_role,
        message=payload.message,
        grounded_data=payload.grounded_data,
    )


@app.post("/v1/ml/insights")
def run_ml_insights(
    payload: MlInsightsRequest,
    x_hospitai_secret: str | None = Header(default=None),
) -> dict[str, Any]:
    verify_secret(x_hospitai_secret)
    return {
        "patientDemandForecast": forecast_patient_demand(payload.daily_visits),
        "bedOccupancyForecast": forecast_bed_occupancy(payload.current_occupancy_pct, payload.total_beds),
        "bottleneckPredictions": predict_department_bottlenecks(payload.department_waits),
        "expenditureAnomalies": detect_expenditure_anomalies(payload.transactions),
    }


@app.post("/v1/voice/guard")
def voice_command_guard(payload: VoiceCheckRequest) -> dict[str, Any]:
    if not payload.authenticated:
        raise HTTPException(status_code=401, detail="Unauthenticated voice recognition cannot authorise hospital actions")
    lower = payload.transcript.lower()
    requires_confirm = any(k in lower for k in SENSITIVE_VOICE_KEYWORDS)
    return {
        "allowed": True,
        "requiresConfirmation": requires_confirm,
        "sttProvider": settings.voice_stt_provider,
        "ttsProvider": settings.voice_tts_provider,
        "message": "Explicit UI/PIN confirmation required before executing sensitive action." if requires_confirm else "Safe read/query voice command.",
    }


SPECIALTY_RULES: list[tuple[tuple[str, ...], tuple[str, ...]]] = [
    (("chest", "heart", "palpitation", "bp", "blood pressure", "hypertension", "cardio"), ("cardio", "cardiology")),
    (("bone", "fracture", "knee", "back pain", "joint", "ortho", "sprain"), ("ortho", "orthopaedic", "orthopedic", "surg")),
    (("child", "baby", "infant", "pediatric", "paediatric"), ("pediatric", "paediatric")),
    (("scan", "x-ray", "xray", "ultrasound", "mri", "ct"), ("radiology", "imaging")),
    (("checkup", "flu", "cough", "fever", "headache", "general", "gp", "consultation"), ("family", "general", "outpatient")),
]


@app.post("/v1/public/recommend-booking")
def recommend_public_booking(
    payload: PublicBookingRecommendRequest,
    x_hospitai_secret: str | None = Header(default=None),
) -> dict[str, Any]:
    verify_secret(x_hospitai_secret)
    need = payload.need_description.lower()
    city_pref = (payload.preferred_city or "").strip().lower()

    target_terms: list[str] = []
    for query_words, spec_terms in SPECIALTY_RULES:
        if any(w in need for w in query_words):
            target_terms.extend(spec_terms)

    scored: list[dict[str, Any]] = []
    for item in payload.candidates:
        score = 10
        reasons: list[str] = []
        hosp_city = str(item.get("hospitalCity") or "").lower()
        hosp_name = str(item.get("hospitalName") or "").lower()
        specialty = str(item.get("doctorSpecialty") or "").lower()
        dept_name = str(item.get("departmentName") or "").lower()

        if city_pref and (city_pref in hosp_city or city_pref in hosp_name):
            score += 50
            reasons.append(f"Located in preferred city ({item.get('hospitalCity')})")
        elif hosp_city and hosp_city in need:
            score += 50
            reasons.append(f"Matches location mentioned in request ({item.get('hospitalCity')})")

        if any(term in specialty or term in dept_name for term in target_terms):
            score += 40
            reasons.append(f"Specialist match ({item.get('doctorSpecialty') or item.get('departmentName')})")

        if not reasons:
            reasons.append(f"Available {item.get('doctorSpecialty') or 'Hospital Physician'} at {item.get('hospitalName')}")

        scored.append({
            **item,
            "matchScore": score,
            "matchReason": " • ".join(reasons),
        })

    scored.sort(key=lambda x: x["matchScore"], reverse=True)
    top_pick = scored[0] if scored else None
    return {
        "topPick": top_pick,
        "recommendations": scored[:6],
        "aiSummary": (
            f"HospitAI recommends {top_pick['doctorName']} ({top_pick.get('doctorSpecialty') or 'General Medicine'}) "
            f"at {top_pick['hospitalName']} ({top_pick.get('hospitalCity', '')})."
            if top_pick
            else "No active doctors matched your criteria."
        ),
    }
