const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const dir = __dirname;
const rooms = new Map(); // id → [wsA, wsB]

function mkId(){ return Math.random().toString(36).slice(2,8).toUpperCase(); }

const server = http.createServer((req, res) => {
  let p = req.url.split('?')[0];
  if(p === '/') p = '/snake-cursor-hunt.html';
  const fp = path.join(dir, p.slice(1));
  try {
    const data = fs.readFileSync(fp);
    const mime = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json'};
    res.writeHead(200, {'Content-Type': mime[path.extname(fp)] || 'application/octet-stream', 'Cache-Control':'no-cache'});
    res.end(data);
  } catch { res.writeHead(404); res.end('Not found'); }
});

const wss = new WebSocketServer({ server });

wss.on('connection', ws => {
  ws.room = null;

  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }

    if (m.type === 'create') {
      const id = mkId();
      rooms.set(id, [ws]);
      ws.room = id;
      ws.send(JSON.stringify({ type: 'created', roomId: id }));

    } else if (m.type === 'join') {
      const room = rooms.get(m.roomId);
      if (!room)       { ws.send(JSON.stringify({ type: 'error', msg: 'Room not found. Check the link.' })); return; }
      if (room.length >= 2) { ws.send(JSON.stringify({ type: 'error', msg: 'Room is already full.' })); return; }
      room.push(ws);
      ws.room = m.roomId;
      room[0].send(JSON.stringify({ type: 'start', pid: 0 }));
      ws.send(JSON.stringify({ type: 'start', pid: 1 }));

    } else {
      // Relay everything else to the other player
      if (!ws.room) return;
      const room = rooms.get(ws.room);
      if (!room) return;
      const other = room.find(p => p !== ws);
      if (other && other.readyState === 1) other.send(raw.toString());
    }
  });

  ws.on('close', () => {
    if (!ws.room) return;
    const room = rooms.get(ws.room);
    if (!room) return;
    room.forEach(p => { if (p !== ws && p.readyState === 1) p.send(JSON.stringify({ type: 'partner_left' })); });
    rooms.delete(ws.room);
  });
});

server.listen(3000, () => console.log('http://localhost:3000'));
