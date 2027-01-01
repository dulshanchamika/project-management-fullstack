import { Server } from 'socket.io';
import { verifyToken } from '@clerk/express';

let ioInstance = null;

export function initSocket(httpServer) {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: process.env.FRONTEND_URL || true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      credentials: true,
    },
  });

  // Authenticate socket connections via Clerk bearer token when provided
  ioInstance.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, '');

      if (!token) {
        return next(new Error('Authentication required'));
      }

      const verified = await verifyToken(token, {
        secretKey: process.env.CLERK_SECRET_KEY,
      });

      if (!verified?.sub) {
        return next(new Error('Invalid authentication token'));
      }

      socket.userId = verified.sub;
      return next();
    } catch (error) {
      return next(new Error('Socket auth failed'));
    }
  });

  ioInstance.on('connection', (socket) => {
    if (socket.userId) {
      socket.join(`user:${socket.userId}`);
    }

    socket.on('join:workspace', (workspaceId) => {
      if (workspaceId) socket.join(`workspace:${workspaceId}`);
    });

    socket.on('leave:workspace', (workspaceId) => {
      if (workspaceId) socket.leave(`workspace:${workspaceId}`);
    });

    socket.on('join:project', (projectId) => {
      if (projectId) socket.join(`project:${projectId}`);
    });

    socket.on('leave:project', (projectId) => {
      if (projectId) socket.leave(`project:${projectId}`);
    });
  });

  return ioInstance;
}

export function getIO() {
  return ioInstance;
}

export function emitToUser(userId, event, payload) {
  if (!ioInstance || !userId) return;
  ioInstance.to(`user:${userId}`).emit(event, payload);
}

export function emitToWorkspace(workspaceId, event, payload) {
  if (!ioInstance || !workspaceId) return;
  ioInstance.to(`workspace:${workspaceId}`).emit(event, payload);
}

export function emitToProject(projectId, event, payload) {
  if (!ioInstance || !projectId) return;
  ioInstance.to(`project:${projectId}`).emit(event, payload);
}
