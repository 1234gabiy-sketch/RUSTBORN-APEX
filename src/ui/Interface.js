import { io } from 'socket.io-client';

export class Interface {
  constructor({ onStart, onExit, onSettings, onToggleView, onInteract, onBuild, onRide, onMine, onPlace, onAttack, onWeaponCycle }) {
    this.onStart = onStart; this.onExit = onExit; this.onSettings = onSettings; this.onToggleView = onToggleView;
    this.onInteract = onInteract; this.onBuild = onBuild; this.onRide = onRide; this.onMine = onMine; this.onPlace = onPlace; this.onAttack = onAttack; this.onWeaponCycle = onWeaponCycle;
    this.settings = this.readSettings();
    this.socket = null;
  }
  readSettings() {
    try { return { volume: 70, sensitivity: 1, quality: 'alto', ...(JSON.parse(localStorage.getItem('ra-settings') || '{}')) }; }
    catch { return { volume: 70, sensitivity: 1, quality: 'alto' }; }
  }
  mount() {
    this.root = document.querySelector('#ui');
    this.root.innerHTML = `
      <section id="main-menu" class="screen">
        <div class="brand"><div class="eyebrow">PROTOCOLO DE SOBREVIVÊNCIA // 2089</div><h1>RUSTBORN<span>: APEX</span></h1><p>O mundo enferrujou. Tu ainda funcionas.</p></div>
        <div class="menu-panel">
          <button class="primary" data-action="solo">INICIAR SOZINHO</button>
          <button data-action="multi">MULTIPLAYER</button>
          <button data-action="settings">CONFIGURAÇÕES</button>
          <div class="menu-foot"><span>BUILD 0.1.0 // SETOR ZERO</span><span>10 PILOTOS MÁX.</span></div>
        </div>
      </section>
      <section id="multi-menu" class="screen hidden">
        <div class="panel">
          <button class="back" data-action="home">← VOLTAR</button><div class="eyebrow">REDE DE SOBREVIVENTES</div><h2>MULTIPLAYER</h2>
          <label>Nome de piloto<input id="pilot-name" maxlength="18" value="PILOTO" /></label>
          <div class="split"><button class="primary" data-action="create-room">CRIAR SALA</button><button data-action="refresh">ATUALIZAR</button></div>
          <div class="room-create">
            <label>Dificuldade<select id="difficulty"><option value="facil">Fácil</option><option value="normal" selected>Normal</option><option value="dificil">Difícil</option><option value="apocalipse">Apocalipse</option></select></label>
            <label class="toggle"><input id="pvp" type="checkbox" /> PvP ativado</label>
          </div>
          <div class="room-join"><label>Código da sala<input id="room-code" maxlength="6" placeholder="EX: A1B2C3" /></label><button data-action="join-room">ENTRAR</button></div>
          <div class="room-heading">SALAS DISPONÍVEIS <span id="room-count">0</span></div><div id="room-list" class="room-list"><p class="muted">A ligar ao servidor…</p></div>
        </div>
      </section>
      <section id="settings-menu" class="screen hidden">
        <div class="panel settings-panel"><button class="back" data-action="home">← VOLTAR</button><div class="eyebrow">AJUSTA O TEU EQUIPAMENTO</div><h2>CONFIGURAÇÕES</h2>
          <label>Volume geral <output id="volume-value">${this.settings.volume}%</output><input id="volume" type="range" min="0" max="100" value="${this.settings.volume}" /></label>
          <label>Sensibilidade do rato/toque <output id="sensitivity-value">${this.settings.sensitivity}</output><input id="sensitivity" type="range" min="0.2" max="3" step="0.1" value="${this.settings.sensitivity}" /></label>
          <label>Qualidade gráfica<select id="quality"><option value="baixo">Baixo</option><option value="medio">Médio</option><option value="alto">Alto</option></select></label>
          <div class="controls-info"><b>PC</b> WASD mover · Espaço saltar · Rato olhar/atacar · Q trocar arma · R atacar · V câmara · F entrar/sair do veículo<br/><b>VEÍCULOS</b> W acelerar · S travar/recuar · A/D virar<br/><b>MOBILE</b> Joystick mover/conduzir · Arrastar lado direito olhar · botões de ação</div>
          <button class="primary" data-action="save-settings">GUARDAR CONFIGURAÇÕES</button>
        </div>
      </section>
      <section id="game-hud" class="hidden">
        <div class="hud-top"><div class="hud-logo">R:A <span>APEX</span></div><div id="status">SETOR ZERO</div><button data-action="toggle-view">VISTA</button><button data-action="exit">SAIR</button></div>
        <div class="crosshair">+</div><div id="vehicle-hud" class="vehicle-hud hidden"><b id="vehicle-name">BUGGY</b><strong id="vehicle-speed">0 KM/H</strong><small>W/S ACELERAR/TRAVAR · A/D VIRAR</small></div><div class="hud-bottom"><div><small>INTEGRIDADE</small><strong id="health-value">100%</strong></div><div><small>SETOR</small><strong>ZERO</strong></div><div><small>ARMA</small><strong id="weapon-value">FACÃO</strong></div></div>
        <div id="touch-controls"><div id="joystick"><div id="stick-knob"></div></div><div id="look-zone"></div><button id="jump-button">JUMP</button></div>
        <div id="players" class="players"></div><div id="sandbox-hud" class="sandbox-hud"><div class="resource-line"><span>FERRO <b id="res-ferro">12</b></span><span>COBRE <b id="res-cobre">5</b></span><span>SUCATA <b id="res-sucata">14</b></span><span>CRISTAL <b id="res-cristal">2</b></span></div><div class="upgrade-line" id="upgrade-line">VIDA 100 · BLINDAGEM 0 · VELOCIDADE 1.0</div><div class="weapon-line" id="weapon-line">FACÃO · CORTE RÁPIDO · Q TROCAR · R ATACAR</div><div class="boss-line hidden" id="boss-line"><span id="boss-name">BOSS</span><div class="boss-track"><i id="boss-fill"></i></div></div><div class="build-line" id="build-line">B CONSTRUIR · 1 PAREDE · 2 PISO · 3 PORTA · 4 JANELA</div></div><div class="mobile-actions"><button data-action="interact">E · USAR</button><button data-action="build">CONSTRUIR</button><button data-action="mine">MINAR</button><button data-action="place">COLOCAR</button><button data-action="ride">F · VEÍCULO</button><button data-action="attack">ATACAR</button><button data-action="weapon">PRÓXIMA ARMA</button></div>
      </section>
      <div id="toast" class="toast hidden"></div>`;
    this.root.addEventListener('click', (e) => {
      const action = e.target.closest('[data-action]')?.dataset.action;
      if (action) this.action(action);
    });
    this.root.querySelector('#volume').addEventListener('input', (e) => this.root.querySelector('#volume-value').textContent = e.target.value + '%');
    this.root.querySelector('#sensitivity').addEventListener('input', (e) => this.root.querySelector('#sensitivity-value').textContent = e.target.value);
    this.root.querySelector('#quality').value = this.settings.quality;
    this.show('main-menu');
  }
  show(id) {
    for (const el of this.root.querySelectorAll('.screen')) el.classList.add('hidden');
    this.root.querySelector('#game-hud').classList.add('hidden');
    if (id === 'game-hud') this.root.querySelector('#game-hud').classList.remove('hidden');
    else this.root.querySelector('#' + id).classList.remove('hidden');
  }
  async action(action) {
    if (action === 'solo') { this.show('game-hud'); this.onStart({ mode: 'solo' }); }
    if (action === 'multi') { this.show('multi-menu'); this.refreshRooms(); }
    if (action === 'settings') this.show('settings-menu');
    if (action === 'home') { this.disconnectBrowserSocket(); this.show('main-menu'); }
    if (action === 'toggle-view') this.onToggleView?.();
    if (action === 'interact') this.onInteract?.();
    if (action === 'build') this.onBuild?.();
    if (action === 'ride') this.onRide?.();
    if (action === 'mine') this.onMine?.();
    if (action === 'place') this.onPlace?.();
    if (action === 'attack') this.onAttack?.();
    if (action === 'weapon') this.onWeaponCycle?.();
    if (action === 'exit') { this.onExit(); this.disconnectBrowserSocket(); this.show('main-menu'); }
    if (action === 'save-settings') {
      this.settings = { volume: Number(this.root.querySelector('#volume').value), sensitivity: Number(this.root.querySelector('#sensitivity').value), quality: this.root.querySelector('#quality').value };
      localStorage.setItem('ra-settings', JSON.stringify(this.settings)); this.onSettings(this.settings); this.toast('CONFIGURAÇÕES GUARDADAS');
    }
    if (action === 'create-room') {
      this.disconnectBrowserSocket();
      this.show('game-hud');
      this.onStart({ mode: 'multi', name: this.name(), difficulty: this.root.querySelector('#difficulty').value, pvp: this.root.querySelector('#pvp').checked });
    }
    if (action === 'join-room') {
      this.disconnectBrowserSocket();
      const code = this.root.querySelector('#room-code').value.trim().toUpperCase();
      if (code.length !== 6) return this.toast('INTRODUZ UM CÓDIGO DE 6 CARACTERES');
      this.show('game-hud'); this.onStart({ mode: 'multi', roomCode: code, name: this.name() });
    }
    if (action === 'refresh') this.refreshRooms();
  }
  name() { return this.root.querySelector('#pilot-name').value.trim() || 'PILOTO'; }
  refreshRooms() {
    this.disconnectBrowserSocket();
    const url = import.meta.env.VITE_SERVER_URL || (location.hostname === 'localhost' ? 'http://localhost:3001' : location.origin);
    this.socket = io(url);
    this.socket.on('connect', () => this.socket.emit('rooms:list:request'));
    this.socket.on('rooms:list', (rooms) => this.renderRooms(rooms));
    this.socket.on('connect_error', () => { this.root.querySelector('#room-list').innerHTML = '<p class="muted">Servidor indisponível. Podes criar uma sala assim que a ligação estiver ativa.</p>'; });
  }
  disconnectBrowserSocket() { if (this.socket) { this.socket.disconnect(); this.socket = null; } }
  renderRooms(rooms) {
    this.root.querySelector('#room-count').textContent = rooms.length;
    const list = this.root.querySelector('#room-list');
    if (!rooms.length) { list.innerHTML = '<p class="muted">Ainda não há salas públicas. Cria a primeira.</p>'; return; }
    list.innerHTML = rooms.map((room) => `<div class="room-row"><div><b>${room.code}</b><small>${room.difficulty.toUpperCase()} · ${room.pvp ? 'PVP' : 'COOP'}</small></div><span>${room.count}/10</span><button data-room="${room.code}">ENTRAR</button></div>`).join('');
    list.querySelectorAll('[data-room]').forEach((button) => button.addEventListener('click', () => {
      this.root.querySelector('#room-code').value = button.dataset.room;
      this.action('join-room');
    }));
  }
  setGameState(state = {}) {
    if (state.resources) for (const [key, value] of Object.entries(state.resources)) { const el = this.root.querySelector('#res-' + key); if (el) el.textContent = value; }
    if (state.upgrades) { const u = state.upgrades; this.root.querySelector('#upgrade-line').textContent = 'VIDA MÁX. ' + u.vida + ' · BLINDAGEM ' + Math.round(u.blindagem) + ' · VELOCIDADE ' + u.velocidade.toFixed(2) + ' · ARSENAL NÍVEL ' + u.arma; }
    const health=this.root.querySelector('#health-value');if(health&&state.health!==undefined)health.textContent=Math.ceil(state.health)+'%';
    const weapon=this.root.querySelector('#weapon-value');if(weapon&&state.weapon)weapon.textContent=state.weapon;
    const weaponLine=this.root.querySelector('#weapon-line');if(weaponLine&&state.weapon)weaponLine.textContent=state.weapon+' · '+state.weaponStyle+' · Q TROCAR · R ATACAR';
    const bossLine=this.root.querySelector('#boss-line');if(bossLine){bossLine.classList.toggle('hidden',!state.boss);if(state.boss){this.root.querySelector('#boss-name').textContent=state.boss.name+' · '+Math.ceil(state.boss.hp)+' / '+Math.ceil(state.boss.maxHp);this.root.querySelector('#boss-fill').style.width=Math.max(0,state.boss.hp/state.boss.maxHp*100)+'%';}}
    const status=this.root.querySelector('#status');if(status&&state.endless)status.textContent='MODO INFINITO · ONDA '+state.wave+' · BAIXAS '+state.kills;
    const build = this.root.querySelector('#build-line'); if (build) build.textContent = state.buildMode ? 'CONSTRUÇÃO ATIVA · ' + state.buildType.toUpperCase() + ' · CLIQUE PARA COLOCAR' : 'B CONSTRUIR · 1 PAREDE · 2 PISO · 3 PORTA · 4 JANELA';
    const ride = this.root.querySelector('[data-action="ride"]'); if (ride) ride.textContent = state.vehicle ? 'SAIR DO ' + state.vehicle.toUpperCase() : 'F · VEÍCULO';
    const vehicleHud=this.root.querySelector('#vehicle-hud');if(vehicleHud){vehicleHud.classList.toggle('hidden',!state.vehicle);if(state.vehicle){this.root.querySelector('#vehicle-name').textContent=state.vehicle.toUpperCase();this.root.querySelector('#vehicle-speed').textContent=(state.vehicleSpeed||0)+' KM/H';}}
  }
  setStatus(status) { const el = this.root.querySelector('#status'); if (el) el.textContent = status; }
  setPlayers(players = []) { const el = this.root.querySelector('#players'); if (el) el.textContent = `PILOTOS NA SALA: ${players.length}/10`; }
  toast(message) {
    const el = this.root.querySelector('#toast'); el.textContent = message; el.classList.remove('hidden');
    clearTimeout(this.toastTimer); this.toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
  }
}