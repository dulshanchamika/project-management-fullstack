from fastapi import APIRouter, Depends

from app.models.delay_model import delay_model_registry
from app.schemas import (
    DelayPredictionRequest,
    DelayPredictionResponse,
    ProjectForecastRequest,
    ProjectForecastResponse,
    WorkloadAnalysisRequest,
    WorkloadAnalysisResponse,
)
from app.services.delay_service import predict_task_delays
from app.services.forecast_service import forecast_project_completion
from app.services.workload_service import analyze_workload
from app.utils.security import verify_service_key

router = APIRouter(prefix="/api/v1", dependencies=[Depends(verify_service_key)])


@router.get("/model/info")
def get_model_info():
    """Return active ML model metadata, metrics, comparison table, and disclaimer."""
    return delay_model_registry.get_metadata()


@router.post("/predict/delay", response_model=DelayPredictionResponse)
def predict_delay_endpoint(payload: DelayPredictionRequest):
    return predict_task_delays(payload.tasks)


@router.post("/analyze/workload", response_model=WorkloadAnalysisResponse)
def analyze_workload_endpoint(payload: WorkloadAnalysisRequest):
    return analyze_workload(payload)


@router.post("/forecast/project", response_model=ProjectForecastResponse)
def forecast_project_endpoint(payload: ProjectForecastRequest):
    return forecast_project_completion(payload)
