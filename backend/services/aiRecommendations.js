const MS_PER_DAY = 86400 * 1000;

const BASE_DURATION_DAYS = {
  BUG: 2.0,
  TASK: 2.5,
  IMPROVEMENT: 3.0,
  FEATURE: 4.5,
  OTHER: 2.0,
};

const PRIORITY_MULTIPLIER = {
  LOW: 0.85,
  MEDIUM: 1.0,
  HIGH: 1.25,
};

/**
 * Recommend the best project members for a task based on workload,
 * overdue load, historical completion rate, and role match.
 */
export function recommendAssignees({ project, workspace, taskType = 'TASK', taskPriority = 'MEDIUM' }) {
  const allTasks = (workspace?.projects || []).flatMap((p) => p.tasks || []);
  const projectMembers = project?.members || [];

  const desiredRoleByType = {
    BUG: ['DEVELOPER', 'TESTER'],
    FEATURE: ['DEVELOPER', 'DESIGNER'],
    IMPROVEMENT: ['DEVELOPER', 'DESIGNER'],
    TASK: ['DEVELOPER', 'MEMBER', 'DESIGNER', 'TESTER'],
    OTHER: ['MEMBER', 'DEVELOPER'],
  };
  const preferredRoles = desiredRoleByType[taskType] || ['MEMBER'];

  const ranked = projectMembers.map((pm) => {
    const userId = pm.userId;
    const assigned = allTasks.filter(
      (t) => t.assigneeId === userId || (t.assignees || []).some((a) => a.userId === userId)
    );
    const completed = assigned.filter((t) => t.status === 'DONE');
    const active = assigned.filter((t) => t.status !== 'DONE');
    const overdue = active.filter((t) => new Date(t.due_date) < new Date());
    const highActive = active.filter((t) => t.priority === 'HIGH');

    const completionRate = assigned.length > 0 ? completed.length / assigned.length : 0.7;
    const roleBonus = preferredRoles.includes(pm.role) ? 15 : 0;

    // Higher score = better recommendation (0..100)
    let score = 70 + roleBonus + Math.round(completionRate * 20);
    score -= active.length * 6;
    score -= overdue.length * 12;
    if (taskPriority === 'HIGH') {
      score -= highActive.length * 5;
    }
    score = Math.max(5, Math.min(100, score));

    const reasons = [];
    if (roleBonus > 0) reasons.push(`Matches ${pm.role} role for ${taskType}`);
    if (active.length <= 2) reasons.push(`Light workload (${active.length} active)`);
    else if (active.length >= 6) reasons.push(`Heavy workload (${active.length} active)`);
    if (overdue.length > 0) reasons.push(`${overdue.length} overdue task${overdue.length > 1 ? 's' : ''}`);
    if (assigned.length > 0) reasons.push(`${Math.round(completionRate * 100)}% completion rate`);

    return {
      user_id: userId,
      name: pm.user?.name || pm.user?.email || 'Unknown',
      email: pm.user?.email || '',
      image: pm.user?.image || '',
      project_role: pm.role || 'MEMBER',
      active_tasks: active.length,
      overdue_tasks: overdue.length,
      completion_rate: Number(completionRate.toFixed(2)),
      score,
      reasons,
    };
  });

  ranked.sort((a, b) => b.score - a.score);
  return {
    project_id: project?.id,
    project_name: project?.name,
    task_type: taskType,
    task_priority: taskPriority,
    recommendations: ranked,
  };
}

/**
 * Predict expected duration (in days & hours) for open tasks using
 * historical completed task averages + type/priority/subtask adjustments.
 */
