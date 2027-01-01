import {
  analyzeTeamWorkload,
  checkAiServiceHealth,
  fetchModelInfo,
  forecastProject,
  predictDelayRisk,
} from '../services/aiClient.js';
import {
  buildDelayPredictionPayload,
  buildForecastPayload,
  buildLlmContextSnapshot,
  buildWorkloadPayload,
  getAuthorizedProject,
  getAuthorizedWorkspace,
} from '../services/aiFeatureBuilder.js';
import { generateGroundedResponse, isGeminiConfigured } from '../services/geminiService.js';
import {
  predictTaskDurations,
  recommendAssignees,
  recommendPriorities,
} from '../services/aiRecommendations.js';

const sendError = (res, error) => {
  const status = error.status || 500;
  res.status(status).json({
    message: error.message || 'Internal AI integration error',
    code: error.code || undefined,
  });
};

// GET /api/ai/status
export const getAiStatus = async (req, res) => {
  let mlService = { available: false };
  try {
    const health = await checkAiServiceHealth();
    mlService = { available: true, ...health };
  } catch (error) {
    mlService = { available: false, error: error.message };
  }

  res.json({
    mlService,
    llm: {
      provider: 'gemini',
      configured: isGeminiConfigured(),
      model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
      fallbackAvailable: true,
    },
  });
};

// GET /api/ai/model-info
export const getModelInfo = async (req, res) => {
  try {
    const info = await fetchModelInfo();
    res.json(info);
  } catch (error) {
    sendError(res, error);
  }
};

// POST /api/ai/workspace/:workspaceId/delay-predictions
export const getWorkspaceDelayPredictions = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { workspaceId } = req.params;
    const { projectId } = req.body || {};

    const workspace = await getAuthorizedWorkspace(workspaceId, userId);
    const taskFeatures = buildDelayPredictionPayload(workspace.projects, {
      filterProjectId: projectId || null,
    });
    const result = await predictDelayRisk(taskFeatures);
    res.json(result);
  } catch (error) {
    sendError(res, error);
  }
};

// GET /api/ai/workspace/:workspaceId/workload
export const getWorkspaceWorkload = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { workspaceId } = req.params;

    const workspace = await getAuthorizedWorkspace(workspaceId, userId);
    const payload = buildWorkloadPayload(workspace);
    const result = await analyzeTeamWorkload(payload);
    res.json(result);
  } catch (error) {
    sendError(res, error);
  }
};

// GET /api/ai/project/:projectId/forecast
export const getProjectForecast = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { projectId } = req.params;

    const project = await getAuthorizedProject(projectId, userId);
    const workspace = await getAuthorizedWorkspace(project.workspaceId, userId);

    let overloadedIds = new Set();
    try {
      const workload = await analyzeTeamWorkload(buildWorkloadPayload(workspace));
      overloadedIds = new Set(
        (workload.members || [])
          .filter((m) => m.capacity_status === 'Overloaded')
          .map((m) => m.user_id)
      );
    } catch {
      // proceed without overload penalty if workload analysis fails
    }

    const forecastPayload = buildForecastPayload(project, overloadedIds);
    const result = await forecastProject(forecastPayload);
    res.json(result);
  } catch (error) {
    sendError(res, error);
  }
};

// GET /api/ai/workspace/:workspaceId/insights
export const getWorkspaceInsights = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { workspaceId } = req.params;

    const workspace = await getAuthorizedWorkspace(workspaceId, userId);
    const now = new Date();

    const taskFeatures = buildDelayPredictionPayload(workspace.projects, { referenceDate: now });
    const workloadPayload = buildWorkloadPayload(workspace, now);

    const [delayPredictions, workload] = await Promise.all([
      predictDelayRisk(taskFeatures),
      analyzeTeamWorkload(workloadPayload),
    ]);

    const overloadedIds = new Set(
      (workload.members || [])
        .filter((m) => m.capacity_status === 'Overloaded')
        .map((m) => m.user_id)
    );

    const forecasts = await Promise.all(
      (workspace.projects || []).map((project) =>
        forecastProject(buildForecastPayload(project, overloadedIds, now))
      )
    );

    res.json({
      workspaceId: workspace.id,
      workspaceName: workspace.name,
      generatedAt: now.toISOString(),
      delayPredictions,
      workload,
      forecasts,
    });
  } catch (error) {
    sendError(res, error);
  }
};

