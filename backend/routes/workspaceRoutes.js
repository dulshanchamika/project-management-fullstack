import express from 'express';
import { addMember, getUserWorkspaces, updateMemberRole } from '../controllers/workspaceController.js';
import { getWorkspaceAuditLogs } from '../controllers/auditLogController.js';

const workspaceRouter = express.Router();

workspaceRouter.get('/', getUserWorkspaces);
workspaceRouter.post('/add-member', addMember);
workspaceRouter.patch('/:workspaceId/members/:memberId/role', updateMemberRole);
workspaceRouter.get('/:workspaceId/audit-logs', getWorkspaceAuditLogs);

export default workspaceRouter;