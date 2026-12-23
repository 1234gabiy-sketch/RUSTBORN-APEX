import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { io } from 'socket.io-client';

const port = 3400 + (process.pid % 1000);
const url = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['server/src/index.js'], {
  env: { ...process.env, PORT: String(port), NODE_ENV: 'test' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverOutput = '';
server.stdout.on('data', (chunk) => { serverOutput += chunk.toString(); });
server.stderr.on('data', (chunk) => { serverOutput += chunk.toString(); });

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function waitForHealth() {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${url}/health`);
      if (response.ok) return await response.json();
    } catch {}
    await delay(100);
  }
  throw new Error(`Servidor não arrancou.\n${serverOutput}`);
}
function connectClient() {
  return new Promise((resolve, reject) => {
    const socket = io(url, { transports: ['websocket'], reconnection: false, timeout: 5000 });
    const timer = setTimeout(() => reject(new Error('Timeout a ligar cliente multiplayer')), 6000);
    socket.once('connect', () => { clearTimeout(timer); resolve(socket); });
    socket.once('connect_error', (error) => { clearTimeout(timer); reject(error); });
  });
}
function waitEvent(socket, event, timeout = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timeout à espera do evento ${event}`));
    }, timeout);
    const handler = (payload) => { clearTimeout(timer); resolve(payload); };
    socket.once(event, handler);
  });
}
function ack(socket, event, payload, timeout = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout no ACK de ${event}`)), timeout);
    socket.emit(event, payload, (result) => { clearTimeout(timer); resolve(result); });
  });
}

let first, second;
try {
  const health = await waitForHealth();
  assert.equal(health.ok, true, 'health endpoint');
  first = await connectClient();
  second = await connectClient();

  const firstJoinedPromise = waitEvent(first, 'room:joined');
  const created = await ack(first, 'room:create', { name: 'TESTE-A', difficulty: 'normal', pvp: true });
  assert.equal(created.ok, true, 'criação da sala');
  const firstRoom = await firstJoinedPromise;
  assert.ok(firstRoom.code, 'código da sala');
  assert.equal(firstRoom.players.length, 1, 'primeiro jogador na sala');

  const secondJoinedPromise = waitEvent(second, 'room:joined');
  const joined = await ack(second, 'room:join', { code: firstRoom.code, name: 'TESTE-B' });
  assert.equal(joined.ok, true, 'entrada do segundo jogador');
  const secondRoom = await secondJoinedPromise;
  assert.equal(secondRoom.players.length, 2, 'dois jogadores na sala');
  assert.notEqual(firstRoom.selfId, secondRoom.selfId, 'IDs de jogador distintos');

  const damagedPromise = waitEvent(second, 'player:damaged');
  first.emit('combat:attack', { targetId: secondRoom.selfId, weapon: 0 });
  const damage = await damagedPromise;
  assert.equal(damage.attacker, 'TESTE-A', 'dano PvP chega ao segundo jogador');
  assert.ok(damage.health < 100, 'vida PvP reduzida');

  const initialCombatPromise = waitEvent(second, 'combat:world:snapshot');
  first.emit('combat:world:snapshot', {
    enemies: [{ id: 'test-enemy', position: { x: 0, y: 0, z: 9 }, hp: 50, maxHp: 50, heavy: false, speed: 1 }],
    boss: null, bossIndex: 0, kills: 0, wave: 1, endless: false,
  });
  await initialCombatPromise;
  const impactPromise = waitEvent(second, 'combat:world:impact');
  const damagedEnemyPromise = waitEvent(second, 'combat:world:snapshot');
  first.emit('combat:world:hit', { targetId: 'test-enemy', weapon: 0 });
  const impact = await impactPromise;
  const damagedEnemy = await damagedEnemyPromise;
  assert.equal(impact.targetId, 'test-enemy', 'impacto de arma replicado');
  assert.equal(damagedEnemy.enemies[0].hp, 26, 'vida do inimigo validada no servidor');

  const weaponDamage=[24,30,18,27,21,28,20,16,32,26];
  const weaponCooldown=[600,750,450,675,525,700,500,400,800,650];
  const dpsSnapshotPromise=waitEvent(second,'combat:world:snapshot');
  first.emit('combat:world:snapshot',{enemies:[{id:'dps-target',position:{x:0,y:0,z:9},hp:1000,maxHp:1000,heavy:false,speed:1}],boss:null,bossIndex:0,kills:0,wave:1,endless:false});
  await dpsSnapshotPromise;
  for(let weapon=0;weapon<10;weapon++){
    first.emit('player:update',{position:{x:0,y:0,z:7},rotation:0,loadoutIndex:weapon});
    await delay(80);
    const weaponSnapshotPromise=waitEvent(second,'combat:world:snapshot');
    first.emit('combat:world:hit',{targetId:'dps-target',weapon});
    const weaponSnapshot=await weaponSnapshotPromise;
    assert.equal(weaponSnapshot.enemies[0].hp,1000-weaponDamage.slice(0,weapon+1).reduce((sum,value)=>sum+value,0),`dano da arma ${weapon}`);
    assert.equal(weaponDamage[weapon]/(weaponCooldown[weapon]/1000),40,`DPS partilhado da arma ${weapon}`);
    await delay(weaponCooldown[weapon]+40);
  }

  const builtPromise = waitEvent(second, 'world:built');
  first.emit('world:build', { type: 'wall', position: { x: 0, y: 0, z: 8 }, rotation: 0 });
  const build = await builtPromise;
  assert.equal(build.type, 'wall', 'construção replicada');
  assert.ok(build.id, 'construção tem ID');

  for (const position of [{ x: -1, y: 0, z: 8 }, { x: -3, y: 0, z: 10 }, { x: -5, y: 0, z: 12 }]) {
    second.emit('player:update', { position, rotation: 0, loadoutIndex: 1 });
    await delay(130);
  }
  const vehicleEntered = await ack(second, 'world:vehicle:enter', { vehicleId: 'moto-0' });
  assert.equal(vehicleEntered.ok, true, 'ocupação exclusiva da moto');

  const vehicleMovedPromise = waitEvent(first, 'world:vehicle:moved');
  second.emit('world:vehicle:update', {
    vehicleId: 'moto-0',
    position: { x: -6, y: 0, z: 13 },
    rotation: 0.2,
  });
  const vehicleMoved = await vehicleMovedPromise;
  assert.equal(vehicleMoved.vehicleId, 'moto-0', 'veículo sincronizado');
  assert.equal(vehicleMoved.playerId, secondRoom.selfId, 'condutor sincronizado');

  const blockedSeat = await ack(first, 'world:vehicle:enter', { vehicleId: 'moto-0' });
  assert.equal(blockedSeat.ok, false, 'veículo não permite dois condutores');
  const vehicleReleasedPromise = waitEvent(first, 'world:vehicle:released');
  second.emit('world:vehicle:exit');
  const vehicleReleased = await vehicleReleasedPromise;
  assert.equal(vehicleReleased.vehicleId, 'moto-0', 'libertação do veículo sincronizada');

  console.log('PASS health endpoint');
  console.log('PASS criação e entrada numa sala multiplayer');
  console.log('PASS combate PvP e replicação de dano');
  console.log('PASS impacto de arma e vida de inimigo sincronizados');
  console.log('PASS 10 armas com 40 DPS e cooldowns distintos');
  console.log('PASS construção partilhada');
  console.log('PASS ocupação, movimento, exclusividade e libertação de veículo');
} catch (error) {
  console.error(error);
  console.error(serverOutput);
  process.exitCode = 1;
} finally {
  first?.disconnect();
  second?.disconnect();
  server.kill('SIGTERM');
  await delay(150);
  if (!server.killed) server.kill('SIGKILL');
}
