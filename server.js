// relay/server.js
// Simple WebSocket relay server — pairs one "host" with one or more "controllers"
// Deploy on Railway: https://railway.app
// Run locally: node server.js

const http = require('http');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8080;

// Railway requires a real HTTP server (it health-checks via HTTP before routing WS)
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('RemoteControl Relay OK\n');
});

const wss = new WebSocketServer({ server });
server.listen(PORT, () => {
  console.log(`[relay] HTTP+WS relay running on port ${PORT}`);
});

// rooms[roomCode] = { host: ws|null, controllers: Set<ws> }
const rooms = {};

function getRoom(code) {
  if (!rooms[code]) rooms[code] = { host: null, controllers: new Set() };
  return rooms[code];
}

wss.on('connection', (ws) => {
  let myRoom = null;
  let myRole = null;

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    // Registration handshake
    if (msg.type === 'register') {
      myRoom = msg.room;
      myRole = msg.role; // 'host' or 'controller'
      const room = getRoom(myRoom);

      if (myRole === 'host') {
        room.host = ws;
        ws.send(JSON.stringify({ type: 'registered', role: 'host', room: myRoom }));
        console.log(`[relay] Host joined room: ${myRoom}`);
      } else {
        room.controllers.add(ws);
        ws.send(JSON.stringify({ type: 'registered', role: 'controller', room: myRoom }));
        console.log(`[relay] Controller joined room: ${myRoom}`);
      }
      return;
    }

    // Forward commands: controller → host
    if (myRole === 'controller' && myRoom) {
      const room = rooms[myRoom];
      if (room && room.host && room.host.readyState === 1) {
        room.host.send(raw.toString());
      }
    }

    // Forward feedback: host → controllers (e.g. screenshot, page title)
    if (myRole === 'host' && myRoom) {
      const room = rooms[myRoom];
      if (room) {
        for (const ctrl of room.controllers) {
          if (ctrl.readyState === 1) ctrl.send(raw.toString());
        }
      }
    }
  });

  ws.on('close', () => {
    if (!myRoom || !rooms[myRoom]) return;
    const room = rooms[myRoom];
    if (myRole === 'host') {
      room.host = null;
      console.log(`[relay] Host left room: ${myRoom}`);
    } else {
      room.controllers.delete(ws);
      console.log(`[relay] Controller left room: ${myRoom}`);
    }
  });
});

console.log(`[relay] WebSocket relay running on ws://localhost:${PORT}`);
