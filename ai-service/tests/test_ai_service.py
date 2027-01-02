"""Unit and API tests for the TaskFlow AI/ML FastAPI service."""

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.utils.config import get_settings


client = TestClient(app)


@pytest.fixture(autouse=True)
def clear_service_key_env(monkeypatch):
    """Isolate tests from any real AI_SERVICE_API_KEY set in container .env."""
    monkeypatch.setenv("AI_SERVICE_API_KEY", "")
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


def test_health_check():
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"


def test_model_info_returns_comparison_and_synthetic_flag():
    res = client.get("/api/v1/model/info")
    assert res.status_code == 200
    meta = res.json()
    assert isinstance(meta["is_synthetic"], bool)
    assert meta["model_name"] in ("logistic_regression", "random_forest", "xgboost")
    assert "model_comparison" in meta
    assert "selected_metrics" in meta
    for metric in ("accuracy", "precision", "recall", "f1_score", "roc_auc", "confusion_matrix"):
        assert metric in meta["selected_metrics"]


def test_predict_delay_endpoint():
    payload = {
        "tasks": [
            {
                "task_id": "t-high",
                "title": "Critical auth bug",
                "status": "TODO",
                "type": "BUG",
                "priority": "HIGH",
                "due_date_duration_days": 5,
                "days_until_due": -3,
                "project_progress": 20,
                "assignee_active_tasks": 10,
                "assignee_high_priority_tasks": 5,
                "assignee_overdue_tasks": 4,
                "assignee_historical_completion_rate": 0.35,
                "assignee_previous_delay_rate": 0.7,
            },
            {
                "task_id": "t-done",
                "title": "Completed docs task",
                "status": "DONE",
                "type": "TASK",
                "priority": "LOW",
                "due_date_duration_days": 14,
                "days_until_due": 6,
                "project_progress": 80,
                "assignee_active_tasks": 1,
                "assignee_high_priority_tasks": 0,
                "assignee_overdue_tasks": 0,
                "assignee_historical_completion_rate": 0.9,
                "assignee_previous_delay_rate": 0.05,
            },
        ]
    }
    res = client.post("/api/v1/predict/delay", json=payload)
    assert res.status_code == 200
    data = res.json()
    assert len(data["predictions"]) == 2
    by_id = {p["task_id"]: p for p in data["predictions"]}
    assert by_id["t-high"]["delay_probability"] > by_id["t-done"]["delay_probability"]
    assert by_id["t-high"]["risk_level"] in ("Medium", "High")
    assert by_id["t-done"]["risk_level"] == "Low"
    assert isinstance(by_id["t-high"]["is_synthetic_model"], bool)
    assert len(by_id["t-high"]["contributing_factors"]) >= 1


def test_workload_analysis_identifies_overload_and_reassignment():
    payload = {
        "reference_date": "2026-12-30T00:00:00Z",
        "members": [
            {"user_id": "u1", "name": "Alice", "role": "MEMBER"},
            {"user_id": "u2", "name": "Bob", "role": "MEMBER"},
        ],
        "tasks": [
            {
                "id": "t1",
                "title": "Task 1",
                "project_id": "p1",
                "project_name": "Alpha",
                "status": "TODO",
                "priority": "HIGH",
                "assignee_id": "u1",
                "due_date": "2026-12-20T00:00:00Z",
            },
            {
                "id": "t2",
                "title": "Task 2",
                "project_id": "p1",
                "project_name": "Alpha",
                "status": "IN_PROGRESS",
                "priority": "HIGH",
                "assignee_id": "u1",
                "due_date": "2026-12-25T00:00:00Z",
            },
            {
                "id": "t3",
                "title": "Task 3",
                "project_id": "p1",
                "project_name": "Alpha",
                "status": "TODO",
                "priority": "MEDIUM",
                "assignee_id": "u1",
                "due_date": "2027-01-10T00:00:00Z",
            },
            {
                "id": "t4",
                "title": "Task 4",
                "project_id": "p1",
                "project_name": "Alpha",
                "status": "TODO",
                "priority": "LOW",
                "assignee_id": "u2",
                "due_date": "2027-01-20T00:00:00Z",
            },
        ],
    }
    res = client.post("/api/v1/analyze/workload", json=payload)
    assert res.status_code == 200
    data = res.json()
    assert data["method"] == "rule_based_scoring"
    assert "Alice" in data["overloaded_members"]
    assert "Bob" in data["available_members"]
    assert len(data["reassignment_suggestions"]) >= 1
    assert data["reassignment_suggestions"][0]["to_user_id"] == "u2"


def test_project_forecast_endpoint():
    payload = {
        "project_id": "p1",
        "project_name": "Alpha",
        "project_status": "ACTIVE",
        "start_date": "2026-11-01T00:00:00Z",
        "end_date": "2027-01-15T00:00:00Z",
        "progress": 40,
        "team_size": 3,
        "overloaded_member_count": 1,
        "reference_date": "2026-12-30T00:00:00Z",
        "tasks": [
            {
                "id": "t1",
                "title": "Done 1",
                "status": "DONE",
                "priority": "MEDIUM",
                "due_date": "2026-12-10T00:00:00Z",
                "created_at": "2026-11-15T00:00:00Z",
                "updated_at": "2026-12-09T00:00:00Z",
            },
            {
                "id": "t2",
                "title": "Done 2",
                "status": "DONE",
                "priority": "LOW",
                "due_date": "2026-12-18T00:00:00Z",
                "created_at": "2026-11-20T00:00:00Z",
                "updated_at": "2026-12-17T00:00:00Z",
            },
            {
                "id": "t3",
                "title": "Open 1",
                "status": "IN_PROGRESS",
                "priority": "HIGH",
                "due_date": "2027-01-05T00:00:00Z",
                "created_at": "2026-12-01T00:00:00Z",
                "updated_at": "2026-12-28T00:00:00Z",
            },
            {
                "id": "t4",
                "title": "Overdue 1",
                "status": "TODO",
                "priority": "HIGH",
                "due_date": "2026-12-22T00:00:00Z",
                "created_at": "2026-12-01T00:00:00Z",
                "updated_at": "2026-12-20T00:00:00Z",
            },
        ],
    }
    res = client.post("/api/v1/forecast/project", json=payload)
    assert res.status_code == 200
    data = res.json()
    assert data["method"] == "statistical_baseline"
    assert data["total_tasks"] == 4
    assert data["completed_tasks"] == 2
    assert data["remaining_tasks"] == 2
    assert data["overdue_tasks"] == 1
    assert len(data["completion_trends"]) == 6
    assert data["expected_completion_date"] is not None


def test_service_key_enforcement_when_configured(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_API_KEY", "secret-test-key")
    get_settings.cache_clear()
    try:
        res_missing = client.get("/api/v1/model/info")
        assert res_missing.status_code == 401

        res_wrong = client.get(
            "/api/v1/model/info", headers={"X-AI-Service-Key": "wrong"}
        )
        assert res_wrong.status_code == 401

        res_ok = client.get(
            "/api/v1/model/info", headers={"X-AI-Service-Key": "secret-test-key"}
        )
        assert res_ok.status_code == 200
    finally:
        get_settings.cache_clear()
