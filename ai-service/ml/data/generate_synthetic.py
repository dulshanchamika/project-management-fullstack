"""
Generate a clearly labelled synthetic task-delay dataset for initial ML development.

IMPORTANT:
This dataset is synthetically generated from domain heuristics because the live
PostgreSQL database may not yet contain sufficient historical completed tasks.
Predictions from models trained on this data MUST be labelled as synthetic-data
estimates and never presented as validated real-world accuracy.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd


BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"


def generate_synthetic_dataset(n_samples: int = 2500, seed: int = 42) -> pd.DataFrame:
    rng = np.random.default_rng(seed)

    priorities = rng.choice(["LOW", "MEDIUM", "HIGH"], size=n_samples, p=[0.25, 0.45, 0.30])
    task_types = rng.choice(
        ["TASK", "BUG", "FEATURE", "IMPROVEMENT", "OTHER"],
        size=n_samples,
        p=[0.35, 0.25, 0.22, 0.13, 0.05],
    )
    statuses = rng.choice(["TODO", "IN_PROGRESS", "DONE"], size=n_samples, p=[0.42, 0.43, 0.15])

    due_date_duration_days = np.clip(rng.gamma(shape=3.0, scale=4.0, size=n_samples), 1.0, 60.0).round(1)
    # Days remaining relative to due date (negative = already past due)
    elapsed_fraction = rng.uniform(0.05, 1.35, size=n_samples)
    days_until_due = (due_date_duration_days * (1.0 - elapsed_fraction)).round(1)

    project_progress = np.clip(rng.normal(loc=50, scale=25, size=n_samples), 0, 100).round(1)

    assignee_active_tasks = np.clip(rng.poisson(lam=5.0, size=n_samples), 0, 18)
    assignee_high_priority_tasks = np.array(
        [rng.integers(0, max(1, min(a, 8)) + 1) if a > 0 else 0 for a in assignee_active_tasks]
    )
    assignee_overdue_tasks = np.array(
        [
            rng.binomial(n=min(a, 6), p=0.22) if a > 0 else 0
            for a in assignee_active_tasks
        ]
    )

    assignee_historical_completion_rate = np.clip(
        rng.beta(a=5.0, b=2.5, size=n_samples), 0.05, 1.0
    ).round(3)
    assignee_previous_delay_rate = np.clip(
        rng.beta(a=2.0, b=5.0, size=n_samples), 0.0, 0.95
    ).round(3)

    # Latent log-odds of delay driven by domain-plausible factors + noise
    priority_effect = np.select(
        [priorities == "HIGH", priorities == "MEDIUM"], [0.45, 0.10], default=-0.25
    )
    type_effect = np.select(
        [task_types == "BUG", task_types == "FEATURE", task_types == "IMPROVEMENT"],
        [0.40, 0.30, 0.05],
        default=-0.10,
    )
    status_effect = np.select(
        [statuses == "DONE", statuses == "TODO"], [-1.6, 0.25], default=0.05
    )

    logit = (
        -1.35
        + priority_effect
        + type_effect
        + status_effect
        + 0.18 * (assignee_active_tasks - 4.0)
        + 0.28 * assignee_high_priority_tasks
        + 0.55 * assignee_overdue_tasks
        - 1.65 * (assignee_historical_completion_rate - 0.65)
        + 2.10 * (assignee_previous_delay_rate - 0.25)
        - 0.015 * (project_progress - 50.0)
        - 0.09 * np.clip(days_until_due, -15, 25)
        + 0.015 * np.maximum(0, due_date_duration_days - 20.0)
        + rng.normal(0.0, 0.75, size=n_samples)
    )

    prob = 1.0 / (1.0 + np.exp(-logit))
    is_delayed = (rng.uniform(0.0, 1.0, size=n_samples) < prob).astype(int)

    df = pd.DataFrame(
        {
            "priority": priorities,
            "type": task_types,
            "status": statuses,
            "due_date_duration_days": due_date_duration_days,
            "days_until_due": days_until_due,
            "project_progress": project_progress,
            "assignee_active_tasks": assignee_active_tasks,
            "assignee_high_priority_tasks": assignee_high_priority_tasks,
            "assignee_overdue_tasks": assignee_overdue_tasks,
            "assignee_historical_completion_rate": assignee_historical_completion_rate,
            "assignee_previous_delay_rate": assignee_previous_delay_rate,
            "is_delayed": is_delayed,
        }
    )
    return df


def main() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    df = generate_synthetic_dataset(n_samples=2500, seed=42)

    csv_path = DATA_DIR / "synthetic_tasks_v1.csv"
    df.to_csv(csv_path, index=False)

    meta = {
        "dataset_name": "synthetic_tasks_v1",
        "is_synthetic": True,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "n_samples": int(len(df)),
        "positive_rate": round(float(df["is_delayed"].mean()), 4),
        "seed": 42,
        "note": (
            "Synthetically generated dataset for initial development and pipeline "
            "validation. Replace with exported historical PostgreSQL task records "
            "once sufficient completed tasks accumulate."
        ),
    }
    meta_path = DATA_DIR / "synthetic_tasks_v1.meta.json"
    meta_path.write_text(json.dumps(meta, indent=2), encoding="utf-8")

    print(f"Generated {len(df)} synthetic rows at {csv_path}")
    print(f"Delayed class ratio: {meta['positive_rate']:.2%}")


if __name__ == "__main__":
    main()
