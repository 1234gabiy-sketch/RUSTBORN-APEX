import assert from 'node:assert/strict';
import { stepVehicle } from '../src/world/VehiclePhysics.js';

const advance=(state,controls,steps=10,dt=.1,obstacles=[])=>{
  let next={...state};
  for(let i=0;i<steps;i++)next={...next,...stepVehicle(next,controls,dt,obstacles)};
  return next;
};

const start={x:0,z:0,rotation:0,speed:0,kind:'buggy'};
const accelerated=advance(start,{throttle:1,steering:0},10);
assert.ok(accelerated.speed>5,'W acelera o buggy');
assert.ok(accelerated.z<0,'o veículo avança para a frente');

const reversed=advance({...accelerated},{throttle:-1,steering:0},30);
assert.ok(reversed.speed<0,'S trava e permite marcha-atrás');
assert.ok(reversed.z>accelerated.z,'o veículo consegue recuar');

const turning=advance({...accelerated},{throttle:1,steering:1},8);
assert.notEqual(turning.rotation,accelerated.rotation,'A/D alteram a direção');

const obstacle=[{x:0,z:-.5,halfX:3,halfZ:3}];
const collision=stepVehicle(start,{throttle:1,steering:0},.1,obstacle);
assert.equal(collision.blocked,true,'colisão deteta obstáculos');
assert.equal(collision.x,start.x,'colisão impede atravessar obstáculo');
assert.equal(collision.z,start.z,'colisão impede atravessar obstáculo');

const bounded=advance({...start,x:123.9,z:123.9},{throttle:1,steering:0},20);
assert.ok(Math.abs(bounded.x)<=124&&Math.abs(bounded.z)<=124,'veículo respeita os limites do mapa');

const moto=advance({...start,kind:'moto'},{throttle:1,steering:0},10);
assert.ok(moto.speed>0&&moto.speed<=15,'moto tem limite de velocidade próprio');

console.log('PASS aceleração e avanço');
console.log('PASS travagem e marcha-atrás');
console.log('PASS direção');
console.log('PASS colisões');
console.log('PASS limites do mapa');
console.log('PASS perfil de velocidade da moto');
