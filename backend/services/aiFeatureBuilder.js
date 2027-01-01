import prisma from '../configs/prisma.js';

const MS_PER_DAY = 86400 * 1000;

export async function getAuthorizedWorkspace(workspaceId, userId) {
  if (!workspaceId) {
    const err = new Error('workspaceId is required');
    err.status = 400;
    throw err;
  }

  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    include: {
      members: { include: { user: true } },
      projects: {
        include: {
          members: { include: { user: true } },
          tasks: {
            include: {
              assignee: true,
              subtasks: true,
              assignees: true,
              dependencies: true,
            },
          },
        },
      },
    },
  });

  if (!workspace) {
    const err = new Error('Workspace not found');
    err.status = 404;
    throw err;
  }

  const membership = workspace.members.find((m) => m.userId === userId);
  if (!membership) {
    const err = new Error('You do not have access to this workspace');
    err.status = 403;
    throw err;
  }

  const isPrivileged = membership.role === 'ADMIN' || membership.role === 'MANAGER';
  if (!isPrivileged) {
    return {
      ...workspace,
      projects: workspace.projects.filter(
        (p) => p.team_lead === userId || p.members.some((pm) => pm.userId === userId)
      ),
    };
  }

  return workspace;
}

export async function getAuthorizedProject(projectId, userId) {
  if (!projectId) {
    const err = new Error('projectId is required');
    err.status = 400;
    throw err;
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: {
      workspace: {
        include: {
          members: { include: { user: true } },
        },
      },
      members: { include: { user: true } },
      tasks: {
        include: {
          assignee: true,
          subtasks: true,
          assignees: true,
          dependencies: true,
        },
      },
    },
  });

  if (!project) {
    const err = new Error('Project not found');
    err.status = 404;
    throw err;
  }

  const membership = project.workspace.members.find((m) => m.userId === userId);
  if (!membership) {
    const err = new Error('You do not have access to this project');
    err.status = 403;
    throw err;
  }

  const isPrivileged = membership.role === 'ADMIN' || membership.role === 'MANAGER';
  const isProjectMember = project.team_lead === userId || project.members.some((pm) => pm.userId === userId);
  if (!isPrivileged && !isProjectMember) {
    const err = new Error('You do not have access to this project');
    err.status = 403;
    throw err;
  }

  return project;
}

export function buildDelayPredictionPayload(projects, { referenceDate = new Date(), filterProjectId = null } = {}) {
  const allTasks = projects.flatMap((p) =>
    (p.tasks || []).map((t) => ({ ...t, _project: p }))
  );

  // Per-assignee historical stats across authorized workspace tasks
  const statsByAssignee = new Map();
  for (const t of allTasks) {
    const id = t.assigneeId;
    if (!statsByAssignee.has(id)) {
      statsByAssignee.set(id, {
        total: 0,
        completed: 0,
        active: 0,
        highPriorityActive: 0,
        overdueActive: 0,
        delayedCompleted: 0,
      });
    }
    const s = statsByAssignee.get(id);
    s.total += 1;

    const due = new Date(t.due_date);
    if (t.status === 'DONE') {
      s.completed += 1;
      const completedTimestamp = t.completedAt || t.updatedAt;
      if (new Date(completedTimestamp) > due) {
        s.delayedCompleted += 1;
      }
    } else {
      s.active += 1;
      if (t.priority === 'HIGH') s.highPriorityActive += 1;
      if (due < referenceDate) s.overdueActive += 1;
    }
  }

  const targetTasks = filterProjectId
    ? allTasks.filter((t) => t.projectId === filterProjectId)
    : allTasks;

  return targetTasks.map((t) => {
    const proj = t._project;
    const totalInProj = proj.tasks?.length || 0;
    const doneInProj = proj.tasks?.filter((pt) => pt.status === 'DONE').length || 0;
    const computedProgress =
      totalInProj > 0 ? Math.round((doneInProj / totalInProj) * 100) : Number(proj.progress || 0);

    const createdAt = new Date(t.createdAt);
    const dueDate = new Date(t.due_date);
    const dueDurationDays = Math.max(1, Number(((dueDate - createdAt) / MS_PER_DAY).toFixed(1)));
    const daysUntilDue = Number(((dueDate - referenceDate) / MS_PER_DAY).toFixed(1));

    const st = statsByAssignee.get(t.assigneeId) || {
      total: 0,
      completed: 0,
      active: 0,
      highPriorityActive: 0,
      overdueActive: 0,
      delayedCompleted: 0,
    };

    const historicalCompletionRate =
      st.total > 0 ? Number((st.completed / st.total).toFixed(3)) : 0.5;
    const previousDelayRate =
      st.completed > 0
        ? Number((st.delayedCompleted / st.completed).toFixed(3))
        : st.active > 0
        ? Number((st.overdueActive / st.active).toFixed(3))
        : 0.2;

    return {
      task_id: t.id,
      title: t.title,
      project_id: proj.id,
      project_name: proj.name,
      status: t.status,
      type: t.type,
      priority: t.priority,
      due_date_duration_days: dueDurationDays,
      days_until_due: daysUntilDue,
      project_progress: computedProgress,
      assignee_active_tasks: st.active,
      assignee_high_priority_tasks: st.highPriorityActive,
      assignee_overdue_tasks: st.overdueActive,
      assignee_historical_completion_rate: historicalCompletionRate,
      assignee_previous_delay_rate: previousDelayRate,
      assignee_id: t.assigneeId,
      assignee_name: t.assignee?.name || 'Unknown',
    };
  });
}

