import fs from 'node:fs';
import path from 'node:path';
import prisma from '../configs/prisma.js';
import { UPLOADS_DIR } from '../middlewares/uploadMiddleware.js';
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

// GET /api/projects/:projectId/files
export const getProjectAttachments = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { projectId } = req.params;

    const project = await prisma.project.findUnique({
      where: { id: projectId },
      include: {
        members: true,
        workspace: { include: { members: true } },
      },
    });

    if (!project) return res.status(404).json({ message: 'Project not found' });

    const wsMember = project.workspace.members.find((m) => m.userId === userId);
    const isPrivileged = wsMember?.role === 'ADMIN' || wsMember?.role === 'MANAGER';
    const isProjectMember =
      project.team_lead === userId || project.members.some((m) => m.userId === userId);

    if (!isPrivileged && !isProjectMember) {
      return res.status(403).json({ message: 'You do not have access to this project' });
    }

    const attachments = await prisma.attachment.findMany({
      where: { task: { projectId } },
      include: {
        user: { select: { id: true, name: true, image: true } },
        task: { select: { id: true, title: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ attachments });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};

// GET /api/tasks/:taskId/attachments
export const getAttachments = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { taskId } = req.params;

    const { error } = await checkTaskAccess(taskId, userId);
    if (error) return res.status(error.status).json({ message: error.message });

    const attachments = await prisma.attachment.findMany({
      where: { taskId },
      include: { user: { select: { id: true, name: true, image: true } } },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ attachments });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};

// POST /api/tasks/:taskId/attachments (supports multipart file upload OR JSON { name, url })
export const addAttachment = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { taskId } = req.params;

    const { task, error } = await checkTaskAccess(taskId, userId);
    if (error) {
      if (req.file?.path && fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);
      }
      return res.status(error.status).json({ message: error.message });
    }

    let attachmentData;

    if (req.file) {
      attachmentData = {
        taskId,
        userId,
        name: req.file.originalname || req.file.filename,
        url: `/uploads/${req.file.filename}`,
        mimeType: req.file.mimetype || 'application/octet-stream',
        size: req.file.size || null,
        storageType: 'LOCAL',
      };
    } else {
      const { name, url } = req.body || {};
      if (!url || !url.trim()) {
        return res.status(400).json({ message: 'A file or URL is required' });
      }
      let normalizedUrl = url.trim();
      if (!/^https?:\/\//i.test(normalizedUrl)) {
        return res.status(400).json({ message: 'Attachment URL must start with http:// or https://' });
      }
      attachmentData = {
        taskId,
        userId,
        name: (name && name.trim()) || normalizedUrl,
        url: normalizedUrl,
        mimeType: 'text/uri-list',
        size: null,
        storageType: 'LINK',
      };
    }

    const attachment = await prisma.attachment.create({
      data: attachmentData,
      include: { user: { select: { id: true, name: true, image: true } } },
    });

    try {
      await prisma.taskActivity.create({
        data: {
          taskId,
          userId,
          action: 'ATTACHMENT_ADDED',
          message: `attached "${attachment.name}"`,
        },
      });
    } catch (err) {
      console.warn('Failed to record attachment activity:', err.message);
    }

    emitToWorkspace(task.project.workspaceId, 'attachment:changed', {
      taskId,
      projectId: task.projectId,
      action: 'created',
      attachment,
    });

    res.status(201).json({ attachment });
  } catch (error) {
    if (req.file?.path && fs.existsSync(req.file.path)) {
      try { fs.unlinkSync(req.file.path); } catch { /* ignore */ }
    }
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};

// DELETE /api/tasks/:taskId/attachments/:attachmentId
export const deleteAttachment = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { taskId, attachmentId } = req.params;

    const { task, error } = await checkTaskAccess(taskId, userId);
    if (error) return res.status(error.status).json({ message: error.message });

    const existing = await prisma.attachment.findFirst({
      where: { id: attachmentId, taskId },
    });
    if (!existing) {
      return res.status(404).json({ message: 'Attachment not found' });
    }

    const isWorkspaceAdmin = task.project.workspace.members.some(
      (m) => m.userId === userId && m.role === 'ADMIN'
    );
    const isTeamLead = task.project.team_lead === userId;

    if (existing.userId !== userId && !isTeamLead && !isWorkspaceAdmin) {
      return res.status(403).json({ message: 'You do not have permission to delete this attachment' });
    }

    await prisma.attachment.delete({ where: { id: attachmentId } });

    if (existing.storageType === 'LOCAL' && existing.url?.startsWith('/uploads/')) {
      const fileName = path.basename(existing.url);
      const filePath = path.join(UPLOADS_DIR, fileName);
      if (fs.existsSync(filePath)) {
        try { fs.unlinkSync(filePath); } catch { /* ignore */ }
      }
    }

    emitToWorkspace(task.project.workspaceId, 'attachment:changed', {
      taskId,
      projectId: task.projectId,
      action: 'deleted',
      attachmentId,
    });

    res.json({ message: 'Attachment deleted', id: attachmentId });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};
