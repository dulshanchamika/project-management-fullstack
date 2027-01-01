const AI_SERVICE_URL = (process.env.AI_SERVICE_URL || 'http://localhost:8000').replace(/\/+$/, '');
const AI_SERVICE_API_KEY = process.env.AI_SERVICE_API_KEY || '';
const AI_TIMEOUT_MS = Number(process.env.AI_SERVICE_TIMEOUT_MS || 15000);

const buildHeaders = () => {
  const headers = { 'Content-Type': 'application/json' };
  if (AI_SERVICE_API_KEY) {
    headers['X-AI-Service-Key'] = AI_SERVICE_API_KEY;
  }
  return headers;
};

async function requestAiService(path, { method = 'GET', body } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);

  try {
    const response = await fetch(`${AI_SERVICE_URL}${path}`, {
      method,
      headers: buildHeaders(),
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    if (!response.ok) {
      let detail = `AI service returned HTTP ${response.status}`;
      try {
        const errBody = await response.json();
        detail = errBody.detail || errBody.message || detail;
      } catch {
        // ignore JSON parse errors
      }
      const err = new Error(detail);
      err.status = response.status === 401 ? 502 : response.status;
      err.code = 'AI_SERVICE_ERROR';
      throw err;
    }

    return await response.json();
  } catch (error) {
    if (error.name === 'AbortError') {
      const timeoutErr = new Error('AI/ML service request timed out.');
      timeoutErr.status = 504;
      timeoutErr.code = 'AI_SERVICE_TIMEOUT';
      throw timeoutErr;
    }
    if (error.code === 'AI_SERVICE_ERROR') {
      throw error;
    }
    const unavailableErr = new Error(
      `AI/ML service is unavailable at ${AI_SERVICE_URL}. Ensure the Python FastAPI service is running.`
    );
    unavailableErr.status = 503;
    unavailableErr.code = 'AI_SERVICE_UNAVAILABLE';
    throw unavailableErr;
  } finally {
    clearTimeout(timer);
  }
}

export const checkAiServiceHealth = () => requestAiService('/health');
export const fetchModelInfo = () => requestAiService('/api/v1/model/info');
export const predictDelayRisk = (tasks) =>
  requestAiService('/api/v1/predict/delay', { method: 'POST', body: { tasks } });
export const analyzeTeamWorkload = (payload) =>
  requestAiService('/api/v1/analyze/workload', { method: 'POST', body: payload });
export const forecastProject = (payload) =>
  requestAiService('/api/v1/forecast/project', { method: 'POST', body: payload });
