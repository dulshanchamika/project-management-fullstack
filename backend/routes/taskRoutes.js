import express from 'express';
import { createTask, deleteTask, getTaskActivities, updateTask } from '../controllers/taskController.js';

const taskRouter = express.Router();

taskRouter.post('/', createTask);
taskRouter.get('/:id/activity', getTaskActivities);
taskRouter.put('/:id', updateTask);
taskRouter.post('/delete', deleteTask);

export default taskRouter;