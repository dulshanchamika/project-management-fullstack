import prisma from '../configs/prisma.js';
import { emitToWorkspace } from '../configs/socket.js';

const ALLOWED_PROJECT_ROLES = ['MANAGER', 'DEVELOPER', 'TESTER', 'DESIGNER', 'MEMBER'];

// Create project
export const createProject = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const {
      workspaceId,
      description,
      name,
      status,
      start_date,
      end_date,
      team_members,
      team_lead,
      progress,
      priority,
      budget,
    } = req.body;

    // Check if user has admin or manager role for workspace
    const workspace = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      include: { members: { include: { user: true } } },
    });

    if (!workspace) {
      return res.status(404).json({ message: 'Workspace not found' });
    }

    const canCreate = workspace.members.some(
      (member) => member.userId === userId && (member.role === 'ADMIN' || member.role === 'MANAGER')
    );
    if (!canCreate) {
      return res.status(403).json({
        message: "You don't have permission to create projects in this workspace",
      });
    }

    // Get team lead using email
    const teamLead = await prisma.user.findUnique({
      where: { email: team_lead },
      select: { id: true },
    });

    if (!teamLead) {
      return res.status(404).json({ message: 'Team lead not found' });
    }

    const parsedBudget =
      budget !== undefined && budget !== null && budget !== '' && Number.isFinite(Number(budget))
        ? Number(budget)
        : null;

    const project = await prisma.project.create({
      data: {
        workspaceId,
        name,
        description,
        status,
        priority,
        progress: Number(progress) || 0,
        budget: parsedBudget,
        team_lead: teamLead.id,
        start_date: start_date ? new Date(start_date) : null,
        end_date: end_date ? new Date(end_date) : null,
      },
    });

    // Add members to project if they are in the workspace
    const memberIdsToAdd = new Set([teamLead.id]);
    if (team_members?.length > 0) {
      workspace.members.forEach((member) => {
        if (team_members.includes(member.user.email)) {
          memberIdsToAdd.add(member.user.id);
        }
      });
    }

    if (memberIdsToAdd.size > 0) {
      await prisma.projectMember.createMany({
        data: [...memberIdsToAdd].map((memberId) => ({
          projectId: project.id,
          userId: memberId,
          role: memberId === teamLead.id ? 'MANAGER' : 'MEMBER',
        })),
        skipDuplicates: true,
      });
    }

    const projectWithMembers = await prisma.project.findUnique({
      where: { id: project.id },
      include: {
        members: { include: { user: true } },
        tasks: {
          include: {
            assignee: true,
            comments: { include: { user: true } },
            subtasks: { orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] },
            attachments: {
              include: { user: { select: { id: true, name: true, image: true } } },
              orderBy: { createdAt: 'desc' },
            },
          },
        },
        owner: true,
      },
    });

    emitToWorkspace(workspaceId, 'project:created', { project: projectWithMembers });

    res.json({ project: projectWithMembers, message: 'Project created successfully' });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};

// Update project
export const updateProject = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const {
      id,
      workspaceId,
      description,
      name,
      status,
      start_date,
      end_date,
      progress,
      priority,
      budget,
    } = req.body;

    // Check if user has admin role for workspace
    const workspace = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      include: { members: { include: { user: true } } },
    });

    if (!workspace) {
      return res.status(404).json({ message: 'Workspace not found' });
    }

    if (!workspace.members.some((member) => member.userId === userId && member.role === 'ADMIN')) {
      const existingProject = await prisma.project.findUnique({ where: { id } });

      if (!existingProject) {
        return res.status(404).json({ message: 'Project not found' });
      } else if (existingProject.team_lead !== userId) {
        return res.status(403).json({
          message: "You don't have permission to update projects in this workspace",
        });
      }
    }

    const updateData = {
      workspaceId,
      description,
      name,
      status,
      priority,
      progress: Number(progress) || 0,
      start_date: start_date ? new Date(start_date) : null,
      end_date: end_date ? new Date(end_date) : null,
    };

    if (budget !== undefined) {
      updateData.budget =
        budget !== null && budget !== '' && Number.isFinite(Number(budget)) ? Number(budget) : null;
    }

    const project = await prisma.project.update({
      where: { id },
      data: updateData,
    });

    emitToWorkspace(workspaceId, 'project:updated', { project });

    res.json({ project, message: 'Project updated successfully' });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};

// Add member to project
export const addMember = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { projectId } = req.params;
    const { email, role } = req.body;

    // Check if user is project lead or workspace admin
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      include: {
        members: { include: { user: true } },
        workspace: { include: { members: true } },
      },
    });

    if (!project) {
      return res.status(404).json({ message: 'Project not found' });
    }

    const isWorkspaceAdmin = project.workspace.members.some(
      (m) => m.userId === userId && m.role === 'ADMIN'
    );

    if (project.team_lead !== userId && !isWorkspaceAdmin) {
      return res.status(403).json({ message: 'Only project lead or workspace admin can add members' });
    }

    const projectRole = role && ALLOWED_PROJECT_ROLES.includes(role) ? role : 'MEMBER';

    // Check if user is already a member
    const existingMember = project.members.find((member) => member.user.email === email);
    if (existingMember) {
      return res.status(400).json({ message: 'User is already a member' });
    }

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const member = await prisma.projectMember.create({
      data: {
        userId: user.id,
        projectId,
        role: projectRole,
      },
      include: { user: true },
    });

    emitToWorkspace(project.workspaceId, 'project:memberAdded', { projectId, member });

    res.json({ member, message: 'Member added successfully' });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};

// Update project member role
export const updateMemberRole = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { projectId, memberId } = req.params;
    const { role } = req.body;

    if (!ALLOWED_PROJECT_ROLES.includes(role)) {
      return res.status(400).json({ message: 'Invalid project role' });
    }

    const project = await prisma.project.findUnique({
      where: { id: projectId },
      include: {
        members: true,
        workspace: { include: { members: true } },
      },
    });

    if (!project) {
      return res.status(404).json({ message: 'Project not found' });
    }

    const isWorkspaceAdmin = project.workspace.members.some(
      (m) => m.userId === userId && m.role === 'ADMIN'
    );

    if (project.team_lead !== userId && !isWorkspaceAdmin) {
      return res.status(403).json({ message: 'Only project lead or workspace admin can update member roles' });
    }

    const target = project.members.find((m) => m.id === memberId);
    if (!target) {
      return res.status(404).json({ message: 'Project member not found' });
    }

    const member = await prisma.projectMember.update({
      where: { id: memberId },
      data: { role },
      include: { user: true },
    });

    emitToWorkspace(project.workspaceId, 'project:memberUpdated', { projectId, member });

    res.json({ member, message: 'Project member role updated' });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};

// Delete project
export const deleteProject = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { id } = req.params;

    const project = await prisma.project.findUnique({
      where: { id },
      include: {
        workspace: { include: { members: true } },
      },
    });

    if (!project) {
      return res.status(404).json({ message: 'Project not found' });
    }

    const isWorkspaceAdmin = project.workspace.members.some(
      (member) => member.userId === userId && member.role === 'ADMIN'
    );

    if (!isWorkspaceAdmin && project.team_lead !== userId) {
      return res.status(403).json({
        message: "You don't have permission to delete this project",
      });
    }

    await prisma.project.delete({ where: { id } });

    emitToWorkspace(project.workspaceId, 'project:deleted', { id });

    res.json({ message: 'Project deleted successfully', id });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};