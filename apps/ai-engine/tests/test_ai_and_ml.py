from fastapi.testclient import TestClient
from app.main import app
from app.core.config import settings

client = TestClient(app)
HEADERS = {"X-HospitAI-Secret": settings.shared_secret}


def test_health():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["service"] == "hospitai-intelligence"


def test_ceo_agent_uses_exact_grounded_figures():
    grounded = {
        "hospitalName": "Avenues Premier Private Hospital",
        "currency": "USD",
        "dataTimestamp": "2026-12-18T10:00:00Z",
        "financialOverview": {
            "revenueThisMonth": 45210.5,
            "totalRevenue": 128000.0,
            "revenueLastMonth": 41000.0,
            "revenueChangePercent": 10.3,
            "totalExpenditure": 22500.0,
            "outstandingPatientBalances": 3400.0,
            "pendingInsuranceClaimsCount": 4,
            "pendingInsuranceClaimsAmount": 1950.0,
            "revenueByDepartment": [{"department": "Cardiology", "revenue": 25000.0}],
            "cashFlowSeries": [{"date": "2026-12-18", "inflow": 4500, "outflow": 1200}],
            "departmentBudgets": [],
        },
        "patientOverview": {
            "currentAdmissions": 7,
            "patientsTreatedToday": 14,
            "averageWaitMinutes": 21,
            "departmentWaitTimes": [{"department": "OPD", "avgWaitMinutes": 21, "visits": 14}],
        },
        "hospitalOperations": {
            "bedOccupancyPercent": 70.0,
            "occupiedBeds": 7,
            "totalBeds": 10,
            "availableBeds": 2,
            "cleaningBeds": 1,
            "wardOccupancy": [],
        },
        "pharmacyOverview": {"totalMedicineUnits": 438, "lowStockCount": 1, "lowStockMedicines": [], "expiringMedicines": []},
        "laboratoryOverview": {"delayedTests": 0},
        "procurementOverview": {"outstandingDeliveries": []},
    }
    res = client.post(
        "/v1/agents/execute",
        headers=HEADERS,
        json={
            "tenant_id": "t-1",
            "user_id": "u-ceo",
            "user_role": "HOSPITAL_CEO",
            "agent_key": "ceo_executive",
            "message": "What is our total revenue this month and bed occupancy rate?",
            "grounded_data": grounded,
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert "45,210.50" in body["reply"]
    assert "70.0%" in body["reply"]
    assert body["structured"]["forecasts"]["notice"].startswith("ML forecasts")


def test_clinical_agent_requires_clinician_review():
    res = client.post(
        "/v1/agents/execute",
        headers=HEADERS,
        json={
            "tenant_id": "t-1",
            "user_id": "u-doc",
            "user_role": "DOCTOR",
            "agent_key": "clinical_assistance",
            "message": "Summarize patient history for chest pain consult",
            "grounded_data": {},
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["requiresClinicianReview"] is True
    assert "never makes autonomous final diagnoses" in body["reply"]


def test_voice_guard_blocks_unauthenticated_and_flags_sensitive():
    unauth = client.post("/v1/voice/guard", json={"transcript": "approve PO", "user_role": "HOSPITAL_CEO", "authenticated": False})
    assert unauth.status_code == 401

    sensitive = client.post("/v1/voice/guard", json={"transcript": "approve purchase order 14", "user_role": "HOSPITAL_CEO", "authenticated": True})
    assert sensitive.status_code == 200
    assert sensitive.json()["requiresConfirmation"] is True


def test_ml_insights_returns_forecasts_and_anomalies():
    res = client.post(
        "/v1/ml/insights",
        headers=HEADERS,
        json={
            "daily_visits": [20, 24, 29, 25, 31, 18, 16, 22, 27, 30],
            "current_occupancy_pct": 72.0,
            "total_beds": 20,
            "department_waits": [{"department": "OPD", "avgWaitMinutes": 38, "visits": 16}],
            "transactions": [{"id": "1", "amount": 500}, {"id": "2", "amount": 540}, {"id": "3", "amount": 520}, {"id": "4", "amount": 18500}],
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert len(data["patientDemandForecast"]["predictions"]) == 7
    assert len(data["bedOccupancyForecast"]["predictions"]) == 7
    assert data["bottleneckPredictions"]["assessments"][0]["bottleneckRisk"] == "HIGH"
    assert data["expenditureAnomalies"]["anomaliesDetected"] >= 1


def test_public_booking_recommendation_ranks_city_and_specialty():
    res = client.post(
        "/v1/public/recommend-booking",
        headers=HEADERS,
        json={
            "need_description": "Chest pain and high blood pressure check",
            "preferred_city": "Harare",
            "candidates": [
                {
                    "hospitalId": "h2",
                    "hospitalName": "Bulawayo Specialist Medical Centre",
                    "hospitalCity": "Bulawayo",
                    "doctorId": "d2",
                    "doctorName": "Dr. Khumalo",
                    "doctorSpecialty": "Paediatric Medicine",
                    "departmentName": "Paediatrics",
                },
                {
                    "hospitalId": "h1",
                    "hospitalName": "Avenues Premier Private Hospital",
                    "hospitalCity": "Harare",
                    "doctorId": "d1",
                    "doctorName": "Dr. Katsande",
                    "doctorSpecialty": "Interventional Cardiology",
                    "departmentName": "Cardiology & Internal Medicine",
                },
            ],
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["topPick"]["doctorId"] == "d1"
    assert body["topPick"]["hospitalName"] == "Avenues Premier Private Hospital"

