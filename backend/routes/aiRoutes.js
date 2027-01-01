import express from 'express';
import {
  askProjectAssistant,
  generateProjectSummary,
  getAiStatus,
  getModelInfo,
  getProjectForecast,
  getWorkspaceDelayPredictions,
  getWorkspaceInsights,
  getWorkspaceWorkload,
} from '../controllers/aiController.js';

const aiRouter = express.Router();

aiRouter.get('/status', getAiStatus);
aiRouter.get('/model-info', getModelInfo);
aiRouter.get('/workspace/:workspaceId/insights', getWorkspaceInsights);
aiRouter.post('/workspace/:workspaceId/delay-predictions', getWorkspaceDelayPredictions);
aiRouter.get('/workspace/:workspaceId/workload', getWorkspaceWorkload);
aiRouter.get('/project/:projectId/forecast', getProjectForecast);
aiRouter.post('/project/:projectId/summary', generateProjectSummary);
aiRouter.post('/assistant', askProjectAssistant);

export default aiRouter;
