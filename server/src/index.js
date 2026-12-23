import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { randomBytes } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));
app.get('/health', (_req, res) => res.json({ ok: true, game: 'RUSTBORN: APEX' }));

const clientDist = resolve(dirname(fileURLToPath(import.meta.url)), '../../dist');
app.use(express.static(clientDist));
app.get(/.*/, (_req, res) => res.sendFile(resolve(clientDist, 'index.html')));

const httpServer = createServer(app);
const allowedOrigin = process.env.CLIENT_ORIGIN?.split(',').map((v) => v.trim()).filter(Boolean) ?? true;
const io = new Server(httpServer, {
  cors: { origin: allowedOrigin, methods: ['GET', 'POST'] },
  transports: ['websocket', 'polling'],
  pingInterval: 10000,
  pingTimeout: 20000,
});

const rooms = new Map();
const makeCode = () => randomBytes(3).toString('hex').toUpperCase();
const RESOURCE_TYPES = new Set(['ferro', 'cobre', 'sucata', 'cristal']);
const BUILD_COST = {
  wall: { ferro: 4, sucata: 2 },
  floor: { ferro: 2, sucata: 2 },
  door: { ferro: 3, sucata: 3 },
  window: { ferro: 2, cristal: 1 },
};
const WEAPON_DAMAGE = [24, 30, 18, 27, 21, 28, 20, 16, 32, 26];
const WEAPON_COOLDOWN = [600, 750, 450, 675, 525, 700, 500, 400, 800, 650];
const WEAPON_RANGE = [4, 4, 34, 4.2, 4, 4, 4, 3, 3, 8];
const RESOURCE_SPOTS = {
  ferro: [[7,-15],[-18,9],[31,17],[-39,-8],[50,24]],
  cobre: [[18,-34],[-52,-42],[42,52],[-26,48]],
  sucata: [[-8,-24],[25,-7],[-34,28],[55,-18],[4,48],[-58,12]],
  cristal: [[48,-51],[-49,54]],
};
const RESOURCE_LOOKUP = new Map(Object.entries(RESOURCE_SPOTS).flatMap(([type, spots]) => spots.map(([x,z]) => ['node-'+type+'-'+x+'-'+z,{type,position:{x,y:0,z},amount:type==='cristal'?1:3}])));
for(let i=0;i<16;i++){const x=Math.sin(i*12.7)*65,z=Math.cos(i*8.3)*65;RESOURCE_LOOKUP.set('pickup-'+i,{type:'sucata',position:{x,y:0,z},amount:2,pickup:true});}

