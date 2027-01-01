import express from 'express';
import http from 'node:http';
import 'dotenv/config';
import cors from 'cors';
import { clerkMiddleware } from '@clerk/express';
import { serve } from 'inngest/express';
import { inngest, functions } from './inngest/index.js';
import { initSocket } from './configs/socket.js';
import { UPLOADS_DIR } from './middlewares/uploadMiddleware.js';
import workspaceRouter from './routes/workspaceRoutes.js';
import projectRouter from './routes/projectRoutes.js';
import taskRouter from './routes/taskRoutes.js';
import commentRouter from './routes/commentRoutes.js';
import aiRouter from './routes/aiRoutes.js';
import notificationRouter from './routes/notificationRoutes.js';
import { protect } from './middlewares/authMiddleware.js';

const app = express();
const server = http.createServer(app);
initSocket(server);

app.use(express.json());
app.use(cors());
app.use(clerkMiddleware());
app.use('/uploads', express.static(UPLOADS_DIR));

app.get('/', (req, res) => res.send('Server is live!'));
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'nexora-backend',
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/inngest', serve({ client: inngest, functions }));

// Routes
app.use('/api/workspaces', protect, workspaceRouter);
app.use('/api/projects', protect, projectRouter);
app.use('/api/tasks', protect, taskRouter);
app.use('/api/comments', protect, commentRouter);
app.use('/api/ai', protect, aiRouter);
app.use('/api/notifications', protect, notificationRouter);

const PORT = process.env.PORT || 5000;

server.listen(PORT, () => console.log(`Server running on port ${PORT}`));