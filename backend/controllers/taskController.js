import prisma from '../configs/prisma.js';
import { inngest } from '../inngest/index.js';
import { emitToUser, emitToWorkspace } from '../configs/socket.js';

const logActivity = async ({ taskId, userId, action, message }) => {
  try {
    await prisma.taskActivity.create({
      data: { taskId, userId, action, message },
    });
  } catch (err) {
    console.warn('Failed to record task activity:', err.message);
  }
};

const createNotification = async ({ userId, actorId, taskId, projectId, type, message }) => {
  if (!userId || userId === actorId) return;
  try {
    const notification = await prisma.notification.create({
      data: { userId, actorId, taskId, projectId, type, message },
      include: {
        actor: { select: { id: true, name: true, image: true } },
      },
    });
    emitToUser(userId, 'notification:new', { notification });
  } catch (err) {
    console.warn('Failed to create notification:', err.message);
  }
};

const TASK_INCLUDE = {
  assignee: true,
  subtasks: { orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] },
  attachments: {
    include: { user: { select: { id: true, name: true, image: true } } },
    orderBy: { createdAt: 'desc' },
  },
  assignees: {
    include: { user: { select: { id: true, name: true, email: true, image: true } } },
  },
  dependencies: {
    include: { dependsOn: { select: { id: true, title: true, status: true, due_date: true } } },
  },
};

// Create task
export const createTask = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { projectId, title, description, type, status, priority, assigneeId, due_date } = req.body;
    const origin = req.get('origin');

    // Check if user has admin role for project
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      include: { members: { include: { user: true } } },
    });

    if (!project) {
      return res.status(404).json({ message: 'Project not found' });
    } else if (project.team_lead !== userId) {
      return res.status(403).json({ message: "You don't have admin privileges for this project" });
    } else if (assigneeId && !project.members.find((member) => member.user.id === assigneeId)) {
      return res.status(403).json({ message: 'Assignee is not a member of the project / workspace' });
    }

    const task = await prisma.task.create({
      data: {
        projectId,
        title,
        description,
        priority,
        assigneeId,
        status,
        type,
        due_date: new Date(due_date),
        completedAt: status === 'DONE' ? new Date() : null,
      },
    });

    const taskWithAssignee = await prisma.task.findUnique({
      where: { id: task.id },
      include: TASK_INCLUDE,
    });

    await logActivity({
      taskId: task.id,
      userId,
      action: 'CREATED',
      message: `created task "${task.title}"`,
    });

    if (assigneeId && assigneeId !== userId) {
      await createNotification({
        userId: assigneeId,
        actorId: userId,
        taskId: task.id,
        projectId: project.id,
        type: 'TASK_ASSIGNED',
        message: `assigned you to "${task.title}"`,
      });
    }

    emitToWorkspace(project.workspaceId, 'task:created', { task: taskWithAssignee });

    try {
      await inngest.send({
        name: 'app/task.assigned',
        data: {
          taskId: task.id,
          origin,
        },
      });
    } catch (inngestError) {
      console.warn('Failed to send Inngest task assignment event:', inngestError.message);
    }

    res.json({ task: taskWithAssignee, message: 'Task created successfully' });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};

