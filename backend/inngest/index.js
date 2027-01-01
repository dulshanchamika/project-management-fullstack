import { Inngest } from 'inngest';
import prisma from '../configs/prisma.js';
import sendEmail from '../configs/nodemailer.js';

export const inngest = new Inngest({ id: 'project-management' });

// Save user data to database
const syncUserCreation = inngest.createFunction(
  { id: 'sync-user-from-clerk', triggers: { event: 'clerk/user.created' } },
  async ({ event }) => {
    const { data } = event;
    await prisma.user.upsert({
      where: { id: data.id },
      update: {
        email: data?.email_addresses?.[0]?.email_address || '',
        name: `${data?.first_name ?? ''} ${data?.last_name ?? ''}`.trim(),
        image: data?.image_url || '',
      },
      create: {
        id: data.id,
        email: data?.email_addresses?.[0]?.email_address || '',
        name: `${data?.first_name ?? ''} ${data?.last_name ?? ''}`.trim(),
        image: data?.image_url || '',
      },
    });
  }
);

// Delete user from database
const syncUserDeletion = inngest.createFunction(
  { id: 'delete-user-with-clerk', triggers: { event: 'clerk/user.deleted' } },
  async ({ event }) => {
    const { data } = event;
    await prisma.user.delete({
      where: {
        id: data.id,
      },
    });
  }
);

// Update user data in database
const syncUserUpdation = inngest.createFunction(
  { id: 'update-user-from-clerk', triggers: { event: 'clerk/user.updated' } },
  async ({ event }) => {
    const { data } = event;
    await prisma.user.update({
      where: {
        id: data.id,
      },
      data: {
        email: data?.email_addresses?.[0]?.email_address || '',
        name: `${data?.first_name ?? ''} ${data?.last_name ?? ''}`.trim(),
        image: data?.image_url || '',
      },
    });
  }
);

// Save workspace data to database
const syncWorkspaceCreation = inngest.createFunction(
  { id: 'sync-workspace-from-clerk', triggers: { event: 'clerk/organization.created' } },
  async ({ event }) => {
    const { data } = event;
    await prisma.workspace.upsert({
      where: { id: data.id },
      update: {
        name: data.name,
        slug: data.slug,
        image_url: data.image_url || '',
      },
      create: {
        id: data.id,
        name: data.name,
        slug: data.slug,
        ownerId: data.created_by,
        image_url: data.image_url || '',
      },
    });

    // Add creator as ADMIN member
    await prisma.workspaceMember.upsert({
      where: {
        userId_workspaceId: { userId: data.created_by, workspaceId: data.id },
      },
      update: { role: 'ADMIN' },
      create: {
        userId: data.created_by,
        workspaceId: data.id,
        role: 'ADMIN',
      },
    });
  }
);

// Update workspace data in database
const syncWorkspaceUpdation = inngest.createFunction(
  { id: 'update-workspace-from-clerk', triggers: { event: 'clerk/organization.updated' } },
  async ({ event }) => {
    const { data } = event;
    await prisma.workspace.update({
      where: {
        id: data.id,
      },
      data: {
        name: data.name,
        slug: data.slug,
        image_url: data.image_url || '',
      },
    });
  }
);

// Delete workspace from database
const syncWorkspaceDeletion = inngest.createFunction(
  { id: 'delete-workspace-with-clerk', triggers: { event: 'clerk/organization.deleted' } },
  async ({ event }) => {
    const { data } = event;
    await prisma.workspace.delete({
      where: {
        id: data.id,
      },
    });
  }
);

// Save workspace member data to database
const syncWorkspaceMemberCreation = inngest.createFunction(
  { id: 'sync-workspace-member-from-clerk', triggers: { event: 'clerk/organizationInvitation.accepted' } },
  async ({ event }) => {
    const { data } = event;
    const rawRole = String(data.role_name || data.role || 'MEMBER').toUpperCase();
    const role = rawRole.includes('ADMIN') ? 'ADMIN' : 'MEMBER';
    await prisma.workspaceMember.upsert({
      where: {
        userId_workspaceId: { userId: data.user_id, workspaceId: data.organization_id },
      },
      update: { role },
      create: {
        userId: data.user_id,
        workspaceId: data.organization_id,
        role,
      },
    });
  }
);

