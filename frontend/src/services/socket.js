import { io } from 'socket.io-client';
import { getToken } from './auth';
import { apiBaseUrl } from './api';

let socket = null;

export function getSocket() {
  if (socket) {
    // Refusé par le serveur (ex. créé sur la page de connexion, avant le jeton) : Socket.IO
    // ne retente plus de lui-même. On relance la même instance pour garder ses écouteurs.
    if (!socket.connected && !socket.active) socket.connect();
    return socket;
  }
  socket = io(apiBaseUrl || undefined, {
    // Relu à chaque tentative : le jeton obtenu à la connexion est pris en compte.
    auth: (cb) => cb({ token: getToken() }),
    withCredentials: true,
    reconnection: true,
  });
  return socket;
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}
