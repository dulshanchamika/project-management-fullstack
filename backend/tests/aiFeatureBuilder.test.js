import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test';

const {
  buildDelayPredictionPayload,
  buildWorkloadPayload,
  buildForecastPayload,
  buildLlmContextSnapshot,
} = await import('../services/aiFeatureBuilder.js');

const sampleWorkspace = {
  id: 'ws-1',
  name: 'Core Platform',
  members: [
    { userId: 'u-1', role: 'ADMIN', user: { name: 'Alice', email: 'alice@example.com', image: '' } },
    { userId: 'u-2', role: 'MEMBER', user: { name: 'Bob', email: 'bob@example.com', image: '' } },
  ],
  projects: [
    {
      id: 'p-1',
      name: 'API v2',
      status: 'ACTIVE',
      priority: 'HIGH',
      progress: 50,
      start_date: '2026-11-01T00:00:00Z',
      end_date: '2027-01-15T00:00:00Z',
      members: [{ userId: 'u-1' }, { userId: 'u-2' }],
      tasks: [
        {
          id: 't-1',
          title: 'Build auth',
          projectId: 'p-1',
          status: 'DONE',
          type: 'TASK',
          priority: 'HIGH',
          assigneeId: 'u-1',
          assignee: { name: 'Alice' },
          due_date: '2026-12-10T00:00:00Z',
          createdAt: '2026-11-10T00:00:00Z',
          updatedAt: '2026-12-09T00:00:00Z',
        },
        {
          id: 't-2',
          title: 'Fix rate limiter',
          projectId: 'p-1',
          status: 'IN_PROGRESS',
          type: 'BUG',
          priority: 'HIGH',
          assigneeId: 'u-1',
          assignee: { name: 'Alice' },
          due_date: '2026-12-20T00:00:00Z',
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-15T00:00:00Z',
        },
      ],
    },
  ],
};

const refDate = new Date('2026-12-30T00:00:00Z');

describe('aiFeatureBuilder', () => {
  it('buildDelayPredictionPayload computes assignee stats and overdue days', () => {
    const payload = buildDelayPredictionPayload(sampleWorkspace.projects, { referenceDate: refDate });
    assert.equal(payload.length, 2);

    const active = payload.find((t) => t.task_id === 't-2');
    assert.ok(active);
    assert.equal(active.project_progress, 50);
    assert.equal(active.days_until_due, -10);
    assert.equal(active.assignee_active_tasks, 1);
    assert.equal(active.assignee_high_priority_tasks, 1);
    assert.equal(active.assignee_overdue_tasks, 1);
    assert.equal(active.assignee_historical_completion_rate, 0.5);
    assert.equal(active.assignee_previous_delay_rate, 0);
  });

  it('buildDelayPredictionPayload respects filterProjectId', () => {
    const empty = buildDelayPredictionPayload(sampleWorkspace.projects, {
      referenceDate: refDate,
      filterProjectId: 'non-existent',
    });
    assert.equal(empty.length, 0);
  });

  it('buildWorkloadPayload formats members and tasks with ISO dates', () => {
    const payload = buildWorkloadPayload(sampleWorkspace, refDate);
    assert.equal(payload.members.length, 2);
    assert.equal(payload.tasks.length, 2);
    assert.equal(payload.reference_date, refDate.toISOString());
    assert.equal(payload.tasks[0].project_name, 'API v2');
  });

  it('buildForecastPayload counts overloaded project members accurately', () => {
    const overloaded = new Set(['u-1', 'u-external']);
    const payload = buildForecastPayload(sampleWorkspace.projects[0], overloaded, refDate);
    assert.equal(payload.team_size, 2);
    assert.equal(payload.overloaded_member_count, 1);
    assert.equal(payload.tasks.length, 2);
  });

  it('buildLlmContextSnapshot scopes output and attaches ML risk', () => {
    const snapshot = buildLlmContextSnapshot({
      workspace: sampleWorkspace,
      project: sampleWorkspace.projects[0],
      delayPredictions: {
        predictions: [
          { task_id: 't-2', risk_level: 'High', delay_probability: 0.84, is_synthetic_model: true },
        ],
      },
    });

    assert.equal(snapshot.scopeName, 'Project: API v2');
    assert.equal(snapshot.projects[0].completedCount, 1);
    const t2 = snapshot.projects[0].tasks.find((t) => t.title === 'Fix rate limiter');
    assert.deepEqual(t2.mlRisk, { risk_level: 'High', delay_probability: 0.84, synthetic: true });
  });
});