// POST /api/ai/project/:projectId/summary
export const generateProjectSummary = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { projectId } = req.params;

    const project = await getAuthorizedProject(projectId, userId);
    const workspace = await getAuthorizedWorkspace(project.workspaceId, userId);

    let workload = null;
    let delayPredictions = null;
    let forecast = null;

    try {
      const taskFeatures = buildDelayPredictionPayload(workspace.projects, {
        filterProjectId: project.id,
      });
      [workload, delayPredictions] = await Promise.all([
        analyzeTeamWorkload(buildWorkloadPayload(workspace)),
        predictDelayRisk(taskFeatures),
      ]);
      const overloadedIds = new Set(
        (workload.members || [])
          .filter((m) => m.capacity_status === 'Overloaded')
          .map((m) => m.user_id)
      );
      forecast = await forecastProject(buildForecastPayload(project, overloadedIds));
    } catch {
      // Allow summary generation to proceed with raw authorized Prisma data if ML service is offline
    }

    const context = buildLlmContextSnapshot({
      workspace,
      project,
      workload,
      delayPredictions,
      forecast,
    });

    const summary = await generateGroundedResponse({
      question: `Provide an executive summary, key risks, team workload signals, and recommended next priorities for project "${project.name}".`,
      context,
      mode: 'summary',
    });

    res.json({
      projectId: project.id,
      projectName: project.name,
      generatedAt: new Date().toISOString(),
      ...summary,
    });
  } catch (error) {
    sendError(res, error);
  }
};

// POST /api/ai/assistant
export const askProjectAssistant = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { workspaceId, projectId, question, history } = req.body || {};

    if (!question || typeof question !== 'string' || !question.trim()) {
      return res.status(400).json({ message: 'A non-empty question is required.' });
    }

    const workspace = await getAuthorizedWorkspace(workspaceId, userId);
    const project = projectId
      ? workspace.projects.find((p) => p.id === projectId) || null
      : null;

    if (projectId && !project) {
      return res.status(404).json({ message: 'Project not found in this workspace.' });
    }

    let workload = null;
    let delayPredictions = null;
    let forecast = null;

    try {
      const taskFeatures = buildDelayPredictionPayload(workspace.projects, {
        filterProjectId: project ? project.id : null,
      });
      [workload, delayPredictions] = await Promise.all([
        analyzeTeamWorkload(buildWorkloadPayload(workspace)),
        predictDelayRisk(taskFeatures),
      ]);
      if (project) {
        const overloadedIds = new Set(
          (workload.members || [])
            .filter((m) => m.capacity_status === 'Overloaded')
            .map((m) => m.user_id)
        );
        forecast = await forecastProject(buildForecastPayload(project, overloadedIds));
      }
    } catch {
      // Proceed gracefully with raw authorized Prisma context
    }

    const context = buildLlmContextSnapshot({
      workspace,
      project,
      workload,
      delayPredictions,
      forecast,
    });

    const response = await generateGroundedResponse({
      question: question.trim(),
      context,
      history,
      mode: 'assistant',
    });

    res.json({
      workspaceId: workspace.id,
      projectId: project ? project.id : null,
      generatedAt: new Date().toISOString(),
      ...response,
    });
  } catch (error) {
    sendError(res, error);
  }
};

// POST /api/ai/project/:projectId/recommend-assignees
export const getAssigneeRecommendations = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { projectId } = req.params;
    const { taskType = 'TASK', taskPriority = 'MEDIUM' } = req.body || {};

    const project = await getAuthorizedProject(projectId, userId);
    const workspace = await getAuthorizedWorkspace(project.workspaceId, userId);

    const result = recommendAssignees({ project, workspace, taskType, taskPriority });
    res.json(result);
  } catch (error) {
    sendError(res, error);
  }
};

// POST /api/ai/workspace/:workspaceId/duration-predictions
export const getDurationPredictions = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { workspaceId } = req.params;
    const { projectId } = req.body || {};

    const workspace = await getAuthorizedWorkspace(workspaceId, userId);
    const result = predictTaskDurations(workspace.projects, {
      filterProjectId: projectId || null,
    });
    res.json(result);
  } catch (error) {
    sendError(res, error);
  }
};

// GET /api/ai/workspace/:workspaceId/priority-recommendations
export const getPriorityRecommendations = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { workspaceId } = req.params;

    const workspace = await getAuthorizedWorkspace(workspaceId, userId);
    const result = recommendPriorities(workspace.projects);
    res.json(result);
  } catch (error) {
    sendError(res, error);
  }
};