export function predictTaskDurations(projects, { filterProjectId = null } = {}) {
  const allTasks = (projects || []).flatMap((p) =>
    (p.tasks || []).map((t) => ({ ...t, _projectName: p.name }))
  );

  // Learn historical average per task type from completed tasks
  const historicalByType = new Map();
  for (const t of allTasks) {
    if (t.status !== 'DONE' || !t.completedAt || !t.createdAt) continue;
    const days = (new Date(t.completedAt) - new Date(t.createdAt)) / MS_PER_DAY;
    if (days > 0 && days < 120) {
      if (!historicalByType.has(t.type)) historicalByType.set(t.type, []);
      historicalByType.get(t.type).push(days);
    }
  }

  const targetTasks = allTasks.filter(
    (t) => t.status !== 'DONE' && (!filterProjectId || t.projectId === filterProjectId)
  );

  const predictions = targetTasks.map((t) => {
    const hist = historicalByType.get(t.type) || [];
    const base =
      hist.length > 0
        ? hist.reduce((s, v) => s + v, 0) / hist.length
        : BASE_DURATION_DAYS[t.type] || 2.5;
    const priorityMult = PRIORITY_MULTIPLIER[t.priority] || 1.0;
    const subtaskCount = (t.subtasks || []).length;
    const subtaskAdj = subtaskCount * 0.35;

    const predictedDays = Number(Math.max(0.5, base * priorityMult + subtaskAdj).toFixed(1));
    const confidence = hist.length >= 5 ? 'High' : hist.length >= 2 ? 'Medium' : 'Baseline';

    return {
      task_id: t.id,
      title: t.title,
      project_id: t.projectId,
      project_name: t._projectName,
      type: t.type,
      priority: t.priority,
      subtask_count: subtaskCount,
      predicted_days: predictedDays,
      predicted_hours: Math.round(predictedDays * 6),
      historical_samples: hist.length,
      confidence,
    };
  });

  return { predictions };
}

/**
 * Identify tasks that need immediate priority attention based on
 * deadline proximity, overdue status, blocking dependents, and current priority.
 */
export function recommendPriorities(projects, { referenceDate = new Date() } = {}) {
  const allTasks = (projects || []).flatMap((p) =>
    (p.tasks || []).map((t) => ({ ...t, _projectName: p.name }))
  );

  // Count how many open tasks each task blocks
  const blocksCount = new Map();
  for (const t of allTasks) {
    if (t.status === 'DONE') continue;
    for (const dep of t.dependencies || []) {
      const targetId = dep.dependsOnTaskId;
      blocksCount.set(targetId, (blocksCount.get(targetId) || 0) + 1);
    }
  }

  const recommendations = allTasks
    .filter((t) => t.status !== 'DONE')
    .map((t) => {
      const daysUntilDue = Number(((new Date(t.due_date) - referenceDate) / MS_PER_DAY).toFixed(1));
      const blocking = blocksCount.get(t.id) || 0;
      const reasons = [];
      let urgency = 0;

      if (daysUntilDue < 0) {
        urgency += 55;
        reasons.push(`Overdue by ${Math.abs(Math.round(daysUntilDue))} day(s)`);
      } else if (daysUntilDue <= 2) {
        urgency += 40;
        reasons.push(`Due in ${Math.max(0, Math.round(daysUntilDue))} day(s)`);
      } else if (daysUntilDue <= 5) {
        urgency += 20;
        reasons.push(`Due soon (${Math.round(daysUntilDue)} days)`);
      }

      if (blocking > 0) {
        urgency += blocking * 18;
        reasons.push(`Blocks ${blocking} other task${blocking > 1 ? 's' : ''}`);
      }

      if (t.type === 'BUG') {
        urgency += 15;
        reasons.push('Bug fix');
      }

      if (t.status === 'IN_REVIEW' || t.status === 'TESTING') {
        urgency += 10;
        reasons.push(`Waiting in ${t.status.replace('_', ' ')}`);
      }

      const recommendedPriority =
        urgency >= 45 ? 'HIGH' : urgency >= 20 ? 'MEDIUM' : 'LOW';
      const needsBump =
        (recommendedPriority === 'HIGH' && t.priority !== 'HIGH') ||
        (recommendedPriority === 'MEDIUM' && t.priority === 'LOW');

      return {
        task_id: t.id,
        title: t.title,
        project_id: t.projectId,
        project_name: t._projectName,
        current_priority: t.priority,
        recommended_priority: recommendedPriority,
        urgency_score: Math.min(100, urgency),
        days_until_due: daysUntilDue,
        blocking_count: blocking,
        needs_upgrade: needsBump,
        reasons,
      };
    })
    .filter((r) => r.needs_upgrade || r.urgency_score >= 35)
    .sort((a, b) => b.urgency_score - a.urgency_score)
    .slice(0, 15);

  return { recommendations };
}
