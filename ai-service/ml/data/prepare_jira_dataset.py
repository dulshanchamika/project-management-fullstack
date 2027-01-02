"""
Convert the downloaded Hugging Face `ma-pmo/jira-issue-duration` parquet files
into the tabular schema expected by `ml/training/train.py`.
"""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd

DATA_DIR = Path(__file__).resolve().parent
RAW_DIR = DATA_DIR / "raw"
DEFAULT_OUTPUT = DATA_DIR / "jira_tasks_v1.csv"


def map_jira_dataframe(df: pd.DataFrame) -> pd.DataFrame:
    out = pd.DataFrame()

    # Planned duration (days): use explicit estimate if present, else project p80 baseline, else 7d
    est_days = np.clip(df["estimate_hours"].astype(float) / 6.0, 1.0, 120.0)
    p80_days = np.clip(df["project_p80_days"].astype(float), 1.0, 120.0)
    planned_days = np.where(
        (df["has_estimate"] == 1) & (df["estimate_hours"] > 0),
        est_days,
        np.where(df["project_p80_days"] > 0, p80_days, 7.0),
    )

    age_days = np.clip(df["age_days"].astype(float), 0.0, 365.0)
    days_until_due = np.round(planned_days - age_days, 1)

    finished = np.clip(df["project_finished"].astype(float), 0.0, None)
    wip = np.clip(df["project_wip"].astype(float), 0.0, None)
    project_progress = np.round(np.where(finished + wip > 0, (finished / (finished + wip)) * 100.0, 50.0), 1)

    # Assignee/team load proxies from Jira project WIP, assignee presence, and blockers
    has_assignee = df["has_assignee"].astype(float)
    wip_per_dev = np.clip(np.round(wip / 10.0), 0.0, 12.0)
    active_tasks = np.where(has_assignee == 1, np.clip(1.0 + wip_per_dev, 1.0, 15.0), 0.0)
    is_high_pri = df["priority"].astype(float) >= 3.0
    high_pri_tasks = np.where(is_high_pri, np.clip(np.round(active_tasks * 0.45), 1.0, 8.0), np.round(active_tasks * 0.2))
    overdue_tasks = np.where(days_until_due < 0, np.clip(1.0 + df["blocked_by"].astype(float), 1.0, 6.0), np.clip(df["blocked_by"].astype(float), 0.0, 4.0))

    p_med = np.where(df["project_median_days"] > 0, df["project_median_days"].astype(float), 5.0)
    hist_comp_rate = np.round(np.clip(0.92 - (p_med / 120.0), 0.25, 0.95), 3)
    prev_delay_rate = np.round(np.clip((1.0 - hist_comp_rate) * 0.8 + (df["blocked_by"].astype(float) * 0.05), 0.05, 0.85), 3)

    out["due_date_duration_days"] = np.round(planned_days, 1)
    out["days_until_due"] = days_until_due
    out["project_progress"] = project_progress
    out["assignee_active_tasks"] = active_tasks.astype(int)
    out["assignee_high_priority_tasks"] = high_pri_tasks.astype(int)
    out["assignee_overdue_tasks"] = overdue_tasks.astype(int)
    out["assignee_historical_completion_rate"] = hist_comp_rate
    out["assignee_previous_delay_rate"] = prev_delay_rate

    out["priority"] = np.where(df["priority"] >= 3.0, "HIGH", np.where(df["priority"] == 2.0, "MEDIUM", "LOW"))
    out["type"] = np.where(
        df["bug"] == 1.0,
        "BUG",
        np.where(df["feature"] == 1.0, "FEATURE", np.where(df["task"] == 1.0, "TASK", "OTHER")),
    )
    out["status"] = np.where(
        df["in_review"] == 1.0,
        "IN_REVIEW",
        np.where(df["status_changes_before"] >= 1.0, "IN_PROGRESS", "TODO"),
    )

    # Target: delayed if unresolved in 365d window or actual duration exceeded planned SLA
    duration_days = df["duration_days"].astype(float)
    out["is_delayed"] = ((~df["resolved_in_window"].astype(bool)) | (duration_days > planned_days)).astype(int)
    return out


def main() -> None:
    parser = argparse.ArgumentParser(description="Prepare Jira dataset CSV from raw parquet files.")
    parser.add_argument("--max-rows", type=int, default=50000, help="Max rows to sample for fast training.")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--output", type=str, default=str(DEFAULT_OUTPUT))
    args = parser.parse_args()

    train_pq = RAW_DIR / "train.parquet"
    test_pq = RAW_DIR / "test.parquet"
    if not train_pq.exists() or not test_pq.exists():
        raise FileNotFoundError(
            f"Raw parquet files not found in {RAW_DIR}. Download train.parquet and test.parquet first."
        )

    df_raw = pd.concat([pd.read_parquet(train_pq), pd.read_parquet(test_pq)], ignore_index=True)
    mapped = map_jira_dataframe(df_raw)

    if args.max_rows and len(mapped) > args.max_rows:
        mapped = mapped.sample(n=args.max_rows, random_state=args.seed).reset_index(drop=True)

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    mapped.to_csv(output_path, index=False)

    meta = {
        "dataset_name": "jira_tasks_v1",
        "source": "huggingface:ma-pmo/jira-issue-duration",
        "is_synthetic": False,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "total_raw_rows": int(len(df_raw)),
        "n_samples": int(len(mapped)),
        "positive_rate": round(float(mapped["is_delayed"].mean()), 4),
        "seed": args.seed,
    }
    output_path.with_suffix(".meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    print(f"Saved {len(mapped)} rows to {output_path} (positive_rate={meta['positive_rate']})")


if __name__ == "__main__":
    main()
