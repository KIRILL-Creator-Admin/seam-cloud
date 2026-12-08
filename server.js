const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');
const crypto = require('crypto');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.use(express.static(path.join(__dirname, 'public')));

// Комнаты: roomId -> { host: ws, viewers: Set }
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
      rooms.set(roomId, { host: ws, viewers: new Set() });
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
      room.viewers.add(ws);
      ws.roomId = msg.roomId;
      ws.role = 'viewer';

      ws.send(JSON.stringify({ type: 'joined', roomId: msg.roomId, viewersCount: room.viewers.size }));
      room.host.send(JSON.stringify({ type: 'viewer-joined', viewersCount: room.viewers.size }));
      
      // Отправляем зрителю текущее состояние (какая игра запущена)
      if (room.host.game) {
        ws.send(JSON.stringify({ type: 'game-update', game: room.host.game }));
      }
      return;
    }

    const room = rooms.get(ws.roomId);
    if (!room) return;

    // Обновление статуса игры
    if (msg.type === 'game-update') {
      room.host.game = msg.game;
      room.viewers.forEach(viewer => {
        if (viewer.readyState === WebSocket.OPEN) viewer.send(JSON.stringify(msg));
      });
      return;
    }

    // Пересылка WebRTC сигналов
    if (['offer', 'answer', 'ice'].includes(msg.type)) {
      if (msg.targetId) {
        // Отправка конкретному зрителю
        const target = msg.targetId === 'host' ? room.host : Array.from(room.viewers).find(v => v.clientId === msg.targetId);
        if (target && target.readyState === WebSocket.OPEN) target.send(JSON.stringify({ ...msg, senderId: ws.clientId }));
      } else {
        // Рассылка всем
        if (ws.role === 'host') {
          room.viewers.forEach(viewer => {
            if (viewer.readyState === WebSocket.OPEN) viewer.send(JSON.stringify({ ...msg, senderId: 'host' }));
          });
        } else {
          if (room.host.readyState === WebSocket.OPEN) room.host.send(JSON.stringify({ ...msg, senderId: ws.clientId }));
        }
      }
    }
  });

  ws.on('close', () => {
    if (!ws.roomId) return;
    const room = rooms.get(ws.roomId);
    if (!room) return;

    if (ws.role === 'host') {
      room.viewers.forEach(v => v.send(JSON.stringify({ type: 'host-left' })));
      rooms.delete(ws.roomId);
    } else {
      room.viewers.delete(ws);
      room.host.send(JSON.stringify({ type: 'viewer-left', viewersCount: room.viewers.size }));
    }
  });
  
  ws.clientId = crypto.randomBytes(2).toString('hex');
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`🚀 Seam Cloud on ${PORT}`));