const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');
const crypto = require('crypto');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.use(express.static(path.join(__dirname, 'public')));

const rooms = new Map();

function genRoomId() {
  return crypto.randomBytes(3).toString('hex').toUpperCase(); 
}

wss.on('connection', (ws) => {
  ws.roomId = null;
  ws.role = null;

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    if (msg.type === 'create') {
      const roomId = genRoomId();
      rooms.set(roomId, { host: ws, viewer: null });
      ws.roomId = roomId;
      ws.role = 'host';
      ws.send(JSON.stringify({ type: 'created', roomId }));
      return;
    }

    if (msg.type === 'join') {
      const room = rooms.get(msg.roomId);
      if (!room) {
        ws.send(JSON.stringify({ type: 'error', message: 'Комната не найдена' }));
        return;
      }
      if (room.viewer) {
        ws.send(JSON.stringify({ type: 'error', message: 'Комната уже занята' }));
        return;
      }
      room.viewer = ws;
      ws.roomId = msg.roomId;
      ws.role = 'viewer';

      room.host.send(JSON.stringify({ type: 'viewer-joined' }));
      ws.send(JSON.stringify({ type: 'joined', roomId: msg.roomId }));
      return;
    }

    if (['offer', 'answer', 'ice', 'stream-stopped'].includes(msg.type)) {
      const room = rooms.get(ws.roomId);
      if (!room) return;

      const target = ws.role === 'host' ? room.viewer : room.host;
      if (target && target.readyState === WebSocket.OPEN) {
        target.send(JSON.stringify(msg));
      }
      return;
    }
  });

  ws.on('close', () => {
    if (!ws.roomId) return;
    const room = rooms.get(ws.roomId);
    if (!room) return;

    if (ws.role === 'host') {
      if (room.viewer) {
        room.viewer.send(JSON.stringify({ type: 'host-left' }));
        room.viewer.roomId = null;
      }
      rooms.delete(ws.roomId);
    } else {
      room.viewer = null;
      if (room.host.readyState === WebSocket.OPEN) {
        room.host.send(JSON.stringify({ type: 'viewer-left' }));
      }
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`🚀 Seam Cloud server running on http://localhost:${PORT}`);
});