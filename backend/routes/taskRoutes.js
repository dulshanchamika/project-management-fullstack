import express from 'express';
import {
  addTaskAssignee,
  addTaskDependency,
  createTask,
  deleteTask,
  getTaskActivities,
  removeTaskAssignee,
  removeTaskDependency,
  updateTask,
} from '../controllers/taskController.js';
import { createSubtask, deleteSubtask, getSubtasks, updateSubtask } from '../controllers/subtaskController.js';
import { addAttachment, deleteAttachment, getAttachments } from '../controllers/attachmentController.js';
import { createTimeEntry, deleteTimeEntry, getTimeEntries } from '../controllers/timeEntryController.js';
import { uploadSingle } from '../middlewares/uploadMiddleware.js';

const taskRouter = express.Router();

taskRouter.post('/', createTask);
taskRouter.get('/:id/activity', getTaskActivities);
taskRouter.put('/:id', updateTask);
taskRouter.post('/delete', deleteTask);

// Co-assignees
taskRouter.post('/:id/assignees', addTaskAssignee);
taskRouter.delete('/:id/assignees/:assigneeId', removeTaskAssignee);

// Dependencies
taskRouter.post('/:id/dependencies', addTaskDependency);
taskRouter.delete('/:id/dependencies/:dependsOnTaskId', removeTaskDependency);

// Subtasks
taskRouter.get('/:taskId/subtasks', getSubtasks);
taskRouter.post('/:taskId/subtasks', createSubtask);
taskRouter.patch('/:taskId/subtasks/:subtaskId', updateSubtask);
taskRouter.delete('/:taskId/subtasks/:subtaskId', deleteSubtask);

// Attachments (file upload via multer or JSON link)
const optionalUpload = (req, res, next) => {
  const contentType = req.headers['content-type'] || '';
  if (contentType.includes('multipart/form-data')) {
    return uploadSingle(req, res, (err) => {
      if (err) {
        return res.status(400).json({ message: err.message || 'File upload failed' });
      }
      return next();
    });
  }
  return next();
};

taskRouter.get('/:taskId/attachments', getAttachments);
taskRouter.post('/:taskId/attachments', optionalUpload, addAttachment);
taskRouter.delete('/:taskId/attachments/:attachmentId', deleteAttachment);

// Time Tracking
taskRouter.get('/:taskId/time-entries', getTimeEntries);
taskRouter.post('/:taskId/time-entries', createTimeEntry);
taskRouter.delete('/:taskId/time-entries/:entryId', deleteTimeEntry);

export default taskRouter;