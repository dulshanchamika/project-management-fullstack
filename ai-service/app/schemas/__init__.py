from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field


TaskStatus = Literal["TODO", "IN_PROGRESS", "DONE"]
TaskType = Literal["TASK", "BUG", "FEATURE", "IMPROVEMENT", "OTHER"]
Priority = Literal["LOW", "MEDIUM", "HIGH"]
RiskLevel = Literal["Low", "Medium", "High"]


class TaskDelayFeaturesInput(BaseModel):
    task_id: str
    title: Optional[str] = None
    project_id: Optional[str] = None
    project_name: Optional[str] = None
    status: TaskStatus = "TODO"
    type: TaskType = "TASK"
    priority: Priority = "MEDIUM"
    due_date_duration_days: float = Field(
        ..., description="Days between task creation and due date"
    )
    days_until_due: float = Field(
        ..., description="Days from reference date until due date (negative if overdue)"
    )
    project_progress: float = Field(..., ge=0, le=100)
    assignee_active_tasks: int = Field(..., ge=0)
    assignee_high_priority_tasks: int = Field(..., ge=0)
    assignee_overdue_tasks: int = Field(..., ge=0)
    assignee_historical_completion_rate: float = Field(0.5, ge=0.0, le=1.0)
    assignee_previous_delay_rate: float = Field(0.2, ge=0.0, le=1.0)
    assignee_id: Optional[str] = None
    assignee_name: Optional[str] = None


class ContributingFactor(BaseModel):
    feature: str
    label: str
    impact: str  # "increases_risk" | "decreases_risk" | "neutral"
    value: Any
    importance: float = Field(..., ge=0.0, le=1.0)


class TaskDelayPrediction(BaseModel):
    task_id: str
    title: Optional[str] = None
    project_id: Optional[str] = None
    project_name: Optional[str] = None
    assignee_id: Optional[str] = None
    assignee_name: Optional[str] = None
    delay_probability: float = Field(..., ge=0.0, le=1.0)
    predicted_delayed: bool
    risk_level: RiskLevel
    contributing_factors: List[ContributingFactor]
    model_source: Literal["ml_model"] = "ml_model"
    is_synthetic_model: bool = True
    model_version: str
    disclaimer: str


class DelayPredictionRequest(BaseModel):
    tasks: List[TaskDelayFeaturesInput]


class DelayPredictionResponse(BaseModel):
    predictions: List[TaskDelayPrediction]
    summary: Dict[str, Any]
    model_info: Dict[str, Any]


# ---------- Workload Analysis Schemas ----------

class WorkloadTaskInput(BaseModel):
    id: str
    title: str
    project_id: str
    project_name: str
    status: TaskStatus
    priority: Priority
    type: TaskType = "TASK"
    assignee_id: str
    due_date: str
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class WorkloadMemberInput(BaseModel):
    user_id: str
    name: str
    email: Optional[str] = None
    image: Optional[str] = None
    role: Optional[str] = "MEMBER"


class WorkloadAnalysisRequest(BaseModel):
    members: List[WorkloadMemberInput]
    tasks: List[WorkloadTaskInput]
    reference_date: Optional[str] = None


class MemberWorkloadResult(BaseModel):
    user_id: str
    name: str
    email: Optional[str] = None
    image: Optional[str] = None
    role: Optional[str] = None
    total_tasks: int
    completed_tasks: int
    active_tasks: int
    todo_tasks: int
    in_progress_tasks: int
    overdue_tasks: int
    high_priority_active: int
    medium_priority_active: int
    low_priority_active: int
    workload_score: float
    capacity_status: Literal["Overloaded", "Optimal", "Available"]
    utilization_pct: float


class ReassignmentSuggestion(BaseModel):
    task_id: str
    task_title: str
    project_name: str
    priority: Priority
    from_user_id: str
    from_user_name: str
    to_user_id: str
    to_user_name: str
    reason: str


class WorkloadAnalysisResponse(BaseModel):
    method: Literal["rule_based_scoring"] = "rule_based_scoring"
    scoring_formula: str
    members: List[MemberWorkloadResult]
    overloaded_members: List[str]
    available_members: List[str]
    pending_distribution: Dict[str, int]
    total_overdue_tasks: int
    reassignment_suggestions: List[ReassignmentSuggestion]
    summary: Dict[str, Any]


# ---------- Project Forecasting Schemas ----------

class ForecastTaskInput(BaseModel):
    id: str
    title: str
    status: TaskStatus
    priority: Priority
    due_date: str
    created_at: str
    updated_at: str
    assignee_id: Optional[str] = None


class ProjectForecastRequest(BaseModel):
    project_id: str
    project_name: str
    project_status: Optional[str] = "ACTIVE"
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    progress: float = Field(0.0, ge=0.0, le=100.0)
    team_size: int = Field(1, ge=0)
    overloaded_member_count: int = Field(0, ge=0)
    tasks: List[ForecastTaskInput]
    reference_date: Optional[str] = None


class CompletionTrendPoint(BaseModel):
    week_label: str
    week_start: str
    completed_count: int
    cumulative_completed: int


class ProjectForecastResponse(BaseModel):
    method: Literal["statistical_baseline"] = "statistical_baseline"
    project_id: str
    project_name: str
    total_tasks: int
    completed_tasks: int
    remaining_tasks: int
    overdue_tasks: int
    completion_percentage: float
    historical_velocity_per_week: float
    estimated_weeks_remaining: Optional[float] = None
    expected_completion_date: Optional[str] = None
    target_end_date: Optional[str] = None
    days_variance_from_target: Optional[int] = None
    delay_risk: RiskLevel
    project_health: Literal["Healthy", "At Risk", "Critical"]
    confidence: Literal["Low", "Medium", "High"]
    completion_trends: List[CompletionTrendPoint]
    insights: List[str]
