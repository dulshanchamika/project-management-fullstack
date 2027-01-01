"""Transparent rule-based Intelligent Workload Analysis service."""

from __future__ import annotations

from collections import defaultdict
from typing import Dict, List

from app.schemas import (
    MemberWorkloadResult,
    ReassignmentSuggestion,
    WorkloadAnalysisRequest,
    WorkloadAnalysisResponse,
    WorkloadTaskInput,
)
from app.utils.security import parse_iso_datetime, utc_now

# Transparent scoring weights (documented in API response)
HIGH_PRIORITY_WEIGHT = 3.0
MEDIUM_PRIORITY_WEIGHT = 2.0
LOW_PRIORITY_WEIGHT = 1.0
OVERDUE_PENALTY_WEIGHT = 2.5

# Capacity thresholds on workload_score
OVERLOADED_THRESHOLD = 12.0
AVAILABLE_THRESHOLD = 6.0
OPTIMAL_CAPACITY_BASELINE = 10.0

PRIORITY_RANK = {"LOW": 1, "MEDIUM": 2, "HIGH": 3}


def analyze_workload(req: WorkloadAnalysisRequest) -> WorkloadAnalysisResponse:
    now = parse_iso_datetime(req.reference_date) or utc_now()

    member_tasks: Dict[str, List[WorkloadTaskInput]] = defaultdict(list)
    for t in req.tasks:
        member_tasks[t.assignee_id].append(t)

    # Ensure members present in tasks are still accounted for even if omitted from members list
    members_map = {m.user_id: m for m in req.members}

    results: List[MemberWorkloadResult] = []
    pending_dist: Dict[str, int] = {"TODO": 0, "IN_PROGRESS": 0}
    total_overdue = 0

    for user_id, member in members_map.items():
        assigned = member_tasks.get(user_id, [])
        completed = 0
        todo = 0
        in_progress = 0
        overdue = 0
        high_active = 0
        medium_active = 0
        low_active = 0

        for task in assigned:
            if task.status == "DONE":
                completed += 1
                continue

            if task.status == "TODO":
                todo += 1
                pending_dist["TODO"] += 1
            elif task.status == "IN_PROGRESS":
                in_progress += 1
                pending_dist["IN_PROGRESS"] += 1

            if task.priority == "HIGH":
                high_active += 1
            elif task.priority == "MEDIUM":
                medium_active += 1
            else:
                low_active += 1

            due_dt = parse_iso_datetime(task.due_date)
            if due_dt and due_dt < now:
                overdue += 1
                total_overdue += 1

        active = todo + in_progress
        score = round(
            high_active * HIGH_PRIORITY_WEIGHT
            + medium_active * MEDIUM_PRIORITY_WEIGHT
            + low_active * LOW_PRIORITY_WEIGHT
            + overdue * OVERDUE_PENALTY_WEIGHT,
            2,
        )
        utilization_pct = round(min(200.0, (score / OPTIMAL_CAPACITY_BASELINE) * 100.0), 1)

        if score >= OVERLOADED_THRESHOLD or overdue >= 2:
            capacity_status = "Overloaded"
        elif score <= AVAILABLE_THRESHOLD and overdue == 0:
            capacity_status = "Available"
        else:
            capacity_status = "Optimal"

        results.append(
            MemberWorkloadResult(
                user_id=user_id,
                name=member.name,
                email=member.email,
                image=member.image,
                role=member.role,
                total_tasks=len(assigned),
                completed_tasks=completed,
                active_tasks=active,
                todo_tasks=todo,
                in_progress_tasks=in_progress,
                overdue_tasks=overdue,
                high_priority_active=high_active,
                medium_priority_active=medium_active,
                low_priority_active=low_active,
                workload_score=score,
                capacity_status=capacity_status,
                utilization_pct=utilization_pct,
            )
        )

    results.sort(key=lambda r: r.workload_score, reverse=True)

    overloaded = [r for r in results if r.capacity_status == "Overloaded"]
    available = sorted(
        [r for r in results if r.capacity_status == "Available"],
        key=lambda r: r.workload_score,
    )

    suggestions: List[ReassignmentSuggestion] = []
    if overloaded and available:
        # Suggest moving TODO non-completed tasks from overloaded members to the least-loaded members
        # Use a mutable copy of scores to balance suggestions evenly
        simulated_scores = {m.user_id: m.workload_score for m in available}

        for heavy in overloaded:
            candidates = [
                t
                for t in member_tasks.get(heavy.user_id, [])
                if t.status == "TODO"
            ]
            # Prioritize moving medium/low tasks first to avoid context-switch risk on urgent bugs
            candidates.sort(key=lambda t: (PRIORITY_RANK.get(t.priority, 2), t.due_date))

            for task in candidates[:2]:
                target = min(available, key=lambda m: simulated_scores[m.user_id])
                if target.user_id == heavy.user_id:
                    continue
                if simulated_scores[target.user_id] >= heavy.workload_score - 2.0:
                    continue

                task_weight = (
                    HIGH_PRIORITY_WEIGHT
                    if task.priority == "HIGH"
                    else MEDIUM_PRIORITY_WEIGHT
                    if task.priority == "MEDIUM"
                    else LOW_PRIORITY_WEIGHT
                )
                suggestions.append(
                    ReassignmentSuggestion(
                        task_id=task.id,
                        task_title=task.title,
                        project_name=task.project_name,
                        priority=task.priority,
                        from_user_id=heavy.user_id,
                        from_user_name=heavy.name,
                        to_user_id=target.user_id,
                        to_user_name=target.name,
                        reason=(
                            f"{heavy.name} is overloaded (score {heavy.workload_score}, "
                            f"{heavy.overdue_tasks} overdue) while {target.name} has available "
                            f"capacity (score {simulated_scores[target.user_id]:.1f})."
                        ),
                    )
                )
                simulated_scores[target.user_id] += task_weight

    avg_score = (
        round(sum(r.workload_score for r in results) / len(results), 2) if results else 0.0
    )
    return WorkloadAnalysisResponse(
        method="rule_based_scoring",
        scoring_formula=(
            "score = 3*high_active + 2*medium_active + 1*low_active + 2.5*overdue "
            "(Overloaded >= 12 or >= 2 overdue; Available <= 6 and 0 overdue)"
        ),
        members=results,
        overloaded_members=[r.name for r in overloaded],
        available_members=[r.name for r in available],
        pending_distribution=pending_dist,
        total_overdue_tasks=total_overdue,
        reassignment_suggestions=suggestions,
        summary={
            "total_members": len(results),
            "overloaded_count": len(overloaded),
            "optimal_count": sum(1 for r in results if r.capacity_status == "Optimal"),
            "available_count": len(available),
            "avg_workload_score": avg_score,
            "total_active_tasks": sum(r.active_tasks for r in results),
            "total_overdue_tasks": total_overdue,
        },
    )
