import express from 'express';
import { addMember, createProject, deleteProject, updateMemberRole, updateProject } from '../controllers/projectController.js';
import { getProjectMessages, postProjectMessage } from '../controllers/projectMessageController.js';
import { getProjectAttachments } from '../controllers/attachmentController.js';

const projectRouter = express.Router();

projectRouter.post('/', createProject);
projectRouter.put('/', updateProject);
projectRouter.delete('/:id', deleteProject);
projectRouter.post('/:projectId/addMember', addMember);
projectRouter.patch('/:projectId/members/:memberId/role', updateMemberRole);

// Project Chat / Discussion
projectRouter.get('/:projectId/messages', getProjectMessages);
projectRouter.post('/:projectId/messages', postProjectMessage);

// Project-level Files Browser
projectRouter.get('/:projectId/files', getProjectAttachments);

export default projectRouter;