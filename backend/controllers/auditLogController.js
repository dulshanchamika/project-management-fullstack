import prisma from '../configs/prisma.js';

// GET /api/workspaces/:workspaceId/audit-logs
export const getWorkspaceAuditLogs = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { workspaceId } = req.params;
    const { action, projectId, limit } = req.query;

    const workspace = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      include: {
        members: true,
        projects: {
          include: { members: true },
        },
      },
    });

    if (!workspace) {
      return res.status(404).json({ message: 'Workspace not found' });
    }

    const wsMember = workspace.members.find((m) => m.userId === userId);
    if (!wsMember) {
      return res.status(403).json({ message: 'You do not have access to this workspace' });
    }

    const isPrivileged = wsMember.role === 'ADMIN' || wsMember.role === 'MANAGER';
    const allowedProjectIds = workspace.projects
      .filter((p) => isPrivileged || p.team_lead === userId || p.members.some((m) => m.userId === userId))
      .map((p) => p.id);

    const targetProjectIds =
      projectId && allowedProjectIds.includes(projectId) ? [projectId] : projectId ? [] : allowedProjectIds;

    if (targetProjectIds.length === 0) {
      return res.json({ logs: [] });
    }

    const where = {
      task: {
        projectId: { in: targetProjectIds },
      },
    };
    if (action) where.action = String(action);

    const take = Math.min(Math.max(Number(limit) || 100, 1), 300);

    const logs = await prisma.taskActivity.findMany({
      where,
      include: {
        user: { select: { id: true, name: true, email: true, image: true } },
        task: {
          select: {
            id: true,
            title: true,
            projectId: true,
            project: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take,
    });

    res.json({ logs });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};
