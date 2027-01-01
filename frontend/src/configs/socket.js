import { io } from 'socket.io-client';

let socket = null;

export function getSocket() {
  return socket;
}

export async function connectSocket(getToken) {
  if (socket?.connected) return socket;

  try {
    const token = await getToken();
    if (!token) return null;

    if (socket) {
      socket.auth = { token };
      socket.connect();
      return socket;
    }

    socket = io(import.meta.env.VITE_BASEURL, {
      auth: { token },
      transports: ['websocket', 'polling'],
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 2000,
    });

    socket.on('connect_error', (err) => {
      console.warn('Socket connection warning:', err.message);
    });

    return socket;
  } catch (err) {
    console.warn('Socket init warning:', err.message);
    return null;
  }
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}
