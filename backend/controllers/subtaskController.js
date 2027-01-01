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

  if (!task) {
    return { error: { status: 404, message: 'Task not found' } };
  }

  const isWorkspaceAdmin = task.project.workspace.members.some(
    (m) => m.userId === userId && m.role === 'ADMIN'
  );
  const isProjectMember = task.project.members.some((m) => m.userId === userId);
  const isTeamLead = task.project.team_lead === userId;

  if (!isWorkspaceAdmin && !isProjectMember && !isTeamLead) {
    return { error: { status: 403, message: 'You do not have access to this task' } };
  }

  return { task };
};

// GET /api/tasks/:taskId/subtasks
export const getSubtasks = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { taskId } = req.params;

    const { error } = await checkTaskAccess(taskId, userId);
    if (error) return res.status(error.status).json({ message: error.message });

    const subtasks = await prisma.subtask.findMany({
      where: { taskId },
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
    });

    res.json({ subtasks });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};

// POST /api/tasks/:taskId/subtasks
export const createSubtask = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { taskId } = req.params;
    const { title } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ message: 'Subtask title is required' });
    }

    const { task, error } = await checkTaskAccess(taskId, userId);
    if (error) return res.status(error.status).json({ message: error.message });

    const count = await prisma.subtask.count({ where: { taskId } });

    const subtask = await prisma.subtask.create({
      data: {
        taskId,
        title: title.trim(),
        order: count,
      },
    });

    try {
      await prisma.taskActivity.create({
        data: {
          taskId,
          userId,
          action: 'SUBTASK_ADDED',
          message: `added subtask "${subtask.title}"`,
        },
      });
    } catch (err) {
      console.warn('Failed to record subtask activity:', err.message);
    }

    emitToWorkspace(task.project.workspaceId, 'subtask:changed', {
      taskId,
      projectId: task.projectId,
      action: 'created',
      subtask,
    });

    res.status(201).json({ subtask });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};

// PATCH /api/tasks/:taskId/subtasks/:subtaskId
export const updateSubtask = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { taskId, subtaskId } = req.params;
    const { title, completed } = req.body;

    const { task, error } = await checkTaskAccess(taskId, userId);
    if (error) return res.status(error.status).json({ message: error.message });

    const existing = await prisma.subtask.findFirst({
      where: { id: subtaskId, taskId },
    });
    if (!existing) {
      return res.status(404).json({ message: 'Subtask not found' });
    }

    const updateData = {};
    if (title !== undefined && title.trim()) updateData.title = title.trim();
    if (completed !== undefined) updateData.completed = Boolean(completed);

    const subtask = await prisma.subtask.update({
      where: { id: subtaskId },
      data: updateData,
    });

    if (completed !== undefined && completed !== existing.completed) {
      try {
        await prisma.taskActivity.create({
          data: {
            taskId,
            userId,
            action: 'SUBTASK_UPDATED',
            message: `${subtask.completed ? 'completed' : 'reopened'} subtask "${subtask.title}"`,
          },
        });
      } catch (err) {
        console.warn('Failed to record subtask activity:', err.message);
      }
    }

    emitToWorkspace(task.project.workspaceId, 'subtask:changed', {
      taskId,
      projectId: task.projectId,
      action: 'updated',
      subtask,
    });

    res.json({ subtask });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};

// DELETE /api/tasks/:taskId/subtasks/:subtaskId
export const deleteSubtask = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { taskId, subtaskId } = req.params;

    const { task, error } = await checkTaskAccess(taskId, userId);
    if (error) return res.status(error.status).json({ message: error.message });

    const existing = await prisma.subtask.findFirst({
      where: { id: subtaskId, taskId },
    });
    if (!existing) {
      return res.status(404).json({ message: 'Subtask not found' });
    }

    await prisma.subtask.delete({ where: { id: subtaskId } });

    emitToWorkspace(task.project.workspaceId, 'subtask:changed', {
      taskId,
      projectId: task.projectId,
      action: 'deleted',
      subtaskId,
    });

    res.json({ message: 'Subtask deleted', id: subtaskId });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};