// Send email on task creation + reminder on due date
const sendTaskAssignmentEmail = inngest.createFunction(
  { id: 'send-task-assignment-email', triggers: { event: 'app/task.assigned' } },
  async ({ event, step }) => {
    const { taskId, origin } = event.data;

    const task = await prisma.task.findUnique({
      where: { id: taskId },
      include: { assignee: true, project: true },
    });

    if (!task) return;

    await sendEmail({
      to: task.assignee.email,
      subject: `New Task Assignment in ${task.project.name}`,
      body: `<div style="max-width: 600px;">
        <h2>Hi ${task.assignee.name}, 👋</h2>
        <p style="font-size: 16px;">You've been assigned a new task:</p>
        <p style="font-size: 18px; font-weight: bold; color: #007bff; margin: 8px 0;">${task.title}</p>
        <div style="border: 1px solid #ddd; padding: 12px 16px; border-radius: 6px; margin-bottom: 30px;">
          <p style="margin: 6px 0;"><strong>Description:</strong> ${task.description || 'N/A'}</p>
          <p style="margin: 6px 0;"><strong>Due Date:</strong> ${new Date(task.due_date).toLocaleDateString()}</p>
        </div>
        <a href="${origin}" style="background-color: #007bff; padding: 12px 24px; border-radius: 5px; color: #fff; font-weight: 600; font-size: 16px; text-decoration: none;">
          View Task
        </a>
        <p style="margin-top: 20px; font-size: 14px; color: #6c757d;">
          Please make sure to review and complete it before the due date.
        </p>
      </div>`,
    });

    if (new Date(task.due_date).toLocaleDateString() !== new Date().toLocaleDateString()) {
      await step.sleepUntil('wait-for-the-due-date', new Date(task.due_date));

      const updatedTask = await step.run('check-if-task-is-completed', async () => {
        return await prisma.task.findUnique({
          where: { id: taskId },
          include: { assignee: true, project: true },
        });
      });

      if (updatedTask && updatedTask.status !== 'DONE') {
        await step.run('send-task-reminder-email', async () => {
          await sendEmail({
            to: updatedTask.assignee.email,
            subject: `Reminder for ${updatedTask.project.name}`,
            body: `<div style="max-width: 600px;">
              <h2>Hi ${updatedTask.assignee.name}, 👋</h2>
              <p style="font-size: 16px;">You have a task due in ${updatedTask.project.name}:</p>
              <p style="font-size: 18px; font-weight: bold; color: #007bff; margin: 8px 0;">${updatedTask.title}</p>
              <div style="border: 1px solid #ddd; padding: 12px 16px; border-radius: 6px; margin-bottom: 30px;">
                <p style="margin: 6px 0;"><strong>Description:</strong> ${updatedTask.description || 'N/A'}</p>
                <p style="margin: 6px 0;"><strong>Due Date:</strong> ${new Date(updatedTask.due_date).toLocaleDateString()}</p>
              </div>
              <a href="${origin}" style="background-color: #007bff; padding: 12px 24px; border-radius: 5px; color: #fff; font-weight: 600; font-size: 16px; text-decoration: none;">
                View Task
              </a>
              <p style="margin-top: 20px; font-size: 14px; color: #6c757d;">
                Please make sure to review and complete it before the due date.
              </p>
            </div>`,
          });
        });
      }
    }
  }
);

export const functions = [
  syncUserCreation,
  syncUserDeletion,
  syncUserUpdation,
  syncWorkspaceCreation,
  syncWorkspaceUpdation,
  syncWorkspaceDeletion,
  syncWorkspaceMemberCreation,
  sendTaskAssignmentEmail,
];