import prisma from '../configs/prisma.js';

const findMentionedMembers = (content, projectMembers, authorId) => {
  const lower = (content || '').toLowerCase();
  if (!lower.includes('@')) return [];

  const mentioned = new Map();
  for (const m of projectMembers) {
    const u = m.user;
    if (!u || u.id === authorId) continue;

    const fullName = (u.name || '').trim().toLowerCase();
    const firstName = fullName.split(/\s+/)[0];
    const email = (u.email || '').trim().toLowerCase();

    const matchesFull = fullName && lower.includes(`@${fullName}`);
    const matchesFirst = firstName && new RegExp(`@${firstName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(lower);
    const matchesEmail = email && lower.includes(`@${email}`);

    if (matchesFull || matchesFirst || matchesEmail) {
      mentioned.set(u.id, u);
    }
  }
  return [...mentioned.values()];
};

// Add comment
export const addComment = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { content, taskId } = req.body;

    const task = await prisma.task.findUnique({
      where: { id: taskId },
    });

    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }

    const project = await prisma.project.findUnique({
      where: { id: task.projectId },
      include: { members: { include: { user: true } } },
    });

    if (!project) {
      return res.status(404).json({ message: 'Project not found' });
    }

    const member = project.members.find((m) => m.userId === userId);
    if (!member) {
      return res.status(403).json({ message: 'You are not member of this project' });
    }

    const comment = await prisma.comment.create({
      data: { taskId, content, userId },
      include: { user: true },
    });

    try {
      await prisma.taskActivity.create({
        data: {
          taskId,
          userId,
          action: 'COMMENTED',
          message: 'added a comment',
        },
      });
    } catch (err) {
      console.warn('Failed to record comment activity:', err.message);
    }

    const mentionedUsers = findMentionedMembers(content, project.members, userId);
    if (mentionedUsers.length > 0) {
      try {
        await prisma.notification.createMany({
          data: mentionedUsers.map((u) => ({
            userId: u.id,
            actorId: userId,
            taskId: task.id,
            projectId: project.id,
            type: 'MENTION',
            message: `mentioned you in "${task.title}"`,
          })),
        });
      } catch (err) {
        console.warn('Failed to create mention notifications:', err.message);
      }
    }

    res.json({ comment });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};

// Get comments for task
export const getTaskComments = async (req, res) => {
  try {
    const { taskId } = req.params;
    const comments = await prisma.comment.findMany({
      where: { taskId },
      include: { user: true },
      orderBy: { createdAt: 'asc' },
    });

    res.json({ comments });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};
