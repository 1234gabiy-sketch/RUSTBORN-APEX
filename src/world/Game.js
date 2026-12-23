import * as THREE from 'three';
import { io } from 'socket.io-client';
import { InputController } from '../controls/InputController.js';

const API = import.meta.env.VITE_SERVER_URL || (location.hostname === 'localhost' ? 'http://localhost:3001' : location.origin);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x89949a);
    this.scene.fog = new THREE.Fog(0x89949a, 38, 145);
    this.camera = new THREE.PerspectiveCamera(76, innerWidth / innerHeight, 0.1, 260);
    this.camera.position.set(0, 1.7, 7);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.8));
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.clock = new THREE.Clock();
    this.keys = new Set();
    this.yaw = 0;
    this.pitch = 0;
    this.velocityY = 0;
    this.grounded = true;
    this.running = false;
    this.mode = 'solo';
    this.thirdPerson = false;
    this.remotePlayers = new Map();
    this.settings = this.readSettings();
    this.buildWorld();
    this.buildPlayer();
    this.input = new InputController(this);
    this.bindResize();
  }

  readSettings() {
    try { return { volume: 70, sensitivity: 1, quality: 'alto', ...(JSON.parse(localStorage.getItem('ra-settings') || '{}')) }; }
    catch { return { volume: 70, sensitivity: 1, quality: 'alto' }; }
  }
  applySettings(settings) {
    this.settings = { ...this.settings, ...settings };
    localStorage.setItem('ra-settings', JSON.stringify(this.settings));
    const scale = this.settings.quality === 'baixo' ? 1 : this.settings.quality === 'medio' ? 1.35 : 1.8;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, scale));
  }

  buildWorld() {
    const hemi = new THREE.HemisphereLight(0xc9d9e3, 0x40372c, 2.0);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffdfb0, 3.2);
    sun.position.set(-24, 38, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -65; sun.shadow.camera.right = 65;
    sun.shadow.camera.top = 65; sun.shadow.camera.bottom = -65;
    this.scene.add(sun);

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), new THREE.MeshStandardMaterial({ color: 0x77766b, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; this.scene.add(ground);
    const grid = new THREE.GridHelper(240, 120, 0x55584f, 0x68685e);
    grid.position.y = 0.012; this.scene.add(grid);

    const mats = {
      concrete: new THREE.MeshStandardMaterial({ color: 0x626968, roughness: 0.92 }),
      rust: new THREE.MeshStandardMaterial({ color: 0x75452f, roughness: 0.8 }),
      dark: new THREE.MeshStandardMaterial({ color: 0x242d30, roughness: 0.72 }),
      yellow: new THREE.MeshStandardMaterial({ color: 0xb18a3d, roughness: 0.75 }),
    };
    const box = (x, y, z, sx, sy, sz, mat, rot = 0) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
      mesh.position.set(x, y, z); mesh.rotation.y = rot; mesh.castShadow = true; mesh.receiveShadow = true; this.scene.add(mesh);
      return mesh;
    };
    // Ruínas industriais e silos formam uma arena de exploração imediata.
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * Math.PI * 2, r = 28 + (i % 3) * 4;
      box(Math.cos(a) * r, 2.2, Math.sin(a) * r, 5 + (i % 2), 4.4, 4, i % 2 ? mats.concrete : mats.rust, a);
    }
    box(-9, 2.5, -12, 12, 5, 8, mats.dark, 0.2);
    box(11, 1.5, -20, 7, 3, 7, mats.rust, -0.3);
    box(0, 0.7, -4, 8, 1.4, 2, mats.yellow, 0.1);
    for (let i = 0; i < 22; i++) {
      const x = (Math.sin(i * 19.2) * 0.5 + 0.5) * 90 - 45;
      const z = (Math.cos(i * 7.7) * 0.5 + 0.5) * 90 - 45;
      const h = 1.2 + (i % 5) * 0.45;
      box(x, h / 2, z, 1.2 + (i % 3), h, 1.2, i % 3 ? mats.concrete : mats.rust, i);
    }
    const beacon = new THREE.PointLight(0xff5b28, 38, 22);
    beacon.position.set(0, 5, -5); this.scene.add(beacon);
    const beaconMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.55, 1.6, 8), new THREE.MeshStandardMaterial({ color: 0xff5b28, emissive: 0x7d1705, emissiveIntensity: 2 }));
    beaconMesh.position.set(0, 2, -5); this.scene.add(beaconMesh);
    this.beacon = beaconMesh;
  }

  buildPlayer() {
    this.player = new THREE.Group();
    const armor = new THREE.MeshStandardMaterial({ color: 0x303b40, metalness: 0.78, roughness: 0.32 });
    const trim = new THREE.MeshStandardMaterial({ color: 0xb65a32, metalness: 0.55, roughness: 0.38 });
    const visor = new THREE.MeshStandardMaterial({ color: 0x111f28, metalness: 0.8, roughness: 0.12, emissive: 0x12313a, emissiveIntensity: 0.8 });
    const part = (geo, mat, x, y, z, parent = this.player) => {
      const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m;
    };
    part(new THREE.BoxGeometry(0.85, 0.95, 0.48), armor, 0, 1.15, 0);
    part(new THREE.BoxGeometry(0.3, 0.75, 0.32), armor, -0.26, 0.32, 0);
    part(new THREE.BoxGeometry(0.3, 0.75, 0.32), armor, 0.26, 0.32, 0);
    part(new THREE.SphereGeometry(0.42, 20, 16), armor, 0, 2, 0);
    part(new THREE.BoxGeometry(0.58, 0.23, 0.13), trim, 0, 2.08, -0.34);
    part(new THREE.BoxGeometry(0.46, 0.13, 0.08), visor, 0, 1.98, -0.405);
    for (const side of [-1, 1]) {
      part(new THREE.CylinderGeometry(0.13, 0.13, 0.72, 10), armor, side * 0.58, 1.2, 0);
      part(new THREE.SphereGeometry(0.17, 12, 10), trim, side * 0.58, 0.82, 0);
    }
    this.player.position.set(0, 0, 7);
    this.scene.add(this.player);

    // Perspetiva FPS: mão direita livre e emissor/arma especial na esquerda.
    this.weaponRig = new THREE.Group();
    const handMat = new THREE.MeshStandardMaterial({ color: 0x89979b, metalness: 0.75, roughness: 0.3 });
    const weaponMat = new THREE.MeshStandardMaterial({ color: 0x26373e, metalness: 0.8, roughness: 0.25, emissive: 0x0b3845, emissiveIntensity: 0.7 });
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.3, 0.16), handMat);
    hand.position.set(0.37, -0.34, -0.55); this.weaponRig.add(hand);
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.13, 0.52, 10), handMat);
    forearm.rotation.x = -0.6; forearm.position.set(0.38, -0.18, -0.35); this.weaponRig.add(forearm);
    const emitter = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.62), weaponMat);
    emitter.position.set(-0.38, -0.28, -0.52); this.weaponRig.add(emitter);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.42, 12), new THREE.MeshBasicMaterial({ color: 0x35d9ff }));
    core.rotation.x = Math.PI / 2; core.position.set(-0.38, -0.28, -0.82); this.weaponRig.add(core);
    this.camera.add(this.weaponRig);
    this.scene.add(this.camera);
  }

  bindResize() {
    addEventListener('resize', () => {
      this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix();
      this.renderer.setSize(innerWidth, innerHeight);
    });
  }

  start(options = {}) {
    this.mode = options.mode || 'solo';
    this.running = true;
    this.player.position.set(0, 0, 7);
    this.yaw = 0; this.pitch = 0;
    if (this.mode === 'multi') this.connect(options);
    else { this.disconnect(); this.onStatus?.('MODO SOLO · SETOR ZERO'); }
    this.thirdPerson = false;
    this.weaponRig.visible = true;
    if (!this.isMobile()) this.canvas.requestPointerLock?.();
    this.input.enable();
  }
  stop() {
    this.running = false; this.input.disable();
    document.exitPointerLock?.(); this.disconnect();
  }
  isMobile() { return matchMedia('(pointer: coarse)').matches || innerWidth < 760; }
  toggleView() {
    this.thirdPerson = !this.thirdPerson;
    this.weaponRig.visible = !this.thirdPerson;
    this.onStatus?.(this.thirdPerson ? 'CÂMARA EXTERNA · AVATAR APEX' : 'CÂMARA FPS · SETOR ZERO');
  }

  connect(options) {
    this.disconnect();
    this.socket = io(API, { transports: ['websocket', 'polling'] });
    this.socket.on('connect', () => {
      const event = options.roomCode ? 'room:join' : 'room:create';
      const payload = { code: options.roomCode, name: options.name || 'PILOTO', difficulty: options.difficulty, pvp: options.pvp };
      this.socket.emit(event, payload, (result) => {
        if (!result?.ok) { this.onStatus?.(result?.error || 'Não foi possível entrar na sala.'); return; }
        this.roomCode = result.room.code;
        this.onStatus?.(`SALA ${this.roomCode} · ${result.room.difficulty.toUpperCase()} · ${result.room.pvp ? 'PVP ON' : 'PVP OFF'}`);
      });
    });
    this.socket.on('room:joined', (room) => { this.selfId = room.selfId; this.syncRemotePlayers(room.players); this.onPlayers?.(room.players); });
    this.socket.on('player:joined', (p) => { this.addRemotePlayer(p); });
    this.socket.on('player:moved', (p) => { const r = this.remotePlayers.get(p.id); if (r) { r.position.set(p.position.x, 0, p.position.z); r.rotation.y = p.rotation; } });
    this.socket.on('player:left', ({ id }) => { const r = this.remotePlayers.get(id); if (r) { this.scene.remove(r); this.remotePlayers.delete(id); } });
    this.socket.on('disconnect', () => this.onStatus?.('LIGAÇÃO PERDIDA · A TENTAR RECUPERAR'));
  }
  syncRemotePlayers(players = []) { for (const p of players) if (p.id !== this.selfId) this.addRemotePlayer(p); }
  addRemotePlayer(p) {
    if (this.remotePlayers.has(p.id)) return;
    const mesh = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.25, 0.42), new THREE.MeshStandardMaterial({ color: 0x52636a, metalness: 0.7 }));
    body.position.y = 1.05; mesh.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10), new THREE.MeshStandardMaterial({ color: 0x9b5937, metalness: 0.5 }));
    head.position.y = 1.95; mesh.add(head);
    mesh.position.set(p.position?.x || 0, 0, p.position?.z || 0);
    this.scene.add(mesh); this.remotePlayers.set(p.id, mesh);
  }
  disconnect() {
    if (this.socket) { this.socket.removeAllListeners(); this.socket.disconnect(); this.socket = null; }
    for (const mesh of this.remotePlayers.values()) this.scene.remove(mesh);
    this.remotePlayers.clear(); this.roomCode = null;
  }

  look(dx, dy) {
    const sensitivity = Number(this.settings.sensitivity) || 1;
    this.yaw -= dx * 0.002 * sensitivity;
    this.pitch = clamp(this.pitch - dy * 0.002 * sensitivity, -1.35, 1.35);
  }
  jump() { if (this.grounded) { this.velocityY = 7.2; this.grounded = false; } }

  update(dt) {
    if (!this.running) return;
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const move = new THREE.Vector3();
    if (this.keys.has('KeyW') || this.input.moveY < -0.15) move.add(forward);
    if (this.keys.has('KeyS') || this.input.moveY > 0.15) move.sub(forward);
    if (this.keys.has('KeyD') || this.input.moveX > 0.15) move.add(right);
    if (this.keys.has('KeyA') || this.input.moveX < -0.15) move.sub(right);
    if (move.lengthSq()) move.normalize().multiplyScalar(7.5 * dt);
    this.player.position.add(move);
    this.player.position.x = clamp(this.player.position.x, -112, 112);
    this.player.position.z = clamp(this.player.position.z, -112, 112);
    this.velocityY -= 19 * dt;
    this.player.position.y += this.velocityY * dt;
    if (this.player.position.y <= 0) { this.player.position.y = 0; this.velocityY = 0; this.grounded = true; }
    this.player.rotation.y = this.yaw;
    if (this.keys.has('KeyV') && !this.viewKeyDown) { this.viewKeyDown = true; this.toggleView(); }
    if (!this.keys.has('KeyV')) this.viewKeyDown = false;
    if (this.thirdPerson) {
      const back = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      const target = this.player.position.clone().add(new THREE.Vector3(0, 1.55, 0));
      this.camera.position.copy(target).addScaledVector(back, 4.8);
      this.camera.lookAt(target);
    } else {
      this.camera.position.set(this.player.position.x, this.player.position.y + 1.7, this.player.position.z);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = this.yaw; this.camera.rotation.x = this.pitch;
    }
    this.weaponRig.position.y = Math.sin(performance.now() * 0.004) * 0.012;
    this.beacon.rotation.y += dt * 0.7;
    if (this.socket?.connected) {
      this.networkTick = (this.networkTick || 0) + dt;
      if (this.networkTick > 0.05) {
        this.networkTick = 0;
        this.socket.emit('player:update', { position: this.camera.position, rotation: this.yaw });
      }
    }
  }

  animate = () => {
    requestAnimationFrame(this.animate);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.update(dt);
    this.renderer.render(this.scene, this.camera);
  };
}