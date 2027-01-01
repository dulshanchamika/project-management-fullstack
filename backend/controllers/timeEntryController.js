import prisma from '../configs/prisma.js';
import { emitToWorkspace } from '../configs/socket.js';

const checkTaskAccess = async (taskId, userId) => {
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    include: {
      project: {
        include: {
          members: true,
          workspace: { include: { members: true } },
        },
      },
    },
  });

  if (!task) return { error: { status: 404, message: 'Task not found' } };

  const wsMember = task.project.workspace.members.find((m) => m.userId === userId);
  const isPrivileged = wsMember?.role === 'ADMIN' || wsMember?.role === 'MANAGER';
  const isProjectMember =
    task.project.team_lead === userId || task.project.members.some((m) => m.userId === userId);

  if (!isPrivileged && !isProjectMember) {
    return { error: { status: 403, message: 'You do not have access to this task' } };
  }

  return { task };
};

// GET /api/tasks/:taskId/time-entries
export const getTimeEntries = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { taskId } = req.params;

    const { error } = await checkTaskAccess(taskId, userId);
    if (error) return res.status(error.status).json({ message: error.message });

    const entries = await prisma.timeEntry.findMany({
      where: { taskId },
      include: { user: { select: { id: true, name: true, image: true } } },
      orderBy: { loggedAt: 'desc' },
    });

    const totalMinutes = entries.reduce((sum, e) => sum + e.minutes, 0);
    res.json({ entries, totalMinutes });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};

// POST /api/tasks/:taskId/time-entries
export const createTimeEntry = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { taskId } = req.params;
    const { minutes, note, loggedAt } = req.body;

    const parsedMinutes = Math.round(Number(minutes));
    if (!Number.isFinite(parsedMinutes) || parsedMinutes <= 0 || parsedMinutes > 24 * 60) {
      return res.status(400).json({ message: 'Minutes must be between 1 and 1440' });
    }

    const { task, error } = await checkTaskAccess(taskId, userId);
    if (error) return res.status(error.status).json({ message: error.message });

    const entry = await prisma.timeEntry.create({
      data: {
        taskId,
        userId,
        minutes: parsedMinutes,
        note: (note || '').trim(),
        loggedAt: loggedAt ? new Date(loggedAt) : new Date(),
      },
      include: { user: { select: { id: true, name: true, image: true } } },
    });

    try {
      await prisma.taskActivity.create({
        data: {
          taskId,
          userId,
          action: 'TIME_LOGGED',
          message: `logged ${parsedMinutes} min${entry.note ? ` (${entry.note})` : ''}`,
        },
      });
    } catch (err) {
      console.warn('Failed to record time activity:', err.message);
    }

    emitToWorkspace(task.project.workspaceId, 'time:changed', {
      taskId,
      projectId: task.projectId,
      action: 'created',
      entry,
    });

    res.status(201).json({ entry });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};

// DELETE /api/tasks/:taskId/time-entries/:entryId
export const deleteTimeEntry = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { taskId, entryId } = req.params;

    const { task, error } = await checkTaskAccess(taskId, userId);
    if (error) return res.status(error.status).json({ message: error.message });

    const existing = await prisma.timeEntry.findFirst({
      where: { id: entryId, taskId },
    });
    if (!existing) return res.status(404).json({ message: 'Time entry not found' });

    const isAdmin = task.project.workspace.members.some(
      (m) => m.userId === userId && m.role === 'ADMIN'
    );
    const isTeamLead = task.project.team_lead === userId;

    if (existing.userId !== userId && !isAdmin && !isTeamLead) {
      return res.status(403).json({ message: 'You can only delete your own time entries' });
    }

    await prisma.timeEntry.delete({ where: { id: entryId } });

    emitToWorkspace(task.project.workspaceId, 'time:changed', {
      taskId,
      projectId: task.projectId,
      action: 'deleted',
      entryId,
    });

    res.json({ message: 'Time entry deleted', id: entryId });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};
