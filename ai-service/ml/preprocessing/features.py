"""Shared feature definitions and leakage-safe sklearn preprocessing."""

from __future__ import annotations

from typing import Dict, List

from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler


NUMERIC_FEATURES: List[str] = [
    "due_date_duration_days",
    "days_until_due",
    "project_progress",
    "assignee_active_tasks",
    "assignee_high_priority_tasks",
    "assignee_overdue_tasks",
    "assignee_historical_completion_rate",
    "assignee_previous_delay_rate",
]

CATEGORICAL_FEATURES: List[str] = [
    "priority",
    "type",
    "status",
]

ALL_FEATURES: List[str] = NUMERIC_FEATURES + CATEGORICAL_FEATURES
TARGET_COLUMN = "is_delayed"

FEATURE_LABELS: Dict[str, str] = {
    "due_date_duration_days": "Planned duration (days)",
    "days_until_due": "Days until due date",
    "project_progress": "Project progress (%)",
    "assignee_active_tasks": "Assignee active tasks",
    "assignee_high_priority_tasks": "Assignee high-priority load",
    "assignee_overdue_tasks": "Assignee overdue tasks",
    "assignee_historical_completion_rate": "Assignee completion rate",
    "assignee_previous_delay_rate": "Assignee historical delay rate",
    "priority": "Task priority",
    "type": "Task type",
    "status": "Task status",
}


def build_preprocessor() -> ColumnTransformer:
    numeric_pipeline = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
        ]
    )

    categorical_pipeline = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="most_frequent")),
            ("encoder", OneHotEncoder(handle_unknown="ignore", sparse_output=False)),
        ]
    )

    return ColumnTransformer(
        transformers=[
            ("num", numeric_pipeline, NUMERIC_FEATURES),
            ("cat", categorical_pipeline, CATEGORICAL_FEATURES),
        ],
        remainder="drop",
    )
