"""Inference service for Task Delay Prediction with transparent risk explanations."""

from __future__ import annotations

from typing import Dict, List

import pandas as pd

from app.models.delay_model import DelayModelRegistry, delay_model_registry
from app.schemas import (
    ContributingFactor,
    DelayPredictionResponse,
    RiskLevel,
    TaskDelayFeaturesInput,
    TaskDelayPrediction,
)
from ml.preprocessing.features import ALL_FEATURES, FEATURE_LABELS


def probability_to_risk(prob: float) -> RiskLevel:
    if prob >= 0.65:
        return "High"
    if prob >= 0.35:
        return "Medium"
    return "Low"


def _compute_contributing_factors(
    task: TaskDelayFeaturesInput, feature_importances: Dict[str, float]
) -> List[ContributingFactor]:
    candidates: List[ContributingFactor] = []

    def add(feature: str, value: object, impact: str, multiplier: float = 1.0) -> None:
        base_imp = float(feature_importances.get(feature, 0.05))
        score = round(min(1.0, base_imp * multiplier), 4)
        candidates.append(
            ContributingFactor(
                feature=feature,
                label=FEATURE_LABELS.get(feature, feature),
                impact=impact,
                value=value,
                importance=score,
            )
        )

    if task.status != "DONE" and task.days_until_due < 0:
        add("days_until_due", round(task.days_until_due, 1), "increases_risk", 1.8)
    elif task.status != "DONE" and task.days_until_due <= 3:
        add("days_until_due", round(task.days_until_due, 1), "increases_risk", 1.3)
    elif task.days_until_due > 10:
        add("days_until_due", round(task.days_until_due, 1), "decreases_risk", 0.9)

    if task.assignee_overdue_tasks > 0:
        add("assignee_overdue_tasks", task.assignee_overdue_tasks, "increases_risk", 1.5)

    if task.assignee_active_tasks >= 6:
        add("assignee_active_tasks", task.assignee_active_tasks, "increases_risk", 1.25)
    elif task.assignee_active_tasks <= 2:
        add("assignee_active_tasks", task.assignee_active_tasks, "decreases_risk", 0.8)

    if task.assignee_previous_delay_rate >= 0.4:
        add(
            "assignee_previous_delay_rate",
            round(task.assignee_previous_delay_rate, 2),
            "increases_risk",
            1.35,
        )
    elif task.assignee_previous_delay_rate <= 0.15:
        add(
            "assignee_previous_delay_rate",
            round(task.assignee_previous_delay_rate, 2),
            "decreases_risk",
            0.85,
        )

    if task.assignee_historical_completion_rate < 0.5:
        add(
            "assignee_historical_completion_rate",
            round(task.assignee_historical_completion_rate, 2),
            "increases_risk",
            1.2,
        )

    if task.priority == "HIGH":
        add("priority", task.priority, "increases_risk", 1.15)
    elif task.priority == "LOW":
        add("priority", task.priority, "decreases_risk", 0.7)

    if task.type in ("BUG", "FEATURE"):
        add("type", task.type, "increases_risk", 1.0)

    if task.status == "DONE":
        add("status", task.status, "decreases_risk", 1.6)
    elif task.project_progress < 25:
        add("project_progress", round(task.project_progress, 1), "increases_risk", 0.95)

    if not candidates:
        add("due_date_duration_days", round(task.due_date_duration_days, 1), "neutral", 1.0)

    candidates.sort(key=lambda c: c.importance, reverse=True)
    return candidates[:4]


def predict_task_delays(
    tasks: List[TaskDelayFeaturesInput],
    registry: DelayModelRegistry = delay_model_registry,
) -> DelayPredictionResponse:
    pipeline, metadata = registry.ensure_loaded()
    feature_importances = metadata.get("feature_importances", {})
    is_synthetic = bool(metadata.get("is_synthetic", True))
    version = str(metadata.get("model_version", "v1.0.0"))
    disclaimer = str(metadata.get("disclaimer", ""))

    if not tasks:
        return DelayPredictionResponse(
            predictions=[],
            summary={"total": 0, "high_risk": 0, "medium_risk": 0, "low_risk": 0, "avg_probability": 0.0},
            model_info={
                "model_name": metadata.get("model_name"),
                "model_version": version,
                "is_synthetic": is_synthetic,
                "metrics": metadata.get("selected_metrics", {}),
                "disclaimer": disclaimer,
            },
        )

    rows = [
        {col: getattr(t, col) for col in ALL_FEATURES}
        for t in tasks
    ]
    df = pd.DataFrame(rows)
    probs = pipeline.predict_proba(df)[:, 1]

    predictions: List[TaskDelayPrediction] = []
    counts = {"High": 0, "Medium": 0, "Low": 0}

    for task, raw_prob in zip(tasks, probs):
        prob = round(float(raw_prob), 4)
        # Completed tasks are capped to avoid alarming users about finished items
        if task.status == "DONE":
            prob = round(min(prob, 0.12), 4)
        risk = probability_to_risk(prob)
        counts[risk] += 1

        predictions.append(
            TaskDelayPrediction(
                task_id=task.task_id,
                title=task.title,
                project_id=task.project_id,
                project_name=task.project_name,
                assignee_id=task.assignee_id,
                assignee_name=task.assignee_name,
                delay_probability=prob,
                predicted_delayed=prob >= 0.5,
                risk_level=risk,
                contributing_factors=_compute_contributing_factors(task, feature_importances),
                model_source="ml_model",
                is_synthetic_model=is_synthetic,
                model_version=version,
                disclaimer=disclaimer,
            )
        )

    avg_prob = round(sum(p.delay_probability for p in predictions) / len(predictions), 4)
    return DelayPredictionResponse(
        predictions=predictions,
        summary={
            "total": len(predictions),
            "high_risk": counts["High"],
            "medium_risk": counts["Medium"],
            "low_risk": counts["Low"],
            "avg_probability": avg_prob,
        },
        model_info={
            "model_name": metadata.get("model_name"),
            "model_version": version,
            "is_synthetic": is_synthetic,
            "cv_roc_auc_mean": metadata.get("cv_roc_auc_mean"),
            "metrics": metadata.get("selected_metrics", {}),
            "model_comparison": metadata.get("model_comparison", {}),
            "feature_importances": feature_importances,
            "disclaimer": disclaimer,
        },
    )