// Update task
export const updateTask = async (req, res) => {
  try {
    const task = await prisma.task.findUnique({
      where: { id: req.params.id },
      include: { assignees: true },
    });

    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }

    const { userId } = await req.auth();

    const project = await prisma.project.findUnique({
      where: { id: task.projectId },
      include: { members: { include: { user: true } } },
    });

    if (!project) {
      return res.status(404).json({ message: 'Project not found' });
    }

    const isTeamLead = project.team_lead === userId;
    const isAssignee =
      task.assigneeId === userId || (task.assignees || []).some((a) => a.userId === userId);
    const projectMember = project.members.find((m) => m.userId === userId);
    const isTester = projectMember?.role === 'TESTER';

    if (!isTeamLead && !isAssignee && !isTester) {
      return res.status(403).json({ message: "You don't have permission to update this task" });
    }

    const { title, description, type, status, priority, assigneeId, due_date } = req.body;
    const updateData = {};

    if (isTeamLead) {
      if (title !== undefined) updateData.title = title;
      if (description !== undefined) updateData.description = description;
      if (type !== undefined) updateData.type = type;
      if (status !== undefined) updateData.status = status;
      if (priority !== undefined) updateData.priority = priority;
      if (assigneeId !== undefined) updateData.assigneeId = assigneeId;
      if (due_date !== undefined) updateData.due_date = new Date(due_date);
    } else {
      const hasDisallowedField =
        title !== undefined ||
        description !== undefined ||
        type !== undefined ||
        priority !== undefined ||
        assigneeId !== undefined ||
        due_date !== undefined;

      if (hasDisallowedField) {
        return res.status(403).json({ message: 'Assignees can only update task status' });
      }
      if (status === undefined) {
        return res.status(400).json({ message: 'Task status is required' });
      }
      updateData.status = status;
    }

    const statusChanged = status !== undefined && status !== task.status;
    if (statusChanged) {
      if (status === 'DONE') {
        updateData.completedAt = new Date();
      } else if (task.status === 'DONE') {
        updateData.completedAt = null;
      }
    }

    const updatedTask = await prisma.task.update({
      where: { id: req.params.id },
      data: updateData,
      include: TASK_INCLUDE,
    });

    emitToWorkspace(project.workspaceId, 'task:updated', { task: updatedTask });

    if (statusChanged) {
      const formatStatus = (s) => s.replace('_', ' ');
      await logActivity({
        taskId: updatedTask.id,
        userId,
        action: 'STATUS_CHANGED',
        message: `changed status from ${formatStatus(task.status)} to ${formatStatus(status)}`,
      });

      // Notify team lead when assignee moves status, or notify assignee when lead moves status
      const notifyTarget = userId === project.team_lead ? updatedTask.assigneeId : project.team_lead;
      await createNotification({
        userId: notifyTarget,
        actorId: userId,
        taskId: updatedTask.id,
        projectId: project.id,
        type: 'STATUS_CHANGED',
        message: `moved "${updatedTask.title}" to ${formatStatus(status)}`,
      });
    } else {
      const changedFields = [];
      if (title !== undefined && title !== task.title) changedFields.push('title');
      if (description !== undefined && description !== task.description) changedFields.push('description');
      if (priority !== undefined && priority !== task.priority) changedFields.push(`priority to ${priority}`);
      if (type !== undefined && type !== task.type) changedFields.push(`type to ${type}`);
      if (due_date !== undefined && new Date(due_date).getTime() !== new Date(task.due_date).getTime()) {
        changedFields.push('due date');
      }
      if (assigneeId !== undefined && assigneeId !== task.assigneeId) {
        changedFields.push(`assignee to ${updatedTask.assignee?.name || 'member'}`);
        await createNotification({
          userId: assigneeId,
          actorId: userId,
          taskId: updatedTask.id,
          projectId: project.id,
          type: 'TASK_ASSIGNED',
          message: `assigned you to "${updatedTask.title}"`,
        });
      }

      if (changedFields.length > 0) {
        await logActivity({
          taskId: updatedTask.id,
          userId,
          action: 'UPDATED',
          message: `updated ${changedFields.join(', ')}`,
        });
      }
    }

    res.json({ task: updatedTask, message: 'Task updated successfully' });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};

