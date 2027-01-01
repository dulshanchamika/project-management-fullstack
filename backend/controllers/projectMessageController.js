import prisma from '../configs/prisma.js';
import { emitToProject, emitToUser } from '../configs/socket.js';

const checkProjectAccess = async (projectId, userId) => {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: {
      members: { include: { user: true } },
      workspace: { include: { members: true } },
    },
  });

  if (!project) return { error: { status: 404, message: 'Project not found' } };

  const wsMember = project.workspace.members.find((m) => m.userId === userId);
  const isPrivileged = wsMember?.role === 'ADMIN' || wsMember?.role === 'MANAGER';
  const isProjectMember =
    project.team_lead === userId || project.members.some((m) => m.userId === userId);

  if (!isPrivileged && !isProjectMember) {
    return { error: { status: 403, message: 'You do not have access to this project chat' } };
  }

  return { project };
};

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
    const matchesFirst =
      firstName && new RegExp(`@${firstName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(lower);
    const matchesEmail = email && lower.includes(`@${email}`);

    if (matchesFull || matchesFirst || matchesEmail) {
      mentioned.set(u.id, u);
    }
  }
  return [...mentioned.values()];
};

// GET /api/projects/:projectId/messages
export const getProjectMessages = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { projectId } = req.params;

    const { error } = await checkProjectAccess(projectId, userId);
    if (error) return res.status(error.status).json({ message: error.message });

    const messages = await prisma.projectMessage.findMany({
      where: { projectId },
      include: {
        user: { select: { id: true, name: true, email: true, image: true } },
      },
      orderBy: { createdAt: 'asc' },
      take: 200,
    });

    res.json({ messages });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};

// POST /api/projects/:projectId/messages
export const postProjectMessage = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { projectId } = req.params;
    const { content } = req.body;

    if (!content || !content.trim()) {
      return res.status(400).json({ message: 'Message content is required' });
    }

    const { project, error } = await checkProjectAccess(projectId, userId);
    if (error) return res.status(error.status).json({ message: error.message });

    const message = await prisma.projectMessage.create({
      data: {
        projectId,
        userId,
        content: content.trim(),
      },
      include: {
        user: { select: { id: true, name: true, email: true, image: true } },
      },
    });

    emitToProject(projectId, 'project:message', { projectId, message });

    const mentionedUsers = findMentionedMembers(content, project.members, userId);
    for (const u of mentionedUsers) {
      try {
        const notif = await prisma.notification.create({
          data: {
            userId: u.id,
            actorId: userId,
            projectId,
            type: 'MENTION',
            message: `mentioned you in ${project.name} chat`,
          },
          include: {
            actor: { select: { id: true, name: true, image: true } },
          },
        });
        emitToUser(u.id, 'notification:new', { notification: notif });
      } catch (err) {
        console.warn('Failed to create chat mention notification:', err.message);
      }
    }

    res.status(201).json({ message });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};