function cleanPosition(value) {
  if (!value || ![value.x, value.y, value.z].every(Number.isFinite)) return null;
  if (Math.abs(value.x) > 125 || Math.abs(value.z) > 125 || Math.abs(value.y) > 30) return null;
  return { x: value.x, y: value.y, z: value.z };
}
function distance(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
function publicPlayer(player) {
  return {
    id: player.id, name: player.name, position: player.position, rotation: player.rotation,
    loadoutIndex: player.loadoutIndex, health: player.health, connected: player.connected,
    vehicleId: player.vehicleId || null,
  };
}
function publicRoom(room) {
  const players = [...room.players.values()].filter((p) => p.connected);
  return {
    code: room.code, difficulty: room.difficulty, pvp: room.pvp,
    players: players.map(publicPlayer), count: players.length, maxPlayers: 10,
  };
}
function roomList() {
  return [...rooms.values()].filter((r) => r.players.size < 10).map(publicRoom);
}
function publicCombat(combat) {
  return {
    enemies: combat.enemies, boss: combat.boss, bossIndex: combat.bossIndex,
    kills: combat.kills, wave: combat.wave, endless: combat.endless, updatedAt: combat.updatedAt,
  };
}
function roomSnapshot(room) {
  return {
    code: room.code, difficulty: room.difficulty, pvp: room.pvp,
    hostId: room.hostId, players: [...room.players.values()].filter((p) => p.connected).map(publicPlayer),
    builds: room.builds, nodes: [...room.nodes.entries()].map(([id, node]) => ({ id, hp: node.hp })), consumedNodes: [...room.consumedNodes], vehicles: Object.fromEntries(Object.entries(room.vehicles).map(([id, vehicle]) => [id, { ...vehicle, occupied: room.vehicleOwners.has(id) }])), combat: publicCombat(room.combat),
  };
}
function sendInventory(player) {
  if (player.socketId) io.to(player.socketId).emit('world:inventory', {
    resources: player.resources, storage: player.storage, upgrades: player.upgrades, health: player.health,
  });
}
function broadcastRoom(room, event, payload) { io.to(room.code).emit(event, payload); }
function createRoom(code, difficulty, pvp) {
  return {
    code, difficulty, pvp, hostId: null, players: new Map(), sessions: new Map(),
    builds: [], nodes: new Map(), consumedNodes: new Set(), vehicleOwners: new Map(),
    vehicles: {
      'moto-0': { id: 'moto-0', kind: 'moto', position: { x: -7, y: 0, z: 13 }, rotation: 0 },
      'buggy-1': { id: 'buggy-1', kind: 'buggy', position: { x: 9, y: 0, z: 15 }, rotation: 0 },
    },
    combat: { enemies: [], boss: null, bossIndex: 0, kills: 0, wave: 1, endless: false, updatedAt: 0, deadIds: new Set() },
  };
}
function attachPlayer(socket, room, player) {
  player.connected = true;
  player.socketId = socket.id;
  player.disconnectedAt = null;
  room.players.set(player.id, player);
  socket.data.roomCode = room.code;
  socket.data.playerId = player.id;
  socket.join(room.code);
  if (!room.hostId) room.hostId = player.id;
  socket.emit('room:joined', { ...roomSnapshot(room), selfId: player.id, sessionToken: player.sessionToken });
  socket.emit('world:sync', roomSnapshot(room));
  sendInventory(player);
  broadcastRoom(room, 'player:joined', publicPlayer(player));
  broadcastRoom(room, 'players:list', [...room.players.values()].filter((p) => p.connected).map(publicPlayer));
}

function joinRoom(socket, room, requestedName) {
  if (room.players.size >= 10) return null;
  const used = new Set([...room.players.values()].map((p) => p.loadoutIndex));
  let loadoutIndex = 0;
  while (used.has(loadoutIndex) && loadoutIndex < 10) loadoutIndex++;
  const id = randomBytes(12).toString('hex');
  const player = {
    id, sessionToken: randomBytes(24).toString('hex'),
    name: String(requestedName ?? 'PILOTO').trim().slice(0, 18) || 'PILOTO',
    position: { x: 0, y: 0, z: 7 }, rotation: 0, lastMoveAt: Date.now(), loadoutIndex,
    weaponLevel: 1, health: 100, connected: true, socketId: socket.id,
    resources: { ferro: 12, cobre: 5, sucata: 14, cristal: 2 },
    storage: { ferro: 0, cobre: 0, sucata: 0, cristal: 0 },
    upgrades: { vida: 100, blindagem: 0, velocidade: 1, energia: 100, arma: 1 },
    lastAttackAt: 0, lastWorldAttackAt: 0,
  };
  room.sessions.set(player.sessionToken, player.id);
  attachPlayer(socket, room, player);
  return player;
}

io.on('connection', (socket) => {
  socket.emit('rooms:list', roomList());
  socket.on('rooms:list:request', () => socket.emit('rooms:list', roomList()));

  socket.on('room:create', (payload = {}, reply = () => {}) => {
    const difficulty = ['facil', 'normal', 'dificil', 'apocalipse'].includes(payload.difficulty) ? payload.difficulty : 'normal';
    let code = makeCode();
    while (rooms.has(code)) code = makeCode();
    const room = createRoom(code, difficulty, Boolean(payload.pvp));
    rooms.set(code, room);
    const player = joinRoom(socket, room, payload.name);
    if (!player) return reply({ ok: false, error: 'Não foi possível criar a sala.' });
    reply({ ok: true, room: publicRoom(room) });
    io.emit('rooms:list', roomList());
  });

  socket.on('room:join', (payload = {}, reply = () => {}) => {
    const code = String(payload.code ?? '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) return reply({ ok: false, error: 'Sala não encontrada.' });
    const player = joinRoom(socket, room, payload.name);
    if (!player) return reply({ ok: false, error: 'Sala cheia (10 jogadores).' });
    reply({ ok: true, room: publicRoom(room) });
    io.emit('rooms:list', roomList());
  });

  socket.on('room:resume', (payload = {}, reply = () => {}) => {
    const code = String(payload.code || '').toUpperCase();
    const room = rooms.get(code);
    const id = room?.sessions.get(String(payload.sessionToken || ''));
    const player = id ? room.players.get(id) : null;
    if (!room || !player || player.connected || Date.now() - (player.disconnectedAt || 0) > 45000) {
      return reply?.({ ok: false, error: 'A sessão já não pode ser recuperada.' });
    }
    attachPlayer(socket, room, player);
    reply?.({ ok: true, room: publicRoom(room) });
    io.emit('rooms:list', roomList());
  });

  socket.on('player:update', (state = {}) => {
    const room = rooms.get(socket.data.roomCode);
    const player = room?.players.get(socket.data.playerId);
    if (!player) return;
    const position = cleanPosition(state.position);
    if (position) { const now=Date.now(), elapsed=Math.max(.05,Math.min(.5,(now-(player.lastMoveAt||now-100))/1000)); const maxStep=(player.vehicleId?16:12)*elapsed+1.5; if(distance(player.position,position)<=maxStep){player.position=position;player.lastMoveAt=now;} }
    if (Number.isFinite(state.rotation)) player.rotation = Math.max(-Math.PI * 8, Math.min(Math.PI * 8, state.rotation));
    if (Number.isInteger(state.loadoutIndex)) player.loadoutIndex = Math.max(0, Math.min(9, state.loadoutIndex));
    socket.to(room.code).emit('player:moved', publicPlayer(player));
  });

  socket.on('world:resource:mine', (payload = {}) => {
    const room = rooms.get(socket.data.roomCode), player = room?.players.get(socket.data.playerId);
    const pos = cleanPosition(payload.position);
    const type = String(payload.type || '');
    const nodeId = String(payload.nodeId || '').slice(0, 80);
    const definition=RESOURCE_LOOKUP.get(nodeId);
    if (!room || !player || !pos || !nodeId || !definition || definition.type!==type || !RESOURCE_TYPES.has(type) || distance(player.position, pos) > 5.5 || distance(definition.position,pos)>.8 || room.consumedNodes.has(nodeId)) return;
    const node = room.nodes.get(nodeId) || { type, hp: definition.pickup ? 1 : 3, position: definition.position, pickup: Boolean(definition.pickup), amount: definition.amount };
    if (node.type !== type || distance(pos, node.position) > 1.5 || node.hp <= 0) return;
    node.hp--;
    room.nodes.set(nodeId, node);
    let collected = 0;
    if (node.hp <= 0) {
      collected = node.amount;
      player.resources[type] = (player.resources[type] || 0) + collected;
      room.nodes.delete(nodeId); room.consumedNodes.add(nodeId);
    }
    socket.emit('world:resource:result', { nodeId, type, hp: node.hp, collected, resources: player.resources });
    broadcastRoom(room, 'world:node:update', { nodeId, hp: node.hp, removed: node.hp <= 0 });
  });

  socket.on('world:inventory:action', (payload = {}) => {
    const room = rooms.get(socket.data.roomCode), player = room?.players.get(socket.data.playerId);
    if (!room || !player) return;
    const furniturePosition = payload.action === 'store' ? { x: 5, z: 4 } : payload.kind === 'weapon' ? { x: -5, z: 4 } : { x: 0, z: -11 };
    if (distance(player.position, furniturePosition) > 3.8) return;
    if (payload.action === 'store') {
      for (const key of RESOURCE_TYPES) { player.storage[key] += player.resources[key]; player.resources[key] = 0; }
    } else if (payload.action === 'upgrade') {
      const kind = String(payload.kind || '');
      if (kind === 'weapon' && player.upgrades.arma < 20 && player.resources.ferro >= 2 && player.resources.sucata >= 2) {
        player.resources.ferro -= 2; player.resources.sucata -= 2; player.upgrades.arma++; player.weaponLevel = player.upgrades.arma;
      } else if (kind === 'armor' && player.resources.cobre >= 2 && player.resources.cristal >= 1) {
        player.resources.cobre -= 2; player.resources.cristal--; player.upgrades.vida += 25; player.upgrades.blindagem += 10; player.health = Math.min(player.upgrades.vida, player.health + 25);
      } else if (kind === 'speed' && player.resources.sucata >= 5) {
        player.resources.sucata -= 5; player.upgrades.velocidade += .15;
      } else { socket.emit('world:action:error', { message: 'RECURSOS INSUFICIENTES OU LIMITE ATINGIDO' }); return; }
    }
    sendInventory(player);
  });

  socket.on('world:build', (payload = {}) => {
    const room = rooms.get(socket.data.roomCode), player = room?.players.get(socket.data.playerId);
    const type = String(payload.type || ''), cost = BUILD_COST[type], position = cleanPosition(payload.position);
    if (!room || !player || !cost || !position || distance(player.position, position) > 5.5) return;
    if (!Object.entries(cost).every(([key, amount]) => (player.resources[key] || 0) >= amount)) {
      socket.emit('world:action:error', { message: 'RECURSOS INSUFICIENTES' }); return;
    }
    for (const [key, amount] of Object.entries(cost)) player.resources[key] -= amount;
    const build = {
      id: randomBytes(10).toString('hex'), type, position,
      rotation: Number.isFinite(payload.rotation) ? payload.rotation : 0,
      ownerId: player.id,
    };
    room.builds.push(build);
    socket.emit('world:inventory', { resources: player.resources, storage: player.storage, upgrades: player.upgrades, health: player.health });
    broadcastRoom(room, 'world:built', build);
  });

  socket.on('world:vehicle:enter', (payload = {}, reply = () => {}) => {
    const room = rooms.get(socket.data.roomCode), player = room?.players.get(socket.data.playerId);
    const vehicle = room?.vehicles[String(payload.vehicleId || '')];
    if (!room || !player || !vehicle || distance(player.position, vehicle.position) > 5 || room.vehicleOwners.has(vehicle.id)) {
      return reply({ ok: false, error: 'Veículo indisponível ou demasiado longe.' });
    }
    room.vehicleOwners.set(vehicle.id, player.id);
    player.vehicleId = vehicle.id;
    broadcastRoom(room, 'world:vehicle:occupied', { vehicleId: vehicle.id, playerId: player.id });
    reply({ ok: true });
  });

  socket.on('world:vehicle:exit', () => {
    const room = rooms.get(socket.data.roomCode), player = room?.players.get(socket.data.playerId);
    if (!room || !player?.vehicleId) return;
    const vehicleId = player.vehicleId;
    room.vehicleOwners.delete(vehicleId);
    player.vehicleId = null;
    broadcastRoom(room, 'world:vehicle:released', { vehicleId, playerId: player.id });
  });

  socket.on('world:vehicle:update', (payload = {}) => {
    const room = rooms.get(socket.data.roomCode), player = room?.players.get(socket.data.playerId);
    const vehicle = room?.vehicles[String(payload.vehicleId || '')];
    const position = cleanPosition(payload.position);
    if (!room || !player || !vehicle || !position || room.vehicleOwners.get(vehicle.id) !== player.id) return;
    const now=Date.now(),elapsed=Math.max(.05,Math.min(.5,(now-(vehicle.lastUpdateAt||now-100))/1000));
    if(distance(vehicle.position,position)>(vehicle.kind==='buggy'?16:13)*elapsed+1.5)return;
    vehicle.position = position;vehicle.lastUpdateAt=now;
    vehicle.rotation = Number.isFinite(payload.rotation) ? payload.rotation : vehicle.rotation;
    broadcastRoom(room, 'world:vehicle:moved', { vehicleId: vehicle.id, position: vehicle.position, rotation: vehicle.rotation, playerId: player.id });
  });

  socket.on('combat:attack', (payload = {}) => {
    const room = rooms.get(socket.data.roomCode);
    const attacker = room?.players.get(socket.data.playerId);
    const target = room?.players.get(String(payload.targetId || ''));
    if (!room?.pvp || !attacker || !target || target.id === attacker.id || !target.connected) return;
    const weapon = Math.max(0, Math.min(9, Number(payload.weapon) || 0));
    if (weapon !== attacker.loadoutIndex) return;
    const now = Date.now();
    if (now - attacker.lastAttackAt < WEAPON_COOLDOWN[weapon]) return;
    attacker.lastAttackAt = now;
    if (distance(attacker.position, target.position) > WEAPON_RANGE[weapon]) return;
    const damage = WEAPON_DAMAGE[weapon] * attacker.weaponLevel;
    broadcastRoom(room, 'player:impact', { targetId: target.id, weapon });
    target.health = Math.max(0, target.health - damage);
    if (target.socketId) io.to(target.socketId).emit('player:damaged', { health: target.health, damage, attacker: attacker.name });
    broadcastRoom(room, 'player:health', { id: target.id, health: target.health });
    if (target.health <= 0) {
      target.health = target.upgrades.vida;
      target.position = { x: 0, y: 0, z: 7 };
      if (target.socketId) io.to(target.socketId).emit('player:respawn', { health: target.health, position: target.position });
    }
  });

  socket.on('combat:world:player-damage', (payload = {}) => {
    const room = rooms.get(socket.data.roomCode), host = room?.players.get(socket.data.playerId);
    const target = room?.players.get(String(payload.targetId || ''));
    if (!room || !host || room.hostId !== host.id || !target || !target.connected) return;
    const damage = Math.max(0, Math.min(100, Number(payload.damage) || 0));
    const absorbed = Math.min(target.upgrades.blindagem, damage * .55);
    target.upgrades.blindagem -= absorbed;
    target.health = Math.max(0, target.health - (damage - absorbed));
    if (target.health <= 0) { target.health = target.upgrades.vida; target.position = { x: 0, y: 0, z: 7 }; }
    if (target.socketId) io.to(target.socketId).emit('player:damaged', { health: target.health, damage, attacker: 'HOSTIL' });
    broadcastRoom(room, 'player:health', { id: target.id, health: target.health, position: target.position });
    sendInventory(target);
  });

  socket.on('combat:world:snapshot', (payload = {}) => {
    const room = rooms.get(socket.data.roomCode);
    const player = room?.players.get(socket.data.playerId);
    if (!room || !player || room.hostId !== player.id || !Array.isArray(payload.enemies)) return;
    const deadIds = room.combat.deadIds || new Set();
    const incomingBoss = payload.boss && !deadIds.has(String(payload.boss.id)) && cleanPosition(payload.boss.position) ? {
      id: String(payload.boss.id).slice(0, 80), name: String(payload.boss.name).slice(0, 40),
      index: Math.max(0, Math.min(4, Number(payload.boss.index) || 0)),
      position: cleanPosition(payload.boss.position),
      hp: Math.max(0, Number(payload.boss.hp) || 0), maxHp: Math.max(1, Number(payload.boss.maxHp) || 1),
    } : null;
    room.combat = {
      deadIds,
      enemies: payload.enemies.slice(0, 40).map((e) => ({
        id: String(e.id).slice(0, 80), position: cleanPosition(e.position),
        hp: Math.max(0, Math.min(100000, Number(e.hp) || 0)),
        maxHp: Math.max(1, Math.min(100000, Number(e.maxHp) || 1)),
        heavy: Boolean(e.heavy), speed: Math.max(0, Math.min(20, Number(e.speed) || 0)),
      })).filter((e) => e.position && !deadIds.has(e.id)),
      boss: incomingBoss,
      bossIndex: Math.max(room.combat.bossIndex || 0, Math.max(0, Math.min(5, Number(payload.bossIndex) || 0))),
      kills: Math.max(room.combat.kills || 0, Math.max(0, Number(payload.kills) || 0)),
      wave: Math.max(room.combat.wave || 1, Math.max(1, Number(payload.wave) || 1)),
      endless: Boolean(room.combat.endless || payload.endless), updatedAt: Date.now(),
    };
    broadcastRoom(room, 'combat:world:snapshot', publicCombat(room.combat));
  });

  socket.on('combat:world:hit', (payload = {}) => {
    const room = rooms.get(socket.data.roomCode), player = room?.players.get(socket.data.playerId);
    if (!room || !player || !payload.targetId) return;
    const now = Date.now(), weapon = Math.max(0, Math.min(9, Number(payload.weapon) || 0));
    if (weapon !== player.loadoutIndex) return;
    if (now - player.lastWorldAttackAt < WEAPON_COOLDOWN[weapon]) return;
    const target = room.combat.enemies.find((e) => e.id === payload.targetId)
      || (room.combat.boss?.id === payload.targetId ? room.combat.boss : null);
    if (!target || distance(player.position, target.position) > WEAPON_RANGE[weapon] + 1.5) return;
    player.lastWorldAttackAt = now;
    broadcastRoom(room, 'combat:world:impact', { targetId: target.id, weapon });
    target.hp = Math.max(0, target.hp - WEAPON_DAMAGE[weapon] * player.weaponLevel);
    if (target.hp <= 0) {
      room.combat.deadIds ||= new Set(); room.combat.deadIds.add(target.id);
      if (target === room.combat.boss) {
        room.combat.bossIndex = Math.min(5, target.index + 1);
        room.combat.boss = null;
        if (room.combat.bossIndex >= 5) room.combat.endless = true;
      } else room.combat.enemies = room.combat.enemies.filter((e) => e.id !== target.id);
      room.combat.kills++;
    }
    broadcastRoom(room, 'combat:world:snapshot', room.combat);
  });

  socket.on('disconnect', () => {
    const code = socket.data.roomCode, room = rooms.get(code);
    const player = room?.players.get(socket.data.playerId);
    if (!room || !player) return;
    player.connected = false;
    player.socketId = null;
    if (player.vehicleId) {
      room.vehicleOwners.delete(player.vehicleId);
      broadcastRoom(room, 'world:vehicle:released', { vehicleId: player.vehicleId, playerId: player.id });
      player.vehicleId = null;
    }
    if (room.hostId === player.id) { room.hostId = [...room.players.values()].find((p) => p.connected)?.id || null; broadcastRoom(room, 'room:host', { hostId: room.hostId }); }
    broadcastRoom(room, 'player:left', { id: player.id });
    broadcastRoom(room, 'players:list', [...room.players.values()].filter((p) => p.connected).map(publicPlayer));
    setTimeout(() => {
      if (!player.connected && Date.now() - player.disconnectedAt >= 45000) {
        room.players.delete(player.id);
        room.sessions.delete(player.sessionToken);
        if (!room.players.size) rooms.delete(room.code);
        io.emit('rooms:list', roomList());
      }
    }, 45000);
    player.disconnectedAt = Date.now();
    io.emit('rooms:list', roomList());
  });
});

const port = Number(process.env.PORT) || 3001;
httpServer.listen(port, '0.0.0.0', () => {
  console.log(`[RUSTBORN:APEX] Socket.IO ativo em :${port}`);
});
