import prisma from '../configs/prisma.js';
import { clerkClient } from '@clerk/express';

// Ensure the Clerk user and their organization memberships exist in Neon
// (handles local dev before webhooks are deployed, and avoids webhook race delays)
const syncClerkUserAndOrgs = async (userId) => {
  try {
    const clerkUser = await clerkClient.users.getUser(userId);
    const email =
      clerkUser.emailAddresses?.find((e) => e.id === clerkUser.primaryEmailAddressId)?.emailAddress ||
      clerkUser.emailAddresses?.[0]?.emailAddress ||
      '';
    const name = `${clerkUser.firstName ?? ''} ${clerkUser.lastName ?? ''}`.trim() || email;
    const image = clerkUser.imageUrl || '';

    await prisma.user.upsert({
      where: { id: userId },
      update: { email, name, image },
      create: { id: userId, email, name, image },
    });

    const memberships = await clerkClient.users.getOrganizationMembershipList({ userId });

    for (const membership of memberships.data || []) {
      const org = membership.organization;
      const slug = org.slug || org.id;
      const ownerId = org.createdBy || userId;
      const role = String(membership.role || '').toUpperCase().includes('ADMIN') ? 'ADMIN' : 'MEMBER';

      // Make sure org owner exists in User table if different from current user
      if (ownerId !== userId) {
        const existingOwner = await prisma.user.findUnique({ where: { id: ownerId } });
        if (!existingOwner) {
          try {
            const clerkOwner = await clerkClient.users.getUser(ownerId);
            const ownerEmail =
              clerkOwner.emailAddresses?.find((e) => e.id === clerkOwner.primaryEmailAddressId)?.emailAddress ||
              clerkOwner.emailAddresses?.[0]?.emailAddress ||
              '';
            const ownerName = `${clerkOwner.firstName ?? ''} ${clerkOwner.lastName ?? ''}`.trim() || ownerEmail;
            await prisma.user.upsert({
              where: { id: ownerId },
              update: { email: ownerEmail, name: ownerName, image: clerkOwner.imageUrl || '' },
              create: { id: ownerId, email: ownerEmail, name: ownerName, image: clerkOwner.imageUrl || '' },
            });
          } catch {
            // Fall back to current userId only when creating a missing owner fails
          }
        }
      }

      const ownerExists = await prisma.user.findUnique({ where: { id: ownerId }, select: { id: true } });

      await prisma.workspace.upsert({
        where: { id: org.id },
        update: {
          name: org.name,
          slug,
          image_url: org.imageUrl || '',
        },
        create: {
          id: org.id,
          name: org.name,
          slug,
          ownerId: ownerExists ? ownerId : userId,
          image_url: org.imageUrl || '',
        },
      });

      await prisma.workspaceMember.upsert({
        where: {
          userId_workspaceId: { userId, workspaceId: org.id },
        },
        update: { role },
        create: {
          userId,
          workspaceId: org.id,
          role,
        },
      });
    }
  } catch (syncError) {
    console.warn('Clerk sync warning:', syncError.message);
  }
};

// Get all workspaces for user (with project-level read isolation for non-admin/manager members)
export const getUserWorkspaces = async (req, res) => {
  try {
    const { userId } = await req.auth();
    await syncClerkUserAndOrgs(userId);

    const workspaces = await prisma.workspace.findMany({
      where: {
        members: { some: { userId } },
      },
      include: {
        members: { include: { user: true } },
        projects: {
          include: {
            tasks: {
              include: {
                assignee: true,
                comments: { include: { user: true } },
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
              },
            },
            members: { include: { user: true } },
            owner: true,
          },
        },
        owner: true,
      },
    });

    // Enforce project_members read isolation:
    // ADMIN & MANAGER see all workspace projects; MEMBER sees only projects they are assigned to or lead.
    const scopedWorkspaces = workspaces.map((ws) => {
      const membership = ws.members.find((m) => m.userId === userId);
      const isPrivileged = membership?.role === 'ADMIN' || membership?.role === 'MANAGER';
      if (isPrivileged) return ws;

      return {
        ...ws,
        projects: ws.projects.filter(
          (p) => p.team_lead === userId || p.members.some((pm) => pm.userId === userId)
        ),
      };
    });

    res.json({ workspaces: scopedWorkspaces });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};

// Add member to workspace
export const addMember = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { email, role, workspaceId, message } = req.body;

    // Check if user exists
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (!workspaceId || !role) {
      return res.status(400).json({ message: 'Missing required parameters' });
    }

    if (!['ADMIN', 'MANAGER', 'MEMBER'].includes(role)) {
      return res.status(400).json({ message: 'Invalid role' });
    }

    // Fetch workspace
    const workspace = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      include: { members: true },
    });

    if (!workspace) {
      return res.status(404).json({ message: 'Workspace not found' });
    }

    // Check creator has admin role
    if (!workspace.members.find((member) => member.userId === userId && member.role === 'ADMIN')) {
      return res.status(403).json({ message: 'You do not have admin privileges' });
    }

    // Check if user is already a member
    const existingMember = workspace.members.find((member) => member.userId === user.id);
    if (existingMember) {
      return res.status(400).json({ message: 'User is already a member' });
    }

    const member = await prisma.workspaceMember.create({
      data: {
        userId: user.id,
        workspaceId,
        role,
        message: message || '',
      },
      include: { user: true },
    });

    res.json({ member, message: 'Member added successfully' });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};

// Update workspace member role (ADMIN only)
export const updateMemberRole = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { workspaceId, memberId } = req.params;
    const { role } = req.body;

    if (!['ADMIN', 'MANAGER', 'MEMBER'].includes(role)) {
      return res.status(400).json({ message: 'Invalid role' });
    }

    const workspace = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      include: { members: true },
    });

    if (!workspace) {
      return res.status(404).json({ message: 'Workspace not found' });
    }

    const isAdmin = workspace.members.some((m) => m.userId === userId && m.role === 'ADMIN');
    if (!isAdmin) {
      return res.status(403).json({ message: 'Only workspace admins can change roles' });
    }

    const target = workspace.members.find((m) => m.id === memberId);
    if (!target) {
      return res.status(404).json({ message: 'Member not found' });
    }

    const member = await prisma.workspaceMember.update({
      where: { id: memberId },
      data: { role },
      include: { user: true },
    });

    res.json({ member, message: 'Member role updated' });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};

// Delete workspace (ADMIN or owner only; also deletes Clerk organization)
export const deleteWorkspace = async (req, res) => {
  try {
    const { userId } = await req.auth();
    const { workspaceId } = req.params;

    const workspace = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      include: { members: true },
    });

    if (!workspace) {
      return res.status(404).json({ message: 'Workspace not found' });
    }

    const isAdmin = workspace.members.some((m) => m.userId === userId && m.role === 'ADMIN');
    if (!isAdmin && workspace.ownerId !== userId) {
      return res.status(403).json({ message: 'Only workspace admins can delete a workspace' });
    }

    try {
      await clerkClient.organizations.deleteOrganization(workspaceId);
    } catch (clerkError) {
      console.warn('Clerk org delete warning:', clerkError.message);
    }

    await prisma.workspace.delete({ where: { id: workspaceId } });

    res.json({ message: 'Workspace deleted successfully', id: workspaceId });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: error.code || error.message });
  }
};