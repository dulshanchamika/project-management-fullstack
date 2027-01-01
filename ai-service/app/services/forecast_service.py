"""Statistical baseline Project Completion Forecasting service."""

from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional

from app.schemas import (
    CompletionTrendPoint,
    ProjectForecastRequest,
    ProjectForecastResponse,
    RiskLevel,
)
from app.utils.security import parse_iso_datetime, utc_now


def _week_start(dt: datetime) -> datetime:
    monday = dt - timedelta(days=dt.weekday())
    return datetime(monday.year, monday.month, monday.day, tzinfo=timezone.utc)


def forecast_project_completion(req: ProjectForecastRequest) -> ProjectForecastResponse:
    now = parse_iso_datetime(req.reference_date) or utc_now()
    total_tasks = len(req.tasks)
    completed_tasks_list = [t for t in req.tasks if t.status == "DONE"]
    remaining_tasks_list = [t for t in req.tasks if t.status != "DONE"]

    completed_count = len(completed_tasks_list)
    remaining_count = len(remaining_tasks_list)
    overdue_count = sum(
        1
        for t in remaining_tasks_list
        if (due_dt := parse_iso_datetime(t.due_date)) is not None and due_dt < now
    )

    completion_pct = round((completed_count / total_tasks) * 100.0, 1) if total_tasks > 0 else round(req.progress, 1)

    # Build weekly completion trend over the last 6 weeks (inferred from updatedAt since schema lacks completedAt)
    current_wk = _week_start(now)
    week_buckets: Dict[datetime, int] = defaultdict(int)
    for i in range(5, -1, -1):
        week_buckets[current_wk - timedelta(weeks=i)] = 0

    completion_dates: List[datetime] = []
    for t in completed_tasks_list:
        done_dt = parse_iso_datetime(t.updated_at) or parse_iso_datetime(t.created_at)
        if done_dt:
            completion_dates.append(done_dt)
            wk = _week_start(done_dt)
            if wk in week_buckets:
                week_buckets[wk] += 1

    trends: List[CompletionTrendPoint] = []
    prior_completed = sum(1 for d in completion_dates if _week_start(d) < min(week_buckets.keys()))
    cumulative = prior_completed
    for wk_dt in sorted(week_buckets.keys()):
        cnt = week_buckets[wk_dt]
        cumulative += cnt
        trends.append(
            CompletionTrendPoint(
                week_label=wk_dt.strftime("%b %d"),
                week_start=wk_dt.date().isoformat(),
                completed_count=cnt,
                cumulative_completed=cumulative,
            )
        )

    # Compute historical velocity (tasks/week)
    recent_completed_4wk = sum(
        1 for d in completion_dates if (now - d).total_seconds() <= 28 * 86400
    )
    if recent_completed_4wk > 0:
        velocity_per_week = round(recent_completed_4wk / 4.0, 2)
        confidence = "High" if recent_completed_4wk >= 8 else "Medium"
    elif completed_count > 0:
        start_dt = parse_iso_datetime(req.start_date) or min(
            (parse_iso_datetime(t.created_at) or now for t in req.tasks),
            default=now - timedelta(weeks=2),
        )
        elapsed_weeks = max(1.0, (now - start_dt).total_seconds() / (7 * 86400))
        velocity_per_week = round(completed_count / elapsed_weeks, 2)
        confidence = "Medium" if completed_count >= 5 else "Low"
    else:
        # Conservative baseline fallback when no tasks are completed yet
        velocity_per_week = round(max(1.0, req.team_size * 0.75), 2)
        confidence = "Low"

    # Workload adjustment factor: overloaded teams slow effective throughput slightly
    workload_factor = 1.0
    if req.team_size > 0 and req.overloaded_member_count > 0:
        overload_ratio = req.overloaded_member_count / max(1, req.team_size)
        workload_factor = max(0.65, 1.0 - 0.25 * overload_ratio)

    effective_velocity = max(0.25, velocity_per_week * workload_factor)

    estimated_weeks_remaining: Optional[float]
    expected_completion_date: Optional[str]
    if total_tasks == 0:
        estimated_weeks_remaining = 0.0
        expected_completion_date = now.date().isoformat()
    elif remaining_count == 0:
        estimated_weeks_remaining = 0.0
        expected_completion_date = now.date().isoformat()
    else:
        estimated_weeks_remaining = round(remaining_count / effective_velocity, 1)
        expected_dt = now + timedelta(days=estimated_weeks_remaining * 7)
        expected_completion_date = expected_dt.date().isoformat()

    target_dt = parse_iso_datetime(req.end_date)
    target_end_date = target_dt.date().isoformat() if target_dt else None
    days_variance: Optional[int] = None
    if target_dt and expected_completion_date:
        exp_dt = parse_iso_datetime(expected_completion_date)
        if exp_dt:
            days_variance = int((exp_dt - target_dt).days)

    # Determine delay risk & project health transparently
    overdue_ratio = overdue_count / max(1, remaining_count) if remaining_count > 0 else 0.0
    if req.project_status == "COMPLETED" or (total_tasks > 0 and remaining_count == 0):
        delay_risk: RiskLevel = "Low"
        project_health = "Healthy"
    elif (days_variance is not None and days_variance > 10) or overdue_ratio >= 0.4 or overdue_count >= 4:
        delay_risk = "High"
        project_health = "Critical"
    elif (days_variance is not None and days_variance > 2) or overdue_ratio >= 0.2 or overdue_count >= 2 or req.overloaded_member_count >= 2:
        delay_risk = "Medium"
        project_health = "At Risk"
    else:
        delay_risk = "Low"
        project_health = "Healthy"

    insights: List[str] = []
    if total_tasks == 0:
        insights.append("No tasks created yet; add tasks to generate a meaningful completion forecast.")
    elif remaining_count == 0:
        insights.append("All tasks are completed. Consider marking the project as COMPLETED.")
    else:
        insights.append(
            f"At an effective pace of {effective_velocity:.2f} tasks/week, {remaining_count} remaining "
            f"task(s) are projected to finish around {expected_completion_date}."
        )
        if overdue_count > 0:
            insights.append(f"{overdue_count} active task(s) are currently overdue.")
        if days_variance is not None:
            if days_variance > 0:
                insights.append(f"Forecast trails target end date by approximately {days_variance} day(s).")
            elif days_variance < 0:
                insights.append(f"Forecast is roughly {abs(days_variance)} day(s) ahead of target end date.")
        if req.overloaded_member_count > 0:
            insights.append(
                f"{req.overloaded_member_count} team member(s) are overloaded, reducing effective velocity by "
                f"{int((1 - workload_factor) * 100)}%."
            )
        if confidence == "Low":
            insights.append(
                "Low forecast confidence due to limited completed task history (statistical baseline estimate)."
            )

    return ProjectForecastResponse(
        method="statistical_baseline",
        project_id=req.project_id,
        project_name=req.project_name,
        total_tasks=total_tasks,
        completed_tasks=completed_count,
        remaining_tasks=remaining_count,
        overdue_tasks=overdue_count,
        completion_percentage=completion_pct,
        historical_velocity_per_week=velocity_per_week,
        estimated_weeks_remaining=estimated_weeks_remaining,
        expected_completion_date=expected_completion_date,
        target_end_date=target_end_date,
        days_variance_from_target=days_variance,
        delay_risk=delay_risk,
        project_health=project_health,
        confidence=confidence,
        completion_trends=trends,
        insights=insights,
    )
