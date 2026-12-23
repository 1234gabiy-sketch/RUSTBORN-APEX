import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { randomBytes } from 'node:crypto';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));
app.get('/health', (_req, res) => res.json({ ok: true, game: 'RUSTBORN: APEX' }));

const httpServer = createServer(app);
const allowedOrigin = process.env.CLIENT_ORIGIN?.split(',').map((v) => v.trim()).filter(Boolean) ?? true;
const io = new Server(httpServer, {
  cors: { origin: allowedOrigin, methods: ['GET', 'POST'] },
  transports: ['websocket', 'polling'],
});

const rooms = new Map();
const makeCode = () => randomBytes(3).toString('hex').toUpperCase();

function publicRoom(room) {
  return {
    code: room.code,
    difficulty: room.difficulty,
    pvp: room.pvp,
    players: [...room.players.values()].map(({ id, name, position, rotation, loadoutIndex, health }) => ({ id, name, position, rotation, loadoutIndex, health })),
    count: room.players.size,
    maxPlayers: 10,
  };
}

function roomList() {
  return [...rooms.values()].filter((r) => r.players.size < 10).map(publicRoom);
}

io.on('connection', (socket) => {
  socket.emit('rooms:list', roomList());

  socket.on('rooms:list:request', () => socket.emit('rooms:list', roomList()));

  socket.on('room:create', (payload = {}, reply = () => {}) => {
    const difficulty = ['facil', 'normal', 'dificil', 'apocalipse'].includes(payload.difficulty) ? payload.difficulty : 'normal';
    let code = makeCode();
    while (rooms.has(code)) code = makeCode();
    const room = { code, difficulty, pvp: Boolean(payload.pvp), players: new Map() };
    rooms.set(code, room);
    joinRoom(socket, room, payload.name);
    reply({ ok: true, room: publicRoom(room) });
    io.emit('rooms:list', roomList());
  });

  socket.on('room:join', (payload = {}, reply = () => {}) => {
    const code = String(payload.code ?? '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) return reply({ ok: false, error: 'Sala não encontrada.' });
    if (room.players.size >= 10) return reply({ ok: false, error: 'Sala cheia (10 jogadores).' });
    joinRoom(socket, room, payload.name);
    reply({ ok: true, room: publicRoom(room) });
    io.emit('rooms:list', roomList());
  });

  socket.on('player:update', (state = {}) => {
    const room = rooms.get(socket.data.roomCode);
    const player = room?.players.get(socket.id);
    if (!player) return;
    if (state.position && [state.position.x, state.position.y, state.position.z].every(Number.isFinite)) {
      player.position = { x: state.position.x, y: state.position.y, z: state.position.z };
    }
    if (Number.isFinite(state.rotation)) player.rotation = state.rotation;
    socket.to(room.code).emit('player:moved', { id: socket.id, position: player.position, rotation: player.rotation });
  });

  socket.on('disconnect', () => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    if (!room) return;
    room.players.delete(socket.id);
    socket.to(code).emit('player:left', { id: socket.id });
    if (room.players.size === 0) rooms.delete(code);
    io.emit('rooms:list', roomList());
  });
});

function joinRoom(socket, room, requestedName) {
  const name = String(requestedName ?? 'PILOTO').trim().slice(0, 18) || 'PILOTO';
  const used = new Set([...room.players.values()].map((p) => p.loadoutIndex));
  let loadoutIndex = 0; while (used.has(loadoutIndex) && loadoutIndex < 10) loadoutIndex++;
  const player = { id: socket.id, name, position: { x: 0, y: 1.7, z: 7 }, rotation: 0, loadoutIndex, health: 100, lastAttackAt: 0 };
  room.players.set(socket.id, player);
  socket.data.roomCode = room.code;
  socket.join(room.code);
  socket.emit('room:joined', { ...publicRoom(room), selfId: socket.id });
  socket.to(room.code).emit('player:joined', player);
}

const port = Number(process.env.PORT) || 3001;
httpServer.listen(port, '0.0.0.0', () => {
  console.log(`[RUSTBORN:APEX] Socket.IO ativo em :${port}`);
});