// Get activity log for a task
export const getTaskActivities = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const taskId = req.params.id;

    const task = await prisma.task.findUnique({
      where: { id: taskId },
      include: {
        project: {
          include: {
            workspace: { include: { members: true } },
          },
        },
      },
    });

    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }

    const isMember = task.project.workspace.members.some((m) => m.userId === userId);
    if (!isMember) {
      return res.status(403).json({ message: 'You do not have access to this task' });
    }

    const activities = await prisma.taskActivity.findMany({
      where: { taskId },
      include: {
        user: { select: { id: true, name: true, image: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    res.json({ activities });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};

// Add co-assignee to task
export const addTaskAssignee = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { id: taskId } = req.params;
    const { assigneeId } = req.body;

    if (!assigneeId) return res.status(400).json({ message: 'assigneeId is required' });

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
    if (!task) return res.status(404).json({ message: 'Task not found' });

    const isAdmin = task.project.workspace.members.some((m) => m.userId === userId && m.role === 'ADMIN');
    if (task.project.team_lead !== userId && !isAdmin) {
      return res.status(403).json({ message: 'Only project lead or admin can assign members' });
    }

    await prisma.taskAssignee.upsert({
      where: { taskId_userId: { taskId, userId: assigneeId } },
      update: {},
      create: { taskId, userId: assigneeId },
    });

    const updatedTask = await prisma.task.findUnique({ where: { id: taskId }, include: TASK_INCLUDE });
    await createNotification({
      userId: assigneeId,
      actorId: userId,
      taskId,
      projectId: task.projectId,
      type: 'TASK_ASSIGNED',
      message: `added you as a co-assignee on "${task.title}"`,
    });
    emitToWorkspace(task.project.workspaceId, 'task:updated', { task: updatedTask });

    res.json({ task: updatedTask });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};

// Remove co-assignee from task
export const removeTaskAssignee = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { id: taskId, assigneeId } = req.params;

    const task = await prisma.task.findUnique({
      where: { id: taskId },
      include: {
        project: { include: { workspace: { include: { members: true } } } },
      },
    });
    if (!task) return res.status(404).json({ message: 'Task not found' });

    const isAdmin = task.project.workspace.members.some((m) => m.userId === userId && m.role === 'ADMIN');
    if (task.project.team_lead !== userId && !isAdmin) {
      return res.status(403).json({ message: 'Only project lead or admin can remove assignees' });
    }

    await prisma.taskAssignee.deleteMany({ where: { taskId, userId: assigneeId } });
    const updatedTask = await prisma.task.findUnique({ where: { id: taskId }, include: TASK_INCLUDE });
    emitToWorkspace(task.project.workspaceId, 'task:updated', { task: updatedTask });

    res.json({ task: updatedTask });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};

// Add task dependency (taskId depends on dependsOnTaskId)
export const addTaskDependency = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { id: taskId } = req.params;
    const { dependsOnTaskId } = req.body;

    if (!dependsOnTaskId) return res.status(400).json({ message: 'dependsOnTaskId is required' });
    if (dependsOnTaskId === taskId) {
      return res.status(400).json({ message: 'A task cannot depend on itself' });
    }

    const [task, target] = await Promise.all([
      prisma.task.findUnique({
        where: { id: taskId },
        include: {
          project: {
            include: { members: true, workspace: { include: { members: true } } },
          },
        },
      }),
      prisma.task.findUnique({ where: { id: dependsOnTaskId } }),
    ]);

    if (!task || !target) return res.status(404).json({ message: 'Task not found' });
    if (target.projectId !== task.projectId) {
      return res.status(400).json({ message: 'Dependencies must be within the same project' });
    }

    const wsMember = task.project.workspace.members.find((m) => m.userId === userId);
    const isAllowed =
      wsMember?.role === 'ADMIN' ||
      wsMember?.role === 'MANAGER' ||
      task.project.team_lead === userId ||
      task.project.members.some((m) => m.userId === userId);
    if (!isAllowed) return res.status(403).json({ message: 'Forbidden' });

    await prisma.taskDependency.upsert({
      where: { taskId_dependsOnTaskId: { taskId, dependsOnTaskId } },
      update: {},
      create: { taskId, dependsOnTaskId },
    });

    const updatedTask = await prisma.task.findUnique({ where: { id: taskId }, include: TASK_INCLUDE });
    await logActivity({
      taskId,
      userId,
      action: 'UPDATED',
      message: `added dependency on "${target.title}"`,
    });
    emitToWorkspace(task.project.workspaceId, 'task:updated', { task: updatedTask });

    res.json({ task: updatedTask });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};

// Remove task dependency
export const removeTaskDependency = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { id: taskId, dependsOnTaskId } = req.params;

    const task = await prisma.task.findUnique({
      where: { id: taskId },
      include: {
        project: {
          include: { members: true, workspace: { include: { members: true } } },
        },
      },
    });
    if (!task) return res.status(404).json({ message: 'Task not found' });

    const wsMember = task.project.workspace.members.find((m) => m.userId === userId);
    const isAllowed =
      wsMember?.role === 'ADMIN' ||
      wsMember?.role === 'MANAGER' ||
      task.project.team_lead === userId ||
      task.project.members.some((m) => m.userId === userId);
    if (!isAllowed) return res.status(403).json({ message: 'Forbidden' });

    await prisma.taskDependency.deleteMany({ where: { taskId, dependsOnTaskId } });
    const updatedTask = await prisma.task.findUnique({ where: { id: taskId }, include: TASK_INCLUDE });
    emitToWorkspace(task.project.workspaceId, 'task:updated', { task: updatedTask });

    res.json({ task: updatedTask });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};

// Delete task
export const deleteTask = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { tasksIds } = req.body;

    if (!Array.isArray(tasksIds) || tasksIds.length === 0) {
      return res.status(400).json({ message: 'No task IDs provided' });
    }

    const tasks = await prisma.task.findMany({
      where: { id: { in: tasksIds } },
    });

    if (tasks.length === 0) {
      return res.status(404).json({ message: 'Task not found' });
    }

    const project = await prisma.project.findUnique({
      where: { id: tasks[0].projectId },
      include: { members: { include: { user: true } } },
    });

    if (!project) {
      return res.status(404).json({ message: 'Project not found' });
    } else if (project.team_lead !== userId) {
      return res.status(403).json({ message: "You don't have admin privileges for this project" });
    }

    await prisma.task.deleteMany({
      where: { id: { in: tasksIds } },
    });

    emitToWorkspace(project.workspaceId, 'task:deleted', { tasksIds, projectId: project.id });

    res.json({ message: 'Task deleted successfully' });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};