export function buildWorkloadPayload(workspace, referenceDate = new Date()) {
  const members = (workspace.members || []).map((m) => ({
    user_id: m.userId,
    name: m.user?.name || m.user?.email || 'Unknown',
    email: m.user?.email || '',
    image: m.user?.image || '',
    role: m.role,
  }));

  const tasks = (workspace.projects || []).flatMap((p) =>
    (p.tasks || []).map((t) => ({
      id: t.id,
      title: t.title,
      project_id: p.id,
      project_name: p.name,
      status: t.status,
      priority: t.priority,
      type: t.type,
      assignee_id: t.assigneeId,
      due_date: new Date(t.due_date).toISOString(),
      created_at: new Date(t.createdAt).toISOString(),
      updated_at: new Date(t.updatedAt).toISOString(),
    }))
  );

  return {
    members,
    tasks,
    reference_date: referenceDate.toISOString(),
  };
}

export function buildForecastPayload(project, overloadedMemberIds = new Set(), referenceDate = new Date()) {
  const memberIds = new Set((project.members || []).map((m) => m.userId));
  const overloadedInProject = [...overloadedMemberIds].filter((id) => memberIds.has(id)).length;

  return {
    project_id: project.id,
    project_name: project.name,
    project_status: project.status,
    start_date: project.start_date ? new Date(project.start_date).toISOString() : null,
    end_date: project.end_date ? new Date(project.end_date).toISOString() : null,
    progress: Number(project.progress || 0),
    team_size: memberIds.size || 1,
    overloaded_member_count: overloadedInProject,
    reference_date: referenceDate.toISOString(),
    tasks: (project.tasks || []).map((t) => ({
      id: t.id,
      title: t.title,
      status: t.status,
      priority: t.priority,
      due_date: new Date(t.due_date).toISOString(),
      created_at: new Date(t.createdAt).toISOString(),
      updated_at: new Date(t.updatedAt).toISOString(),
      assignee_id: t.assigneeId,
    })),
  };
}

export function buildLlmContextSnapshot({ workspace, project = null, workload = null, delayPredictions = null, forecast = null }) {
  const scopedProjects = project ? [project] : workspace.projects || [];
  const riskByTaskId = new Map();
  if (delayPredictions?.predictions) {
    for (const p of delayPredictions.predictions) {
      riskByTaskId.set(p.task_id, {
        risk_level: p.risk_level,
        delay_probability: p.delay_probability,
        synthetic: p.is_synthetic_model,
      });
    }
  }

  return {
    scopeName: project ? `Project: ${project.name}` : `Workspace: ${workspace.name}`,
    generatedAt: new Date().toISOString(),
    projects: scopedProjects.map((p) => {
      const tasks = p.tasks || [];
      return {
        id: p.id,
        name: p.name,
        status: p.status,
        priority: p.priority,
        progress: p.progress,
        start_date: p.start_date ? new Date(p.start_date).toISOString().slice(0, 10) : null,
        end_date: p.end_date ? new Date(p.end_date).toISOString().slice(0, 10) : null,
        taskCount: tasks.length,
        completedCount: tasks.filter((t) => t.status === 'DONE').length,
        tasks: tasks.slice(0, 60).map((t) => ({
          title: t.title,
          status: t.status,
          priority: t.priority,
          type: t.type,
          due_date: new Date(t.due_date).toISOString().slice(0, 10),
          assigneeName: t.assignee?.name || 'Unassigned',
          mlRisk: riskByTaskId.get(t.id) || undefined,
        })),
      };
    }),
    workloadSummary: workload
      ? {
          overloaded: workload.overloaded_members,
          available: workload.available_members,
          totalOverdue: workload.total_overdue_tasks,
          reassignmentSuggestions: workload.reassignment_suggestions?.slice(0, 5),
        }
      : undefined,
    forecast: forecast
      ? {
          expectedCompletionDate: forecast.expected_completion_date,
          targetEndDate: forecast.target_end_date,
          delayRisk: forecast.delay_risk,
          projectHealth: forecast.project_health,
          velocityPerWeek: forecast.historical_velocity_per_week,
          confidence: forecast.confidence,
        }
      : undefined,
  };
}
