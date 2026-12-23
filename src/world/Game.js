import * as THREE from 'three';
import { io } from 'socket.io-client';
import { InputController } from '../controls/InputController.js';
import { DamageEffects } from './DamageEffects.js';

const API = import.meta.env.VITE_SERVER_URL || (location.hostname === 'localhost' ? 'http://localhost:3001' : location.origin);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const MATERIALS = ['ferro', 'cobre', 'sucata', 'cristal'];
const BUILD_COST = { wall: { ferro: 4, sucata: 2 }, floor: { ferro: 2, sucata: 2 }, door: { ferro: 3, sucata: 3 }, window: { ferro: 2, cristal: 1 } };
const LOADOUTS = [
  { name: 'FACÃO', color: 0xe64b42, style: 'CORTE RÁPIDO', damage: 24, cooldown: .6, range: 3.2, kind: 'melee' },
  { name: 'MARTELO PESADO', color: 0x4d8fe8, style: 'IMPACTO', damage: 30, cooldown: .75, range: 3.1, kind: 'melee' },
  { name: 'PISTOLA', color: 0x54c878, style: 'DISPARO PRECISO', damage: 18, cooldown: .45, range: 34, kind: 'ranged' },
  { name: 'TRIDENTE', color: 0xe5cf43, style: 'ESTOCADA', damage: 27, cooldown: .675, range: 4.2, kind: 'melee' },
  { name: 'SABRE DE LUZ', color: 0xa66be8, style: 'CORTE ENERGÉTICO', damage: 21, cooldown: .525, range: 3.8, kind: 'melee' },
  { name: 'ESPADA LONGA', color: 0xe98c43, style: 'CORTE AMPLO', damage: 28, cooldown: .7, range: 3.7, kind: 'melee' },
  { name: 'KATANA', color: 0xe8e8e8, style: 'CORTE VELOZ', damage: 20, cooldown: .5, range: 3.5, kind: 'melee' },
  { name: 'MÃO DE TITÂNIO', color: 0x9ca5aa, style: 'PUNHO CINÉTICO', damage: 16, cooldown: .4, range: 2.8, kind: 'melee' },
  { name: 'MOTOSSERRA', color: 0x25292b, style: 'SERRA CONTÍNUA', damage: 32, cooldown: .8, range: 2.7, kind: 'melee' },
  { name: 'LANÇA-CHAMAS', color: 0x37d5dc, style: 'JATO TÉRMICO', damage: 26, cooldown: .65, range: 8, kind: 'flame' },
];
const BOSS_NAMES = ['TITAN', 'ARACHNEX', 'IRONFANG', 'SKYREAPER', 'APEX PRIME'];
const DIFFICULTY_SCALE = { facil: .75, normal: 1, dificil: 1.45, apocalipse: 2.1 };

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x89949a);
    this.scene.fog = new THREE.Fog(0x89949a, 42, 180);
    this.camera = new THREE.PerspectiveCamera(76, innerWidth / innerHeight, 0.1, 320);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !this.isMobile(), powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.isMobile() ? 1.25 : 1.6));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.shadowMap.enabled = !this.isMobile();
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.clock = new THREE.Clock();
    this.keys = new Set();
    this.yaw = 0; this.pitch = 0; this.velocityY = 0; this.grounded = true;
    this.running = false; this.mode = 'solo'; this.thirdPerson = false;
    this.remotePlayers = new Map(); this.remoteTargets = new Map(); this.hostId = null; this.isRoomHost = false; this.networkSessionToken = null; this.networkSnapshotClock = 0; this.resources = { ferro: 12, cobre: 5, sucata: 14, cristal: 2 };
    this.storage = { ferro: 0, cobre: 0, sucata: 0, cristal: 0 };
    this.upgrades = { vida: 100, blindagem: 0, velocidade: 1, energia: 100, arma: 1 };
    this.health = 100; this.buildType = 'wall'; this.buildMode = false; this.inVehicle = null;
    this.difficulty = 'normal'; this.pvp = false; this.loadoutIndex = 0; this.attackCooldown = 0; this.enemies = []; this.boss = null; this.bossIndex = 0; this.kills = 0; this.wave = 1; this.endless = false; this.combatClock = 0;
    this.nodes = []; this.npcs = []; this.vehicles = []; this.furniture = [];
    this.settings = this.readSettings();
    this.buildWorld(); this.buildPlayer(); this.buildResources(); this.buildNPCs(); this.buildFurniture(); this.buildVehicles(); this.buildCombat();
    this.damageEffects = new DamageEffects(this.scene);
    this.input = new InputController(this);
    this.bindResize(); this.bindWorldActions();
    this.onHUD?.();
  }

  readSettings() {
    try { return { volume: 70, sensitivity: 1, quality: 'alto', ...(JSON.parse(localStorage.getItem('ra-settings') || '{}')) }; }
    catch { return { volume: 70, sensitivity: 1, quality: 'alto' }; }
  }
  applySettings(settings) {
    this.settings = { ...this.settings, ...settings };
    localStorage.setItem('ra-settings', JSON.stringify(this.settings));
    const scale = this.settings.quality === 'baixo' ? 1 : this.settings.quality === 'medio' ? 1.35 : 1.8;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, scale, this.isMobile()?1.25:1.8));this.renderer.shadowMap.enabled=this.settings.quality!=='baixo'&&!this.isMobile();
  }

  buildWorld() {
    this.scene.add(new THREE.HemisphereLight(0xc9d9e3, 0x40372c, 2));
    const sun = new THREE.DirectionalLight(0xffdfb0, 3.2);
    sun.position.set(-24, 38, 18); sun.castShadow = true; sun.shadow.mapSize.set(this.isMobile()?512:2048, this.isMobile()?512:2048);
    sun.shadow.camera.left = -75; sun.shadow.camera.right = 75; sun.shadow.camera.top = 75; sun.shadow.camera.bottom = -75;
    this.scene.add(sun);
    const groundCanvas=document.createElement('canvas');groundCanvas.width=512;groundCanvas.height=512;
    const groundContext=groundCanvas.getContext('2d');
    groundContext.fillStyle='#77766b';groundContext.fillRect(0,0,512,512);
    for(let i=0;i<5200;i++){const shade=70+Math.floor(Math.random()*75);groundContext.fillStyle='rgba('+shade+','+shade+','+(shade-5)+','+(Math.random()*.16)+')';const size=.5+Math.random()*3;groundContext.fillRect(Math.random()*512,Math.random()*512,size,size);}
    for(let i=0;i<34;i++){const x=Math.random()*512,y=Math.random()*512;groundContext.strokeStyle='rgba(25,29,27,.24)';groundContext.lineWidth=.6+Math.random()*1.2;groundContext.beginPath();groundContext.moveTo(x,y);groundContext.lineTo(x+(Math.random()-.5)*70,y+(Math.random()-.5)*70);groundContext.lineTo(x+(Math.random()-.5)*110,y+(Math.random()-.5)*110);groundContext.stroke();}
    const groundTexture=new THREE.CanvasTexture(groundCanvas);groundTexture.colorSpace=THREE.SRGBColorSpace;groundTexture.wrapS=THREE.RepeatWrapping;groundTexture.wrapT=THREE.RepeatWrapping;groundTexture.repeat.set(28,28);groundTexture.anisotropy=Math.min(8,this.renderer.capabilities.getMaxAnisotropy());
    const groundMaterial=new THREE.MeshStandardMaterial({color:0xb3ada0,map:groundTexture,bumpMap:groundTexture,bumpScale:.035,roughness:1});
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), groundMaterial);
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; ground.name = 'ground'; this.scene.add(ground);
    const grid = new THREE.GridHelper(260, 130, 0x55584f, 0x68685e); grid.position.y = .012; this.scene.add(grid);
    const mats = {
      concrete: new THREE.MeshStandardMaterial({ color: 0x626968, roughness: .92 }),
      rust: new THREE.MeshStandardMaterial({ color: 0x75452f, roughness: .8 }),
      dark: new THREE.MeshStandardMaterial({ color: 0x242d30, roughness: .72 }),
      yellow: new THREE.MeshStandardMaterial({ color: 0xb18a3d, roughness: .75 }),
    };
    this.solidObstacles=[];
    const box = (x,y,z,sx,sy,sz,mat,rot=0) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx,sy,sz),mat);
      mesh.position.set(x,y,z); mesh.rotation.y=rot; mesh.castShadow=true; mesh.receiveShadow=true; this.scene.add(mesh);
      const c=Math.abs(Math.cos(rot)),sn=Math.abs(Math.sin(rot));this.solidObstacles.push({x,z,halfX:c*sx/2+sn*sz/2,halfZ:sn*sx/2+c*sz/2});
      return mesh;
    };
    // Três regiões visuais: deserto, charco tóxico e planalto mineral.
    const zone = (x,z,r,color,opacity) => {
      const m = new THREE.Mesh(new THREE.CircleGeometry(r,48),new THREE.MeshStandardMaterial({color,roughness:1,transparent:true,opacity,depthWrite:false}));
      m.rotation.x=-Math.PI/2; m.position.set(x,.025,z); this.scene.add(m);
    };
    zone(-48,-34,32,0xc3a36a,.2); zone(48,-45,30,0x537c62,.23); zone(0,68,34,0x667c91,.2);
    for(let i=0;i<18;i++){const a=i/18*Math.PI*2,r=28+(i%3)*4;box(Math.cos(a)*r,2.2,Math.sin(a)*r,5+(i%2),4.4,4,i%2?mats.concrete:mats.rust,a);}
    box(-9,2.5,-12,12,5,8,mats.dark,.2); box(11,1.5,-20,7,3,7,mats.rust,-.3); box(0,.7,-4,8,1.4,2,mats.yellow,.1);
    for(let i=0;i<28;i++){const x=(Math.sin(i*19.2)*.5+.5)*110-55,z=(Math.cos(i*7.7)*.5+.5)*110-55,h=1.2+(i%5)*.45;box(x,h/2,z,1.2+(i%3),h,1.2,i%3?mats.concrete:mats.rust,i);}
    const beacon=new THREE.PointLight(0xff5b28,38,22);beacon.position.set(0,5,-5);this.scene.add(beacon);
    this.beacon=new THREE.Mesh(new THREE.CylinderGeometry(.35,.55,1.6,8),new THREE.MeshStandardMaterial({color:0xff5b28,emissive:0x7d1705,emissiveIntensity:2}));
    this.beacon.position.set(0,2,-5);this.scene.add(this.beacon);
  }

  buildPlayer() {
    this.player=new THREE.Group();
    const armor=new THREE.MeshStandardMaterial({color:0x303b40,metalness:.82,roughness:.28});
    const trim=new THREE.MeshStandardMaterial({color:0xb65a32,metalness:.62,roughness:.3});
    this.helmetAccent=trim;
    const visor=new THREE.MeshStandardMaterial({color:0x111f28,metalness:.86,roughness:.1,emissive:0x12313a,emissiveIntensity:1});
    const joint=new THREE.MeshStandardMaterial({color:0x141b1e,metalness:.88,roughness:.34});
    const part=(parent,geo,mat,x,y,z)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;};
    const torso=part(this.player,new THREE.BoxGeometry(.84,.9,.48),armor,0,1.22,0);
    part(this.player,new THREE.BoxGeometry(.66,.28,.4),joint,0,.68,0);
    part(this.player,new THREE.BoxGeometry(.22,.68,.22),trim,0,1.2,-.26);
    const head=part(this.player,new THREE.SphereGeometry(.4,24,18),armor,0,2.02,0);
    part(this.player,new THREE.BoxGeometry(.6,.2,.16),trim,0,2.12,-.32);
    part(this.player,new THREE.BoxGeometry(.48,.12,.08),visor,0,2.02,-.39);
    const legs=[-1,1].map(side=>{
      const pivot=new THREE.Group();pivot.position.set(side*.24,.62,0);this.player.add(pivot);
      part(pivot,new THREE.BoxGeometry(.29,.72,.32),armor,0,-.34,0);
      part(pivot,new THREE.BoxGeometry(.34,.18,.48),joint,0,-.68,-.08);
      part(pivot,new THREE.BoxGeometry(.32,.12,.36),trim,0,-.48,-.17);
      return pivot;
    });
    const arms=[-1,1].map(side=>{
      const pivot=new THREE.Group();pivot.position.set(side*.53,1.52,0);this.player.add(pivot);
      part(pivot,new THREE.SphereGeometry(.2,12,10),trim,0,0,0);
      part(pivot,new THREE.BoxGeometry(.24,.56,.25),armor,0,-.34,0);
      part(pivot,new THREE.CylinderGeometry(.13,.11,.46,10),joint,0,-.78,0);
      part(pivot,new THREE.BoxGeometry(.2,.2,.2),trim,0,-1.04,-.02);
      return pivot;
    });
    this.playerAnimation={torso,head,legs,arms,phase:0};
    this.player.userData.animationParts=this.playerAnimation;
    this.player.position.set(0,0,7);this.scene.add(this.player);
    this.weaponRig=new THREE.Group();
    const handMat=new THREE.MeshStandardMaterial({color:0x89979b,metalness:.82,roughness:.26});
    const weaponMat=new THREE.MeshStandardMaterial({color:0x26373e,metalness:.86,roughness:.22,emissive:0x0b3845,emissiveIntensity:.7});
    const hand=new THREE.Mesh(new THREE.BoxGeometry(.16,.3,.16),handMat);hand.position.set(.37,-.34,-.55);this.weaponRig.add(hand);
    const forearm=new THREE.Mesh(new THREE.CylinderGeometry(.095,.13,.52,10),handMat);forearm.rotation.x=-.6;forearm.position.set(.38,-.18,-.35);this.weaponRig.add(forearm);
    const emitter=new THREE.Mesh(new THREE.BoxGeometry(.18,.22,.62),weaponMat);emitter.position.set(-.38,-.28,-.52);this.weaponRig.add(emitter);
    const core=new THREE.Mesh(new THREE.CylinderGeometry(.055,.055,.42,12),new THREE.MeshBasicMaterial({color:0x35d9ff}));core.rotation.x=Math.PI/2;core.position.set(-.38,-.28,-.82);this.weaponRig.add(core);
    this.camera.add(this.weaponRig);this.scene.add(this.camera);this.buildWeaponModel();
  }

  buildWeaponModel() {
    this.weaponModel = new THREE.Group();
    this.weaponRig.add(this.weaponModel);
    this.setLoadout(0, false);
  }
  setLoadout(index, notify = true) {
    this.loadoutIndex = ((index % LOADOUTS.length) + LOADOUTS.length) % LOADOUTS.length;
    const loadout = LOADOUTS[this.loadoutIndex];
    if(this.helmetAccent){this.helmetAccent.color.setHex(loadout.color);this.helmetAccent.emissive.setHex(loadout.color);this.helmetAccent.emissiveIntensity=.22;}
    if (this.weaponModel) {
      this.weaponModel.clear();
      const metal = new THREE.MeshStandardMaterial({ color: 0x34434a, metalness: .8, roughness: .25 });
      const accent = new THREE.MeshStandardMaterial({ color: loadout.color, emissive: loadout.color, emissiveIntensity: .65, metalness: .35, roughness: .2 });
      const part = (geo, mat, x, y, z, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x,y,z); m.rotation.z=rz; this.weaponModel.add(m); };
      part(new THREE.BoxGeometry(.16,.18,.42), metal, -.38,-.27,-.55);
      if (this.loadoutIndex === 2) {
        part(new THREE.BoxGeometry(.13,.16,.48),metal,-.38,-.23,-.83);
        part(new THREE.CylinderGeometry(.035,.035,.28,8),accent,-.38,-.23,-1.13);
      } else if (this.loadoutIndex === 9) {
        part(new THREE.BoxGeometry(.22,.2,.55),metal,-.38,-.26,-.77);
        part(new THREE.CylinderGeometry(.12,.12,.55,10),accent,-.38,-.26,-1.08);
      } else if (this.loadoutIndex === 7) {
        part(new THREE.BoxGeometry(.12,.24,.18),accent,-.38,-.3,-.67);
        part(new THREE.BoxGeometry(.08,.58,.1),metal,-.38,-.18,-.9);
      } else {
        const length = this.loadoutIndex === 1 || this.loadoutIndex === 5 ? .85 : .68;
        part(new THREE.BoxGeometry(.11,.1,length),accent,-.38,-.23,-.82);
        if (this.loadoutIndex === 1) part(new THREE.BoxGeometry(.48,.16,.2),metal,-.38,-.23,-.82);
        if (this.loadoutIndex === 3) { part(new THREE.BoxGeometry(.06,.08,.72),accent,-.38,-.23,-.9); part(new THREE.BoxGeometry(.38,.07,.08),metal,-.38,-.23,-.55); }
      }
    }
    if (notify) { this.toast(loadout.name+' · '+loadout.style); this.emitHUD(); }
  }
  cycleWeapon() { this.setLoadout(this.loadoutIndex + 1); }
  buildCombat() {
    this.enemyMaterials = {
      body: new THREE.MeshStandardMaterial({ color: 0x6c7776, metalness: .72, roughness: .42 }),
      hostile: new THREE.MeshStandardMaterial({ color: 0x733c32, metalness: .65, roughness: .35 }),
      glow: new THREE.MeshStandardMaterial({ color: 0xff593d, emissive: 0x9b160b, emissiveIntensity: 1.8 }),
      plate: new THREE.MeshStandardMaterial({ color: 0x343e42, metalness: .88, roughness: .26 }),
      dark: new THREE.MeshStandardMaterial({ color: 0x151c1f, metalness: .72, roughness: .48 }),
      copper: new THREE.MeshStandardMaterial({ color: 0xa45a36, metalness: .7, roughness: .32 })
    };
  }
  spawnEnemy(seed = 0) {
    const group = new THREE.Group();
    const heavy = this.wave > 2 && seed % 3 === 0;
    const body = new THREE.Mesh(new THREE.BoxGeometry(heavy?1.05:.68,heavy?1.25:.95,.5), heavy?this.enemyMaterials.hostile:this.enemyMaterials.body);
    body.position.y=1.05; body.castShadow=true; group.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(heavy?.38:.28,12,10),this.enemyMaterials.hostile); head.position.y=1.82; group.add(head);
    const eyes = new THREE.Mesh(new THREE.BoxGeometry(.34,.08,.08),this.enemyMaterials.glow); eyes.position.set(0,1.84,-.27); group.add(eyes);
    const chestPlate=new THREE.Mesh(new THREE.BoxGeometry(heavy?.72:.48,heavy?.62:.5,.14),this.enemyMaterials.plate);chestPlate.position.set(0,1.14,-.3);group.add(chestPlate);
    const reactor=new THREE.Mesh(new THREE.CylinderGeometry(heavy?.19:.14,heavy?.19:.14,.1,16),this.enemyMaterials.glow);reactor.rotation.x=Math.PI/2;reactor.position.set(0,1.16,-.4);group.add(reactor);
    for(const side of [-1,1]){const shoulder=new THREE.Mesh(new THREE.SphereGeometry(heavy?.3:.23,12,10),this.enemyMaterials.copper);shoulder.position.set(side*(heavy?.64:.46),1.48,0);shoulder.scale.set(1,.72,1);group.add(shoulder);const knee=new THREE.Mesh(new THREE.BoxGeometry(.28,.22,.12),this.enemyMaterials.plate);knee.position.set(side*.2,.52,-.14);group.add(knee);}
    const antenna=new THREE.Mesh(new THREE.CylinderGeometry(.025,.035,.42,6),this.enemyMaterials.copper);antenna.position.set(.2,2.2,0);group.add(antenna);
    const antennaTip=new THREE.Mesh(new THREE.SphereGeometry(.07,8,6),this.enemyMaterials.glow);antennaTip.position.set(.2,2.43,0);group.add(antennaTip);
    const armGeo = new THREE.BoxGeometry(.18,.68,.2), legGeo = new THREE.BoxGeometry(.22,.72,.24);
    const arms = [-1,1].map(side=>{const pivot=new THREE.Group();pivot.position.set(side*(heavy?.62:.43),1.25,0);const arm=new THREE.Mesh(armGeo,this.enemyMaterials.hostile);arm.position.y=-.28;arm.castShadow=true;pivot.add(arm);const forearm=new THREE.Mesh(new THREE.BoxGeometry(.2,.34,.23),this.enemyMaterials.plate);forearm.position.set(0,-.62,-.02);pivot.add(forearm);const claw=new THREE.Mesh(new THREE.ConeGeometry(.12,.28,6),this.enemyMaterials.copper);claw.position.set(0,-.91,-.06);claw.rotation.x=-Math.PI/2;pivot.add(claw);group.add(pivot);return pivot;});
    const legs = [-1,1].map(side=>{const pivot=new THREE.Group();pivot.position.set(side*.2,.68,0);const leg=new THREE.Mesh(legGeo,this.enemyMaterials.body);leg.position.y=-.28;leg.castShadow=true;pivot.add(leg);const foot=new THREE.Mesh(new THREE.BoxGeometry(.3,.16,.42),this.enemyMaterials.plate);foot.position.set(0,-.61,-.08);pivot.add(foot);group.add(pivot);return pivot;});
    group.position.set(this.player.position.x + Math.sin(seed*8+this.kills)*18,0,this.player.position.z - 22 - (seed%4)*5);
    group.userData={kind:'enemy',netId:'enemy-'+(this.nextEnemyId=(this.nextEnemyId||0)+1),hp:(heavy?95:55)* (DIFFICULTY_SCALE[this.difficulty]||1),maxHp:(heavy?95:55)*(DIFFICULTY_SCALE[this.difficulty]||1),damage:(heavy?15:9)*(DIFFICULTY_SCALE[this.difficulty]||1),speed:heavy?2.1:3.1,attack:0,heavy,animationParts:{body,head,arms,legs,phase:seed*.7}};
    this.scene.add(group);this.enemies.push(group);
  }
  spawnBoss() {
    if (this.boss || this.bossIndex >= BOSS_NAMES.length) return;
    const index=this.bossIndex, name=BOSS_NAMES[index], scale=DIFFICULTY_SCALE[this.difficulty]||1;
    const group=new THREE.Group();
    const core=new THREE.Mesh(new THREE.BoxGeometry(3.2,3.8,2.1),new THREE.MeshStandardMaterial({color:index===4?0x25202c:0x555f65,metalness:.86,roughness:.25,emissive:index===4?0x32104b:0x35120d,emissiveIntensity:1.2}));
    core.position.y=2.2;core.castShadow=true;group.add(core);
    const head=new THREE.Mesh(new THREE.IcosahedronGeometry(1.05,1),new THREE.MeshStandardMaterial({color:0x252c31,metalness:.8,roughness:.2,emissive:0xff321c,emissiveIntensity:1.6}));
    head.position.set(0,4.65,-.1);group.add(head);
    for(const side of [-1,1]){const limb=new THREE.Mesh(new THREE.BoxGeometry(.65,2.8,.7),this.enemyMaterials.hostile);limb.position.set(side*2,2.1,0);group.add(limb);}
    if(index===1){
      for(let i=0;i<8;i++){const a=i/8*Math.PI*2;const leg=new THREE.Mesh(new THREE.CylinderGeometry(.13,.2,3.4,8),this.enemyMaterials.hostile);leg.position.set(Math.cos(a)*2.4,1.2,Math.sin(a)*2.4);leg.rotation.z=Math.cos(a)*.75;leg.rotation.x=Math.sin(a)*.75;group.add(leg);}
    } else if(index===2){
      for(const side of [-1,1]){const tread=new THREE.Mesh(new THREE.BoxGeometry(.65,1.05,3.2),new THREE.MeshStandardMaterial({color:0x171d20,metalness:.7,roughness:.65}));tread.position.set(side*2,1.05,0);group.add(tread);}
      const cannon=new THREE.Mesh(new THREE.CylinderGeometry(.28,.38,2.4,10),this.enemyMaterials.hostile);cannon.rotation.x=Math.PI/2;cannon.position.set(0,2.8,-1.5);group.add(cannon);
    } else if(index===3){
      for(const side of [-1,1]){const wing=new THREE.Mesh(new THREE.BoxGeometry(2.8,.18,2.1),new THREE.MeshStandardMaterial({color:0x596c78,metalness:.8,roughness:.25,emissive:0x12313e,emissiveIntensity:.7}));wing.position.set(side*2.35,3.1,.35);wing.rotation.z=side*-.22;group.add(wing);}
    } else if(index===4){
      const ring=new THREE.Mesh(new THREE.TorusGeometry(2.7,.16,10,40),new THREE.MeshStandardMaterial({color:0xa66be8,metalness:.6,emissive:0x5b1b8c,emissiveIntensity:1.6}));ring.position.y=3.5;ring.rotation.x=Math.PI/2;group.add(ring);
      for(let i=0;i<5;i++){const spike=new THREE.Mesh(new THREE.ConeGeometry(.22,1.25,8),this.enemyMaterials.glow);spike.position.set((i-2)*.55,5.25,-.1);group.add(spike);}
    }
    group.position.copy(this.player.position).add(new THREE.Vector3(0,0,-13));group.userData={kind:'boss',netId:'boss-'+index,name,index,hp:(900+index*450)*scale,maxHp:(900+index*450)*scale,damage:(22+index*5)*scale,speed:1.45+index*.12,attack:0};
    this.scene.add(group);this.boss=group;this.toast('ALERTA DE BOSS · '+name);this.emitHUD();
  }
  hitTarget(target, hitPoint = null) {
    if(!target?.parent)return;
    if(this.mode==='multi'&&!this.socket?.connected)return this.toast('SERVIDOR OFFLINE · A AGUARDAR RECONEXÃO');
    if(this.mode==='multi'&&this.socket?.connected){this.socket.emit('combat:world:hit',{targetId:target.userData.netId,weapon:this.loadoutIndex});this.toast('ATAQUE · '+LOADOUTS[this.loadoutIndex].name);return;}
    this.damageTarget(target,LOADOUTS[this.loadoutIndex].damage*this.upgrades.arma,this.loadoutIndex,hitPoint);
  }
  damageTarget(target, amount, weaponIndex = this.loadoutIndex, hitPoint = null) {
    if (!target?.parent) return;
    this.damageEffects?.apply(target, weaponIndex, hitPoint);
    target.userData.hp-=amount;
    target.scale.setScalar(target.userData.kind==='boss'?1:Math.max(.7,target.scale.x-.025));
    if (target.userData.hp<=0) {
      const isBoss=target.userData.kind==='boss';target.traverse(node=>{if(node.isMesh)node.geometry.dispose();});this.scene.remove(target);
      if (isBoss) { this.boss=null;this.bossIndex++;this.toast(target.userData.name+' ELIMINADO');if(this.bossIndex===5){this.endless=true;this.toast('CAMPANHA CONCLUÍDA · APEX PRIME DERROTADO · MODO INFINITO');} }
      else {this.enemies=this.enemies.filter(e=>e!==target);this.kills++;this.toast('ALVO ELIMINADO · '+this.kills+' BAIXAS');}
      if (!isBoss && this.kills>=this.bossIndex*7+5 && this.bossIndex<5) this.spawnBoss();
      if (!isBoss && this.enemies.length<5) for(let i=0;i<3;i++)this.spawnEnemy(this.kills+i);
      if (isBoss && this.bossIndex<5) for(let i=0;i<4;i++)this.spawnEnemy(this.kills+i);
      this.emitHUD();
    }
  }
  attack() {
    if (!this.running || this.attackCooldown>0) return;
    const weapon=LOADOUTS[this.loadoutIndex];this.attackCooldown=weapon.cooldown;this.weaponSwing=.24;
    const origin=this.camera.position.clone(), direction=new THREE.Vector3(0,0,-1).applyQuaternion(this.camera.quaternion);
    const remote=[...this.remotePlayers.entries()].map(([id,mesh])=>({id,mesh}));
    let pvpTarget=null;
    if(this.pvp&&this.socket?.connected&&remote.length){
      this.combatRaycaster ||= new THREE.Raycaster();
      this.combatRaycaster.set(origin,direction);this.combatRaycaster.far=weapon.range;
      const hit=this.combatRaycaster.intersectObjects(remote.map(v=>v.mesh),true)[0];
      if(hit){let root=hit.object;while(root.parent&&!root.userData.playerId)root=root.parent;pvpTarget=root.userData.playerId||null;}
    }
    if(pvpTarget){this.socket.emit('combat:attack',{targetId:pvpTarget,weapon:this.loadoutIndex});this.toast('ATAQUE PVP · '+weapon.name);}
    else {
      const targets=[...this.enemies,...(this.boss?[this.boss]:[])];
      if (weapon.kind==='melee') {
        const target=targets.map(o=>({o,d:o.position.distanceTo(this.player.position)})).filter(v=>v.d<=weapon.range).sort((a,b)=>a.d-b.d)[0]?.o;
        if (target){const to=target.position.clone().sub(origin).normalize();if(to.dot(direction)>.15)this.hitTarget(target,target.position.clone().add(new THREE.Vector3(0,1,-.25)));else this.toast(weapon.style);}
        else this.toast(weapon.style);
      } else {
        this.combatRaycaster ||= new THREE.Raycaster();
        this.combatRaycaster.set(origin,direction);this.combatRaycaster.far=weapon.range;
        const hit=this.combatRaycaster.intersectObjects(targets,true)[0];
        if(hit){let target=hit.object;while(target.parent&&!['enemy','boss'].includes(target.userData.kind))target=target.parent;this.hitTarget(target,hit.point);}
        else this.toast(weapon.kind==='flame'?'JATO TÉRMICO':'DISPARO');
      }
    }
    this.emitHUD();
  }
  updateCombat(dt) {
    this.attackCooldown=Math.max(0,this.attackCooldown-dt);this.combatClock+=dt;
    if(this.mode==='multi'&&(!this.socket?.connected||!this.isRoomHost))return;
    const targets=[{id:this.selfId,position:this.player.position},...([...this.remotePlayers.entries()].map(([id,mesh])=>({id,position:mesh.position})))].filter(t=>t.id);
    const nearestTarget=(origin)=>targets.map(t=>({t,d:t.position.distanceTo(origin)})).sort((a,b)=>a.d-b.d)[0]?.t;
    for(const enemy of this.enemies){
      if(!enemy.parent)continue;
      const target=nearestTarget(enemy.position);if(!target)continue;
      const delta=target.position.clone().sub(enemy.position);const distance=delta.length();
      if(distance>1.8){delta.normalize();enemy.position.addScaledVector(delta,enemy.userData.speed*dt);enemy.rotation.y=Math.atan2(delta.x,delta.z);}
      else {enemy.userData.attack-=dt;if(enemy.userData.attack<=0){enemy.userData.attack=1.15;if(this.mode==='multi'&&this.socket?.connected)this.socket.emit('combat:world:player-damage',{targetId:target.id,damage:enemy.userData.damage});else this.takeDamage(enemy.userData.damage);}}
    }
    if(this.boss?.parent){
      const target=nearestTarget(this.boss.position);
      if(target){const delta=target.position.clone().sub(this.boss.position),distance=delta.length();
        if(distance>3.2){delta.normalize();this.boss.position.addScaledVector(delta,this.boss.userData.speed*dt);this.boss.rotation.y=Math.atan2(delta.x,delta.z);}
        else {this.boss.userData.attack-=dt;if(this.boss.userData.attack<=0){this.boss.userData.attack=1.5;if(this.mode==='multi'&&this.socket?.connected)this.socket.emit('combat:world:player-damage',{targetId:target.id,damage:this.boss.userData.damage});else this.takeDamage(this.boss.userData.damage);}}
      }
    }
    if(this.endless&&this.enemies.length<5&&this.combatClock>this.nextEndlessSpawn){this.nextEndlessSpawn=this.combatClock+5;this.wave++;for(let i=0;i<3;i++)this.spawnEnemy(this.wave*10+i);this.toast('ONDA INFINITA '+this.wave);this.emitHUD();}
  }
  takeDamage(amount) {
    const absorbed=Math.min(this.upgrades.blindagem,amount*.55);this.upgrades.blindagem=Math.max(0,this.upgrades.blindagem-absorbed);
    this.health=Math.max(0,this.health-(amount-absorbed));
    if(this.health<=0){this.health=this.upgrades.vida;this.player.position.set(0,0,7);this.toast('PILOTO RECONSTRUÍDO · REGRESSO AO SETOR ZERO');}
    this.emitHUD();
  }

  buildResources() {
    const defs=[
      ['ferro',0x87969a,[[7,-15],[-18,9],[31,17],[-39,-8],[50,24]]],
      ['cobre',0xc47a45,[[18,-34],[-52,-42],[42,52],[-26,48]]],
      ['sucata',0x9a5637,[[-8,-24],[25,-7],[-34,28],[55,-18],[4,48],[ -58,12]]],
      ['cristal',0x54d8cf,[[48,-51],[-49,54]]],
    ];
    for(const [type,color,spots] of defs) for(const [x,z] of spots){
      const group=new THREE.Group();group.position.set(x,0,z);
      const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(type==='cristal'?1.05:1.2,0),new THREE.MeshStandardMaterial({color,metalness:.35,roughness:.7,emissive:type==='cristal'?0x0b5550:0x000000,emissiveIntensity:.6}));
      rock.position.y=.85;rock.scale.set(1,1.25,.9);rock.castShadow=true;group.add(rock);
      const marker=new THREE.Mesh(new THREE.TorusGeometry(1.35,.045,6,24),new THREE.MeshBasicMaterial({color}));marker.rotation.x=Math.PI/2;marker.position.y=.08;group.add(marker);
      group.userData={kind:'node',type,hp:3,id:'node-'+type+'-'+x+'-'+z};this.scene.add(group);this.nodes.push(group);
    }
    // Peças soltas de sucata recolhíveis sem mineração.
    for(let i=0;i<16;i++){
      const x=Math.sin(i*12.7)*65,z=Math.cos(i*8.3)*65;
      const scrap=new THREE.Mesh(new THREE.BoxGeometry(.55,.28,.8),new THREE.MeshStandardMaterial({color:0x9a593a,metalness:.6,roughness:.6}));
      scrap.position.set(x,.22,z);scrap.rotation.y=i; scrap.castShadow=true;scrap.userData={kind:'pickup',type:'sucata',amount:2,id:'pickup-'+i};this.scene.add(scrap);this.nodes.push(scrap);
    }
  }

  buildNPCs() {
    const metal=new THREE.MeshStandardMaterial({color:0x8c9a8d,metalness:.8,roughness:.32});
    const glow=new THREE.MeshStandardMaterial({color:0x86d6b3,emissive:0x1d7053,emissiveIntensity:1.2});
    for(let i=0;i<7;i++){
      const bot=new THREE.Group();const body=new THREE.Mesh(new THREE.BoxGeometry(.7,1,.48),metal);body.position.y=1;bot.add(body);
      const head=new THREE.Mesh(new THREE.SphereGeometry(.3,12,10),metal);head.position.y=1.72;bot.add(head);
      const eye=new THREE.Mesh(new THREE.BoxGeometry(.34,.08,.08),glow);eye.position.set(0,1.75,-.27);bot.add(eye);
      const armGeo=new THREE.BoxGeometry(.16,.7,.18);for(const s of [-1,1]){const arm=new THREE.Mesh(armGeo,metal);arm.position.set(s*.48,1,0);bot.add(arm);}
      bot.position.set(Math.sin(i*5.2)*42,0,Math.cos(i*3.1)*42);bot.userData={origin:bot.position.clone(),phase:i*1.7};this.scene.add(bot);this.npcs.push(bot);
    }
  }

  buildFurniture() {
    const add=(kind,x,z,color)=>{const group=new THREE.Group();group.position.set(x,0,z);const base=new THREE.Mesh(new THREE.BoxGeometry(1.8,.9,1),new THREE.MeshStandardMaterial({color,metalness:.45,roughness:.6}));base.position.y=.55;base.castShadow=true;group.add(base);const top=new THREE.Mesh(new THREE.BoxGeometry(2,.12,1.15),new THREE.MeshStandardMaterial({color:0x59645f,metalness:.6}));top.position.y=1.08;group.add(top);group.userData={kind};this.scene.add(group);this.furniture.push(group);};
    add('bancada',-5,4,0x815438);add('bau',5,4,0x56656a);add('estacao',0,-11,0x3e7780);
  }

  buildVehicles() {
    const metal = new THREE.MeshStandardMaterial({ color: 0x303a3d, metalness: .82, roughness: .3 });
    const frame = new THREE.MeshStandardMaterial({ color: 0x8c4b31, metalness: .68, roughness: .34 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x111516, roughness: .94 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x29414a, metalness: .45, roughness: .16, transparent: true, opacity: .78, clearcoat: 1 });
    const lamp = new THREE.MeshStandardMaterial({ color: 0xffd49a, emissive: 0xff8a35, emissiveIntensity: 2.2 });
    const makePart = (parent, geometry, material, position, rotation = null) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(...position);
      if (rotation) mesh.rotation.set(...rotation);
      mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh);
      return mesh;
    };
    const make = (kind, x, z, color) => {
      const group = new THREE.Group();
      const wheels = [], frontWheels = [];
      const bodyMaterial = new THREE.MeshStandardMaterial({ color, metalness: .72, roughness: .31 });
      let chassis;
      if (kind === 'buggy') {
        chassis = makePart(group, new THREE.BoxGeometry(2.15, .38, 3.25), bodyMaterial, [0, .83, 0]);
        makePart(group, new THREE.BoxGeometry(1.7, .42, 1.15), bodyMaterial, [0, 1.18, -.82]);
        makePart(group, new THREE.BoxGeometry(1.62, .08, .95), glass, [0, 1.67, -.12]);
        // Gaiola de proteção e barras laterais.
        for (const side of [-1, 1]) {
          makePart(group, new THREE.BoxGeometry(.12, 1.45, .12), frame, [side * .82, 1.48, -.68], [0, 0, side * -.08]);
          makePart(group, new THREE.BoxGeometry(.12, 1.45, .12), frame, [side * .82, 1.48, .72], [0, 0, side * .08]);
          makePart(group, new THREE.BoxGeometry(.12, .12, 1.55), frame, [side * .82, 2.18, .02]);
          makePart(group, new THREE.BoxGeometry(.16, .22, .12), lamp, [side * .63, .98, -1.68]);
          makePart(group, new THREE.BoxGeometry(.12, .35, .9), metal, [side * 1.08, .76, .1]);
        }
        makePart(group, new THREE.BoxGeometry(1.95, .18, .18), metal, [0, .62, -1.73]);
        makePart(group, new THREE.BoxGeometry(1.8, .14, .2), metal, [0, .62, 1.68]);
        makePart(group, new THREE.BoxGeometry(.62, .45, .55), metal, [-.42, 1.18, .35]);
        makePart(group, new THREE.BoxGeometry(.62, .45, .55), metal, [.42, 1.18, .35]);
        const wheelGeo = new THREE.CylinderGeometry(.49, .49, .34, 18);
        for (const [wx, wz, front] of [[-1.17,-1.05,true],[1.17,-1.05,true],[-1.17,1.05,false],[1.17,1.05,false]]) {
          const pivot = new THREE.Group(); pivot.position.set(wx, .5, wz); group.add(pivot);
          const wheel = makePart(pivot, wheelGeo, rubber, [0,0,0], [0,0,Math.PI/2]);
          makePart(pivot, new THREE.CylinderGeometry(.2,.2,.355,12), metal, [0,0,0], [0,0,Math.PI/2]);
          wheels.push({ mesh: wheel, radius: .49 });
          if (front) frontWheels.push(pivot);
        }
      } else {
        chassis = makePart(group, new THREE.BoxGeometry(.52, .34, 1.72), bodyMaterial, [0, .91, .05]);
        makePart(group, new THREE.SphereGeometry(.43, 16, 12), bodyMaterial, [0, 1.18, -.28]);
        makePart(group, new THREE.BoxGeometry(.48, .16, .68), metal, [0, 1.32, .42]);
        makePart(group, new THREE.BoxGeometry(.16, .2, .54), metal, [0, 1.34, -1.02]);
        makePart(group, new THREE.BoxGeometry(.3, .12, .12), lamp, [0, 1.2, -1.25]);
        makePart(group, new THREE.CylinderGeometry(.055,.075,.9,8), frame, [.31, .87, -.86], [0,0,-.2]);
        makePart(group, new THREE.CylinderGeometry(.055,.075,.9,8), frame, [-.31, .87, -.86], [0,0,.2]);
        makePart(group, new THREE.BoxGeometry(.82,.08,.12), metal, [0, 1.45, -.85]);
        makePart(group, new THREE.CylinderGeometry(.07,.1,.78,8), metal, [.34,.75,.68], [Math.PI/2,0,0]);
        makePart(group, new THREE.BoxGeometry(.12,.12,.65), frame, [.32,.58,.5]);
        const wheelGeo = new THREE.CylinderGeometry(.38,.38,.2,18);
        for (const wz of [-.9, .92]) {
          const pivot = new THREE.Group(); pivot.position.set(0,.42,wz); group.add(pivot);
          const wheel = makePart(pivot, wheelGeo, rubber, [0,0,0], [0,0,Math.PI/2]);
          makePart(pivot, new THREE.CylinderGeometry(.13,.13,.22,12), metal, [0,0,0], [0,0,Math.PI/2]);
          wheels.push({ mesh: wheel, radius: .38 });
          if (wz < 0) frontWheels.push(pivot);
        }
        makePart(group, new THREE.BoxGeometry(.13,.48,.12), frame, [0,.82,-.92]);
      }
      group.position.set(x,0,z);
      group.userData = {
        id: kind === 'moto' ? 'moto-0' : 'buggy-1', kind, speed: 0,
        occupied: false, origin: new THREE.Vector3(x,0,z), chassis, wheels, frontWheels,
        maxSpeed: kind === 'buggy' ? 19 : 15, acceleration: kind === 'buggy' ? 12 : 10,
        turnRate: kind === 'buggy' ? 1.65 : 2.05,
      };
      this.scene.add(group); this.vehicles.push(group);
    };
    make('moto', -7, 13, 0xc16a3d);
    make('buggy', 9, 15, 0x64746c);
  }
  bindWorldActions() {
    this.raycaster=new THREE.Raycaster();this.center=new THREE.Vector2(0,0);
    this.canvas.addEventListener('mousedown',(e)=>{if(e.button===0&&this.running&&!this.isMobile())this.primaryAction();});
    addEventListener('keydown',(e)=>{
      if(!this.running)return;
      if(e.code==='KeyE')this.interact();
      if(e.code==='KeyQ')this.cycleWeapon();
      if(e.code==='KeyR')this.attack();
      if(e.code==='KeyB')this.toggleBuild();
      if(e.code==='KeyF')this.toggleVehicle();
      if(e.code==='Digit1')this.setBuildType('wall');
      if(e.code==='Digit2')this.setBuildType('floor');
      if(e.code==='Digit3')this.setBuildType('door');
      if(e.code==='Digit4')this.setBuildType('window');
    });
  }
  raycast(center=true) {
    this.raycaster.setFromCamera(center?this.center:new THREE.Vector2(0,0),this.camera);
    const objects=[...this.nodes,...this.furniture,...this.vehicles];
    const hits=this.raycaster.intersectObjects(objects,true);
    return hits.find(h=>{let o=h.object;while(o.parent&&!o.userData.kind)o=o.parent;return Boolean(o.userData.kind);})||null;
  }
  rootOf(object) {let o=object;while(o.parent&&!o.userData.kind)o=o.parent;return o;}
  primaryAction() {
    const hit=this.raycast();if(hit){const root=this.rootOf(hit.object);if(root.userData.kind==='node')this.mine(root);else if(root.userData.kind==='pickup')this.collect(root);else this.attack();}
    else if(this.buildMode)this.placeBuild();else this.attack();
  }
  mine(node) {
    if(!node.parent||node.userData.kind!=='node')return;
    if(this.mode==='multi'&&!this.socket?.connected)return this.toast('SERVIDOR OFFLINE · A AGUARDAR RECONECÇÃO');
    if(this.mode==='multi'&&this.socket?.connected){this.socket.emit('world:resource:mine',{nodeId:node.userData.id,type:node.userData.type,position:node.position,pickup:false});this.toast('MINERAÇÃO ENVIADA');return;}
    node.userData.hp-=1;node.scale.multiplyScalar(.91);
    if(node.userData.hp<=0){const type=node.userData.type;this.resources[type]=(this.resources[type]||0)+ (type==='cristal'?1:3);this.scene.remove(node);this.nodes=this.nodes.filter(n=>n!==node);this.toast('+'+(type==='cristal'?1:3)+' '+type.toUpperCase());this.emitHUD();}
    else this.toast('MINERAÇÃO '+(4-node.userData.hp)+'/3');
  }
  collect(item) {
    if(this.mode==='multi'&&!this.socket?.connected)return this.toast('SERVIDOR OFFLINE · A AGUARDAR RECONECÇÃO');
    if(this.mode==='multi'&&this.socket?.connected){this.socket.emit('world:resource:mine',{nodeId:item.userData.id,type:item.userData.type,position:item.position,pickup:true});return;}
    const {type,amount}=item.userData;this.resources[type]=(this.resources[type]||0)+amount;this.scene.remove(item);this.nodes=this.nodes.filter(n=>n!==item);this.toast('+'+amount+' SUCATA');this.emitHUD();
  }
  toggleBuild(){this.buildMode=!this.buildMode;this.toast(this.buildMode?'CONSTRUÇÃO ATIVA · 1-4 ESCOLHEM PEÇA':'CONSTRUÇÃO DESATIVADA');this.emitHUD();}
  setBuildType(type){this.buildType=type;this.buildMode=true;this.toast('PEÇA: '+type.toUpperCase());this.emitHUD();}
  canPay(cost){return Object.entries(cost).every(([k,v])=>(this.resources[k]||0)>=v);}
  pay(cost){for(const [k,v] of Object.entries(cost))this.resources[k]-=v;}
  applyBuild(build) {
    if(this.builtIds?.has(build.id))return;
    this.builtIds ||= new Set();this.builtIds.add(build.id);
    const specs={wall:[2,2.4,.28],floor:[2,.18,2],door:[2,2.4,.28],window:[2,2.4,.28]};
    const [sx,sy,sz]=specs[build.type]||specs.wall;
    const material=new THREE.MeshStandardMaterial({color:build.type==='window'?0x79c6c1:0x8b6148,metalness:.35,roughness:.75,transparent:build.type==='window',opacity:build.type==='window'?.55:1});
    const addPiece=(geo,x,y,z)=>{const piece=new THREE.Mesh(geo,material);piece.position.set(x,y,z);piece.rotation.y=build.rotation||0;piece.castShadow=true;piece.receiveShadow=true;piece.userData={kind:'built',type:build.type,buildId:build.id};this.scene.add(piece);};
    const {x,z}=build.position;
    if(build.type==='door'){addPiece(new THREE.BoxGeometry(.55,sy,sz),x-.72,sy/2,z);addPiece(new THREE.BoxGeometry(.55,sy,sz),x+.72,sy/2,z);addPiece(new THREE.BoxGeometry(.85,.35,sz),x,sy-.175,z);}
    else addPiece(new THREE.BoxGeometry(sx,sy,sz),x,build.type==='floor'?.1:sy/2,z);
  }
  placeBuild(){
    if(this.mode==='multi'&&!this.socket?.connected)return this.toast('SERVIDOR OFFLINE · A AGUARDAR RECONECÇÃO');
    const cost=BUILD_COST[this.buildType];if(!this.canPay(cost))return this.toast('RECURSOS INSUFICIENTES');
    const dir=new THREE.Vector3(-Math.sin(this.yaw),0,-Math.cos(this.yaw));
    const pos=this.player.position.clone().addScaledVector(dir,3.2);pos.x=Math.round(pos.x/2)*2;pos.z=Math.round(pos.z/2)*2;
    if(this.mode==='multi'&&this.socket?.connected){this.socket.emit('world:build',{type:this.buildType,position:{x:pos.x,y:0,z:pos.z},rotation:this.yaw});this.toast('A VALIDAR CONSTRUÇÃO');return;}
    this.pay(cost);this.applyBuild({id:'solo-'+Date.now()+'-'+Math.random(),type:this.buildType,position:{x:pos.x,y:0,z:pos.z},rotation:this.yaw});this.toast(this.buildType.toUpperCase()+' CONSTRUÍDO');this.emitHUD();
  }

  interact() {
    if(this.mode==='multi'&&!this.socket?.connected)return this.toast('SERVIDOR OFFLINE · A AGUARDAR RECONECÇÃO');
    const p=this.player.position;
    const nearest=(list,max)=>list.map(o=>({o,d:o.position.distanceTo(p)})).filter(x=>x.d<max).sort((a,b)=>a.d-b.d)[0]?.o;
    const furniture=nearest(this.furniture,3.5);
    if(furniture){const kind=furniture.userData.kind;
      if(this.mode==='multi'&&this.socket?.connected){if(kind==='bancada')this.socket.emit('world:inventory:action',{action:'upgrade',kind:'weapon'});else if(kind==='bau')this.socket.emit('world:inventory:action',{action:'store'});else if(kind==='estacao')this.socket.emit('world:inventory:action',{action:'upgrade',kind:this.resources.cobre>=2&&this.resources.cristal>=1?'armor':'speed'});this.toast('AÇÃO ENVIADA AO SERVIDOR');}
      else {
        if(kind==='bancada'){if(this.upgrades.arma>=20)this.toast('ARSENAL NO NÍVEL MÁXIMO');else if(this.resources.ferro>=2&&this.resources.sucata>=2){this.resources.ferro-=2;this.resources.sucata-=2;this.upgrades.arma++;this.toast('ARSENAL COMPLETO MELHORADO · TODAS AS ARMAS NÍVEL '+this.upgrades.arma);}else this.toast('MELHORIA GLOBAL: 2 FERRO + 2 SUCATA');}
        if(kind==='bau'){for(const k of MATERIALS){this.storage[k]+=this.resources[k];this.resources[k]=0;}this.toast('RECURSOS GUARDADOS NO BAÚ');}
        if(kind==='estacao'){if(this.resources.cobre>=2&&this.resources.cristal>=1){this.resources.cobre-=2;this.resources.cristal--;this.upgrades.vida+=25;this.upgrades.blindagem+=10;this.health=Math.min(this.upgrades.vida,this.health+25);this.toast('BLINDAGEM E VIDA MELHORADAS');}else if(this.resources.sucata>=5){this.resources.sucata-=5;this.upgrades.velocidade+=.15;this.toast('MOTORES DE MOVIMENTO MELHORADOS');}else this.toast('UPGRADE: 2 COBRE + 1 CRISTAL OU 5 SUCATA');}
      }
      this.emitHUD();return;
    }
    const vehicle=nearest(this.vehicles,4);
    if(vehicle){this.toggleVehicle(vehicle);return;}
    const bot=nearest(this.npcs,3);
    if(bot){this.toast('ROBÔ NEUTRO: “A SUCATA NÃO É TODA TUA, VIAJANTE.”');return;}
    this.toast('NADA INTERESSANTE POR PERTO');
  }
  toggleVehicle(target=null) {
    if(this.mode==='multi'&&!this.socket?.connected)return this.toast('SERVIDOR OFFLINE · A AGUARDAR RECONECÇÃO');
    if(this.inVehicle){
      const vehicle=this.inVehicle;
      if(this.mode==='multi'&&this.socket?.connected)this.socket.emit('world:vehicle:exit');
      vehicle.userData.occupied=false;vehicle.userData.speed=0;this.player.position.copy(vehicle.position).add(new THREE.Vector3(2,0,0));this.inVehicle=null;this.toast('SAÍSTE DO VEÍCULO');this.emitHUD();return;
    }
    const vehicle=target||this.vehicles.map(v=>({v,d:v.position.distanceTo(this.player.position)})).filter(x=>x.d<4).sort((a,b)=>a.d-b.d)[0]?.v;
    if(!vehicle)return this.toast('APROXIMA-TE DE UMA MOTO OU BUGGY');
    if(vehicle.userData.occupied)return this.toast('VEÍCULO OCUPADO');
    const occupy=()=>{vehicle.userData.occupied=true;vehicle.userData.speed=0;vehicle.rotation.y=this.yaw;this.inVehicle=vehicle;this.player.position.copy(vehicle.position);this.toast('A CONDUZIR: '+vehicle.userData.kind.toUpperCase()+' · W/S ACELERAR/TRAVAR · A/D VIRAR');this.emitHUD();};
    if(this.mode==='multi'&&this.socket?.connected){
      this.socket.emit('world:vehicle:enter',{vehicleId:vehicle.userData.id},(reply)=>{if(reply?.ok)occupy();else this.toast(reply?.error||'VEÍCULO INDISPONÍVEL');});
      return;
    }
    occupy();
  }

  resetSessionWorld(){
    for(const node of this.nodes){if(node.parent)this.scene.remove(node);}
    this.nodes=[];
    this.damageEffects?.reset();
    for(const object of [...this.scene.children])if(object.userData?.buildId)this.scene.remove(object);
    this.builtIds=new Set();
    this.resources={ferro:12,cobre:5,sucata:14,cristal:2};this.storage={ferro:0,cobre:0,sucata:0,cristal:0};
    this.upgrades={vida:100,blindagem:0,velocidade:1,energia:100,arma:1};this.health=100;
    for(const vehicle of this.vehicles){vehicle.position.copy(vehicle.userData.origin);vehicle.rotation.set(0,0,0);vehicle.userData.occupied=false;delete vehicle.userData.targetPosition;}
    this.inVehicle=null;
    for(const enemy of this.enemies){enemy.traverse(node=>{if(node.isMesh)node.geometry.dispose();});if(enemy.parent)this.scene.remove(enemy);}
    this.enemies=[];if(this.boss?.parent){this.boss.traverse(node=>{if(node.isMesh)node.geometry.dispose();});this.scene.remove(this.boss);}this.boss=null;
    this.nextEnemyId=0;this.kills=0;this.bossIndex=0;this.wave=1;this.endless=false;this.combatClock=0;this.nextEndlessSpawn=0;
    this.buildMode=false;this.buildType='wall';this.buildResources();
  }
  bindResize(){addEventListener('resize',()=>{this.camera.aspect=innerWidth/innerHeight;this.camera.updateProjectionMatrix();this.renderer.setSize(innerWidth,innerHeight);});}
  start(options={}) {
    this.resetSessionWorld();
    this.mode=options.mode||'solo';this.running=true;this.player.position.set(0,0,7);this.yaw=0;this.pitch=0;
    this.difficulty=options.difficulty||'normal';this.pvp=Boolean(options.pvp);this.health=this.upgrades.vida;this.kills=0;this.bossIndex=0;this.endless=false;this.wave=1;this.nextEndlessSpawn=0;this.setLoadout(0,false);for(const enemy of this.enemies)this.scene.remove(enemy);this.enemies=[];if(this.boss){this.scene.remove(this.boss);this.boss=null;}for(let i=0;i<8;i++)this.spawnEnemy(i);
    if(this.mode==='multi')this.connect(options);else{this.disconnect();this.onStatus?.('MODO SOLO · SETOR ZERO');}
    this.thirdPerson=false;this.weaponRig.visible=true;if(!this.isMobile())this.canvas.requestPointerLock?.();this.input.enable();this.emitHUD();
  }
  stop(){this.running=false;this.input.disable();document.exitPointerLock?.();this.disconnect();this.inVehicle=null;}
  isMobile(){return matchMedia('(pointer: coarse)').matches||innerWidth<760;}
  toggleView(){this.thirdPerson=!this.thirdPerson;this.weaponRig.visible=!this.thirdPerson;this.onStatus?.(this.thirdPerson?'CÂMARA EXTERNA · AVATAR APEX':'CÂMARA FPS · SETOR ZERO');}
  connect(options){
    this.disconnect();this.requestedRoomCode=options.roomCode||null;
    this.networkSessionToken=this.requestedRoomCode?sessionStorage.getItem('ra-session-'+this.requestedRoomCode):null;
    this.socket=io(API,{transports:['websocket','polling'],reconnection:true,reconnectionAttempts:Infinity,reconnectionDelay:800,reconnectionDelayMax:5000});
    const joinOrCreate=()=>{const event=options.roomCode?'room:join':'room:create';const payload={code:options.roomCode,name:options.name||'PILOTO',difficulty:options.difficulty,pvp:options.pvp};this.socket.emit(event,payload,(r)=>{if(!r?.ok){this.onStatus?.(r?.error||'ERRO DE LIGAÇÃO');return;}this.roomCode=r.room.code;this.onStatus?.('SALA '+this.roomCode+' · '+r.room.difficulty.toUpperCase());});};
    this.socket.on('connect',()=>{
      this.onStatus?.('LIGADO · A SINCRONIZAR MUNDO');
      const savedToken=this.networkSessionToken||(this.requestedRoomCode?sessionStorage.getItem('ra-session-'+this.requestedRoomCode):null);
      if(savedToken&&this.roomCode)this.socket.emit('room:resume',{code:this.roomCode,sessionToken:savedToken},(r)=>{if(!r?.ok){sessionStorage.removeItem('ra-session-'+this.roomCode);this.networkSessionToken=null;joinOrCreate();}});
      else if(savedToken&&this.requestedRoomCode)this.socket.emit('room:resume',{code:this.requestedRoomCode,sessionToken:savedToken},(r)=>{if(!r?.ok){sessionStorage.removeItem('ra-session-'+this.requestedRoomCode);this.networkSessionToken=null;joinOrCreate();}});
      else joinOrCreate();
    });
    this.socket.on('room:host',({hostId})=>{this.hostId=hostId;this.isRoomHost=this.hostId===this.selfId;this.toast(this.isRoomHost?'ASSUMISTE O CONTROLO DO MUNDO':'ANFITRIÃO DA SALA ATUALIZADO');});
    this.socket.on('room:joined',(room)=>{
      this.selfId=room.selfId;this.roomCode=room.code;this.hostId=room.hostId;this.isRoomHost=this.hostId===this.selfId;this.pvp=Boolean(room.pvp);this.difficulty=room.difficulty||this.difficulty;
      this.networkSessionToken=room.sessionToken||this.networkSessionToken;if(this.networkSessionToken)sessionStorage.setItem('ra-session-'+room.code,this.networkSessionToken);
      const me=room.players.find(p=>p.id===room.selfId);if(me){this.player.position.set(me.position.x,0,me.position.z);this.yaw=me.rotation||0;this.health=me.health??this.health;}this.setLoadout(me?.loadoutIndex||0,false);this.syncRemotePlayers(room.players);this.onPlayers?.(room.players);
      this.onStatus?.('SALA '+room.code+' · '+room.difficulty.toUpperCase()+' · '+(this.pvp?'PVP':'COOP'));
    });
    this.socket.on('world:sync',(state)=>this.applyWorldSync(state));
    this.socket.on('world:inventory',(inventory)=>this.applyInventory(inventory));
    this.socket.on('world:resource:result',(result)=>{if(result.resources)this.resources={...result.resources};if(result.collected)this.toast('+'+result.collected+' '+String(result.type||'RECURSO').toUpperCase());this.emitHUD();});
    this.socket.on('world:node:update',(update)=>{const node=this.nodes.find(n=>n.userData.id===update.nodeId);if(node){if(update.removed){this.scene.remove(node);this.nodes=this.nodes.filter(n=>n!==node);}else node.userData.hp=update.hp;}});
    this.socket.on('world:built',(build)=>this.applyBuild(build));
    this.socket.on('world:action:error',(error)=>this.toast(error.message||'AÇÃO RECUSADA'));
    this.socket.on('world:vehicle:occupied',({vehicleId})=>{const v=this.vehicles.find(x=>x.userData.id===vehicleId);if(v)v.userData.occupied=true;});
    this.socket.on('world:vehicle:released',({vehicleId,playerId})=>{const v=this.vehicles.find(x=>x.userData.id===vehicleId);if(v)v.userData.occupied=false;if(playerId===this.selfId)this.inVehicle=null;this.emitHUD();});
    this.socket.on('world:vehicle:moved',(data)=>{const v=this.vehicles.find(x=>x.userData.id===data.vehicleId);if(v&&data.playerId!==this.selfId){v.userData.targetPosition=new THREE.Vector3(data.position.x,data.position.y,data.position.z);v.userData.targetRotation=data.rotation;}});
    this.socket.on('combat:world:snapshot',(snapshot)=>this.applyCombatSnapshot(snapshot));
    this.socket.on('combat:world:impact',(impact)=>{const target=[...this.enemies,...(this.boss?[this.boss]:[])].find(e=>e.userData.netId===impact.targetId);if(target)this.damageEffects?.apply(target,impact.weapon);});
    this.socket.on('player:impact',(impact)=>{const target=impact.targetId===this.selfId?this.player:this.remotePlayers.get(impact.targetId);if(target)this.damageEffects?.apply(target,impact.weapon);});
    this.socket.on('player:joined',(p)=>{if(p.id!==this.selfId)this.addRemotePlayer(p);});
    this.socket.on('player:damaged',(p)=>{this.health=p.health;this.toast('ATINGIDO POR '+p.attacker+' · -'+p.damage);this.emitHUD();});
    this.socket.on('player:respawn',(p={})=>{this.health=p.health||this.upgrades.vida;this.player.position.set(p.position?.x||0,0,p.position?.z||7);this.inVehicle=null;this.toast('RECONSTRUÇÃO PVP · REGRESSO À ARENA');this.emitHUD();});
    this.socket.on('player:health',(p)=>{if(p.id===this.selfId){this.health=p.health;if(p.position)this.player.position.set(p.position.x,0,p.position.z);this.emitHUD();}});
    this.socket.on('player:moved',(p)=>{const r=this.remotePlayers.get(p.id);if(r){r.userData.targetPosition=new THREE.Vector3(p.position.x,0,p.position.z);r.userData.targetRotation=p.rotation;}});
    this.socket.on('player:left',({id})=>{const r=this.remotePlayers.get(id);if(r){this.scene.remove(r);this.remotePlayers.delete(id);}this.onPlayers?.(this.remotePlayers.size+1);});
    this.socket.on('players:list',(players)=>this.onPlayers?.(players));
    this.socket.on('disconnect',()=>this.onStatus?.('LIGAÇÃO PERDIDA · A TENTAR RECUPERAR A SESSÃO'));
    this.socket.on('connect_error',()=>this.onStatus?.('SERVIDOR INDISPONÍVEL · A TENTAR RECONECTAR'));
  }
  applyInventory(inventory={}){
    if(inventory.resources)this.resources={...inventory.resources};if(inventory.storage)this.storage={...inventory.storage};
    if(inventory.upgrades)this.upgrades={...inventory.upgrades};if(Number.isFinite(inventory.health))this.health=inventory.health;
    this.emitHUD();
  }
  applyWorldSync(state={}){
    this.hostId=state.hostId||this.hostId;this.isRoomHost=this.hostId===this.selfId;
    for(const build of state.builds||[])this.applyBuild(build);
    for(const data of Object.values(state.vehicles||{})){const v=this.vehicles.find(x=>x.userData.id===data.id);if(v){v.position.set(data.position.x,data.position.y,data.position.z);v.rotation.y=data.rotation||0;v.userData.occupied=Boolean(data.occupied);}}
    for(const nodeState of state.nodes||[]){const node=this.nodes.find(n=>n.userData.id===nodeState.id);if(node)node.userData.hp=nodeState.hp;}
    for(const id of state.consumedNodes||[]){const node=this.nodes.find(n=>n.userData.id===id);if(node){this.scene.remove(node);this.nodes=this.nodes.filter(n=>n!==node);}}
    this.syncRemotePlayers(state.players||[]);if(state.combat&&(state.combat.updatedAt||state.combat.enemies?.length||state.combat.boss))this.applyCombatSnapshot(state.combat);
  }
  applyCombatSnapshot(snapshot={}){
    const previousBossIndex=this.bossIndex,previousKills=this.kills;
    this.kills=snapshot.kills||0;this.wave=snapshot.wave||1;this.endless=Boolean(snapshot.endless);this.bossIndex=snapshot.bossIndex||0;
    const incoming=Array.isArray(snapshot.enemies)?snapshot.enemies:[],ids=new Set(incoming.map(e=>e.id));
    for(const enemy of [...this.enemies])if(!ids.has(enemy.userData.netId)){enemy.traverse(node=>{if(node.isMesh)node.geometry.dispose();});this.scene.remove(enemy);this.enemies=this.enemies.filter(e=>e!==enemy);}
    for(const data of incoming){let enemy=this.enemies.find(e=>e.userData.netId===data.id);if(!enemy){this.spawnEnemy(this.nextEnemyId||0);enemy=this.enemies[this.enemies.length-1];enemy.userData.netId=data.id;}enemy.position.set(data.position.x,0,data.position.z);enemy.userData.hp=data.hp;enemy.userData.maxHp=data.maxHp;enemy.userData.heavy=data.heavy;enemy.userData.speed=data.speed||enemy.userData.speed;enemy.userData.damage=(data.heavy?15:9)*(DIFFICULTY_SCALE[this.difficulty]||1);}
    if(snapshot.boss){if(!this.boss){this.bossIndex=snapshot.boss.index;this.spawnBoss();}if(this.boss){this.boss.userData.netId=snapshot.boss.id;this.boss.userData.name=snapshot.boss.name;this.boss.position.set(snapshot.boss.position.x,0,snapshot.boss.position.z);this.boss.userData.hp=snapshot.boss.hp;this.boss.userData.maxHp=snapshot.boss.maxHp;}}
    else if(this.boss){this.boss.traverse(node=>{if(node.isMesh)node.geometry.dispose();});this.scene.remove(this.boss);this.boss=null;}
    if(this.isRoomHost&&!this.boss&&this.bossIndex>previousBossIndex&&this.bossIndex<5)this.spawnBoss();
    else if(this.isRoomHost&&!this.boss&&this.bossIndex<5&&this.kills>=this.bossIndex*7+5)this.spawnBoss();
    else if(this.isRoomHost&&!this.boss&&!this.endless&&this.kills>previousKills&&this.enemies.length<5){for(let i=0;i<3;i++)this.spawnEnemy(this.kills+i);}
    this.emitHUD();
  }
  syncRemotePlayers(players=[]){
    const keep=new Set(players.filter(p=>p.id!==this.selfId&&p.connected!==false).map(p=>p.id));
    for(const [id,mesh] of this.remotePlayers)if(!keep.has(id)){this.scene.remove(mesh);this.remotePlayers.delete(id);}
    for(const p of players)if(p.id!==this.selfId&&p.connected!==false)this.addRemotePlayer(p);
  }
  addRemotePlayer(p){
    if(p.id===this.selfId)return;
    let mesh=this.remotePlayers.get(p.id);
    if(!mesh){
      mesh=new THREE.Group();
      const color=LOADOUTS[p.loadoutIndex||0].color;
      const armor=new THREE.MeshStandardMaterial({color,metalness:.76,roughness:.3});
      const dark=new THREE.MeshStandardMaterial({color:0x202a2d,metalness:.82,roughness:.38});
      const head=new THREE.Mesh(new THREE.SphereGeometry(.34,16,12),armor);head.position.y=1.95;mesh.add(head);
      const body=new THREE.Mesh(new THREE.BoxGeometry(.7,1.15,.42),armor);body.position.y=1.08;mesh.add(body);
      const arms=[-1,1].map(side=>{const pivot=new THREE.Group();pivot.position.set(side*.48,1.48,0);const arm=new THREE.Mesh(new THREE.BoxGeometry(.2,.62,.22),armor);arm.position.y=-.3;pivot.add(arm);mesh.add(pivot);return pivot;});
      const legs=[-1,1].map(side=>{const pivot=new THREE.Group();pivot.position.set(side*.2,.62,0);const leg=new THREE.Mesh(new THREE.BoxGeometry(.25,.68,.28),dark);leg.position.y=-.32;pivot.add(leg);mesh.add(pivot);return pivot;});
      mesh.userData.playerId=p.id;
      mesh.userData.animationParts={head,torso:body,arms,legs,phase:0};
      this.scene.add(mesh);this.remotePlayers.set(p.id,mesh);
    }
    mesh.userData.targetPosition=new THREE.Vector3(p.position?.x||0,0,p.position?.z||0);
    mesh.userData.targetRotation=p.rotation||0;
    mesh.position.copy(mesh.userData.targetPosition);
    mesh.rotation.y=p.rotation||0;
  }
  disconnect(){
    if(this.socket){this.socket.removeAllListeners();this.socket.disconnect();this.socket=null;}
    for(const mesh of this.remotePlayers.values())this.scene.remove(mesh);
    this.remotePlayers.clear();this.roomCode=null;this.selfId=null;this.hostId=null;this.isRoomHost=false;this.networkSessionToken=null;
  }
  look(dx,dy){const s=Number(this.settings.sensitivity)||1;this.yaw-=dx*.002*s;this.pitch=clamp(this.pitch-dy*.002*s,-1.35,1.35);}
  jump(){if(this.grounded&&!this.inVehicle){this.velocityY=7.2;this.grounded=false;}}
  toast(message){this.onToast?.(message);}
  emitHUD(){const w=LOADOUTS[this.loadoutIndex];this.onHUD?.({resources:{...this.resources},storage:{...this.storage},upgrades:{...this.upgrades},buildMode:this.buildMode,buildType:this.buildType,vehicle:this.inVehicle?.userData.kind||null,vehicleSpeed:this.inVehicle?Math.round(Math.abs(this.inVehicle.userData.speed||0)*3.6):0,health:this.health,weapon:w.name,weaponStyle:w.style,weaponColor:'#'+w.color.toString(16).padStart(6,'0'),boss:this.boss?{name:this.boss.userData.name,hp:this.boss.userData.hp,maxHp:this.boss.userData.maxHp}:null,kills:this.kills,wave:this.wave,endless:this.endless});}

  update(dt){
    if(!this.running)return;
    this.damageEffects?.update(dt);
    const playerMoving=this.inVehicle?Math.abs(this.inVehicle.userData.speed||0)>.35:((this.keys.has('KeyW')||this.keys.has('KeyA')||this.keys.has('KeyS')||this.keys.has('KeyD'))||Math.abs(this.input.moveX)>.15||Math.abs(this.input.moveY)>.15);
    if(this.playerAnimation){const a=this.playerAnimation;a.phase+=dt*(this.inVehicle?5.5:8.5);const swing=playerMoving?Math.sin(a.phase):0;for(let i=0;i<a.legs.length;i++)a.legs[i].rotation.x=swing*Math.pow(-1,i)*.52;for(let i=0;i<a.arms.length;i++)a.arms[i].rotation.x=-swing*Math.pow(-1,i)*.38;a.torso.position.y=1.22+(playerMoving?Math.abs(Math.sin(a.phase*2))*.035:0);a.head.rotation.y=this.thirdPerson?0:Math.sin(a.phase*.25)*.025;}
    for(const mesh of this.remotePlayers.values()){
      const parts=mesh.userData.animationParts;
      if(parts){parts.phase+=dt*4.2;for(let i=0;i<parts.arms.length;i++)parts.arms[i].rotation.x=Math.sin(parts.phase+i*Math.PI)*.3;for(let i=0;i<parts.legs.length;i++)parts.legs[i].rotation.x=Math.sin(parts.phase+i*Math.PI)*.24;parts.head.rotation.y=Math.sin(parts.phase*.5)*.08;}
    }
    for(const enemy of [...this.enemies,...(this.boss?[this.boss]:[])]){
      const parts=enemy.userData.animationParts;
      if(parts){parts.phase+=dt*(enemy.userData.kind==='boss'?1.5:3.2);const swing=Math.sin(parts.phase);if(parts.body)parts.body.rotation.z=swing*.035;if(parts.head)parts.head.rotation.y=swing*.12;for(let i=0;i<(parts.arms||[]).length;i++)parts.arms[i].rotation.x=Math.sin(parts.phase+i*Math.PI)*.42;for(let i=0;i<(parts.legs||[]).length;i++)parts.legs[i].rotation.x=Math.sin(parts.phase+i*Math.PI)*.34;}
    }
    const forward=new THREE.Vector3(-Math.sin(this.yaw),0,-Math.cos(this.yaw));const right=new THREE.Vector3(Math.cos(this.yaw),0,-Math.sin(this.yaw));
    const move=new THREE.Vector3();if(this.keys.has('KeyW')||this.input.moveY<-.15)move.add(forward);if(this.keys.has('KeyS')||this.input.moveY>.15)move.sub(forward);if(this.keys.has('KeyD')||this.input.moveX>.15)move.add(right);if(this.keys.has('KeyA')||this.input.moveX<-.15)move.sub(right);
    if(move.lengthSq())move.normalize();
    if(this.inVehicle){
      const vehicle = this.inVehicle, data = vehicle.userData;
      const throttle = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0) - this.input.moveY;
      const steering = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0) + this.input.moveX;
      const speedLimit = data.maxSpeed || (data.kind === 'buggy' ? 19 : 15);
      data.speed = clamp((data.speed || 0) + throttle * (data.acceleration || 11) * dt, -speedLimit * .42, speedLimit);
      data.speed *= Math.exp(-(Math.abs(throttle) > .05 ? 0.42 : 1.35) * dt);
      const grip = clamp(Math.abs(data.speed) / 3.5, 0, 1);
      vehicle.rotation.y -= steering * (data.turnRate || 1.8) * grip * dt * (data.speed < 0 ? -1 : 1);
      const vehicleForward = new THREE.Vector3(-Math.sin(vehicle.rotation.y), 0, -Math.cos(vehicle.rotation.y));
      const nextPosition = vehicle.position.clone().addScaledVector(vehicleForward, data.speed * dt);
      nextPosition.x = clamp(nextPosition.x, -124, 124);
      nextPosition.z = clamp(nextPosition.z, -124, 124);
      const footprint=data.kind==='buggy'?{x:1.25,z:1.7}:{x:.48,z:1.05};
      const blocked=(this.solidObstacles||[]).some(obstacle=>Math.abs(nextPosition.x-obstacle.x)<obstacle.halfX+footprint.x&&Math.abs(nextPosition.z-obstacle.z)<obstacle.halfZ+footprint.z);
      if(blocked){nextPosition.copy(vehicle.position);data.speed*=-.16;}
      vehicle.position.copy(nextPosition);
      this.yaw = vehicle.rotation.y;
      this.player.position.copy(vehicle.position);
      if (data.chassis) {
        data.chassis.rotation.z = -steering * grip * (data.kind === 'moto' ? .16 : .055);
        data.chassis.rotation.x = throttle < -.1 ? -.035 : throttle > .1 ? .025 : 0;
      }
      for (const wheel of data.wheels || []) wheel.mesh.rotation.x += data.speed * dt / wheel.radius;
      for (const pivot of data.frontWheels || []) pivot.rotation.y = steering * .42;
      this.vehicleHudClock=(this.vehicleHudClock||0)+dt;if(this.vehicleHudClock>.1){this.vehicleHudClock=0;this.emitHUD();}
    }else{
      move.multiplyScalar((7.5*this.upgrades.velocidade)*dt);this.player.position.add(move);
      this.velocityY-=19*dt;this.player.position.y+=this.velocityY*dt;if(this.player.position.y<=0){this.player.position.y=0;this.velocityY=0;this.grounded=true;}
    }
    this.player.position.x=clamp(this.player.position.x,-124,124);this.player.position.z=clamp(this.player.position.z,-124,124);this.player.rotation.y=this.yaw;
    this.weaponRig.visible=!this.thirdPerson&&!this.inVehicle;
    if(this.keys.has('KeyV')&&!this.viewKeyDown){this.viewKeyDown=true;this.toggleView();}if(!this.keys.has('KeyV'))this.viewKeyDown=false;
    this.updateCombat(dt);
    if(this.thirdPerson||this.inVehicle){const target=this.player.position.clone().add(new THREE.Vector3(0,1.55,0));const back=new THREE.Vector3(Math.sin(this.yaw),0,Math.cos(this.yaw));this.camera.position.copy(target).addScaledVector(back,this.inVehicle?6:4.8);this.camera.lookAt(target);}
    else{this.camera.position.set(this.player.position.x,this.player.position.y+1.7,this.player.position.z);this.camera.rotation.order='YXZ';this.camera.rotation.y=this.yaw;this.camera.rotation.x=this.pitch;}
    this.weaponRig.position.y=Math.sin(performance.now()*.004)*.012;
    if(this.weaponSwing>0){this.weaponSwing=Math.max(0,this.weaponSwing-dt);const progress=1-this.weaponSwing/.24;this.weaponModel.rotation.x=-Math.sin(progress*Math.PI)*.72;this.weaponModel.position.z=-Math.sin(progress*Math.PI)*.12;}else{this.weaponModel.rotation.x=0;this.weaponModel.position.z=0;}
    this.beacon.rotation.y+=dt*.7;
    for(const bot of this.npcs){const t=performance.now()*.00025+bot.userData.phase;bot.position.x=bot.userData.origin.x+Math.sin(t)*2.5;bot.position.z=bot.userData.origin.z+Math.cos(t*.8)*2.5;bot.rotation.y=Math.sin(t)*.5;}
    for(const mesh of this.remotePlayers.values()){if(mesh.userData.targetPosition){mesh.position.lerp(mesh.userData.targetPosition,Math.min(1,dt*12));mesh.rotation.y+=(mesh.userData.targetRotation-mesh.rotation.y)*Math.min(1,dt*12);}}
    for(const vehicle of this.vehicles){if(vehicle!==this.inVehicle&&vehicle.userData.targetPosition){vehicle.position.lerp(vehicle.userData.targetPosition,Math.min(1,dt*10));vehicle.rotation.y+=(vehicle.userData.targetRotation-vehicle.rotation.y)*Math.min(1,dt*10);}}
    if(this.socket?.connected){this.networkTick=(this.networkTick||0)+dt;if(this.networkTick>.05){this.networkTick=0;this.socket.emit('player:update',{position:this.player.position,rotation:this.yaw,weaponLevel:this.upgrades.arma,health:this.health,loadoutIndex:this.loadoutIndex});if(this.inVehicle)this.socket.emit('world:vehicle:update',{vehicleId:this.inVehicle.userData.id,position:this.inVehicle.position,rotation:this.inVehicle.rotation.y});}if(this.isRoomHost){this.networkSnapshotClock+=dt;if(this.networkSnapshotClock>.12){this.networkSnapshotClock=0;this.socket.emit('combat:world:snapshot',{enemies:this.enemies.filter(e=>e.parent).map(e=>({id:e.userData.netId,position:e.position,hp:e.userData.hp,maxHp:e.userData.maxHp,heavy:e.userData.heavy,speed:e.userData.speed})),boss:this.boss?{id:this.boss.userData.netId,name:this.boss.userData.name,index:this.boss.userData.index,position:this.boss.position,hp:this.boss.userData.hp,maxHp:this.boss.userData.maxHp}:null,bossIndex:this.bossIndex,kills:this.kills,wave:this.wave,endless:this.endless});}}}
  }
  animate=()=>{requestAnimationFrame(this.animate);const dt=Math.min(this.clock.getDelta(),.05);this.update(dt);this.renderer.render(this.scene,this.camera);};
}