export class InputController {
  constructor(game) {
    this.game = game;
    this.moveX = 0; this.moveY = 0;
    this.enabled = false;
    this.touchBound = false;
    this.pointer = null;
    this.bind();
  }
  bind() {
    addEventListener('keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
      this.game.keys.add(e.code);
      if (e.code === 'Space' && this.enabled) this.game.jump();
    });
    addEventListener('keyup', (e) => this.game.keys.delete(e.code));
    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === this.game.canvas && this.enabled) this.game.look(e.movementX, e.movementY);
    });
    this.game.canvas.addEventListener('click', () => {
      if (this.enabled && !this.game.isMobile() && document.pointerLockElement !== this.game.canvas) this.game.canvas.requestPointerLock?.();
    });
  }
  enable() { this.enabled = true; this.setupTouch(); }
  disable() { this.enabled = false; this.moveX = 0; this.moveY = 0; this.game.keys.clear(); }
  setupTouch() {
    if (this.touchBound) return;
    const joystick = document.querySelector('#joystick');
    const knob = document.querySelector('#stick-knob');
    const look = document.querySelector('#look-zone');
    const jump = document.querySelector('#jump-button');
    if (!joystick || !knob || !look || !jump) return;
    this.touchBound = true;
    let stickId = null, lookId = null, lastX = 0, lastY = 0;
    const moveStick = (e) => {
      const r = joystick.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const dx = e.clientX - cx, dy = e.clientY - cy;
      const len = Math.hypot(dx, dy), max = r.width * 0.34, scale = len > max ? max / len : 1;
      const x = dx * scale, y = dy * scale;
      knob.style.transform = `translate(${x}px, ${y}px)`;
      this.moveX = x / max; this.moveY = y / max;
    };
    joystick.addEventListener('pointerdown', (e) => { stickId = e.pointerId; joystick.setPointerCapture(e.pointerId); moveStick(e); });
    joystick.addEventListener('pointermove', (e) => { if (e.pointerId === stickId) moveStick(e); });
    const release = (e) => { if (e.pointerId !== stickId) return; stickId = null; this.moveX = 0; this.moveY = 0; knob.style.transform = 'translate(0,0)'; };
    joystick.addEventListener('pointerup', release); joystick.addEventListener('pointercancel', release);
    look.addEventListener('pointerdown', (e) => { lookId = e.pointerId; lastX = e.clientX; lastY = e.clientY; look.setPointerCapture(e.pointerId); });
    look.addEventListener('pointermove', (e) => {
      if (e.pointerId !== lookId) return;
      this.game.look(e.clientX - lastX, e.clientY - lastY);
      lastX = e.clientX; lastY = e.clientY;
    });
    const endLook = (e) => { if (e.pointerId === lookId) lookId = null; };
    look.addEventListener('pointerup', endLook); look.addEventListener('pointercancel', endLook);
    jump.addEventListener('pointerdown', (e) => { e.preventDefault(); this.game.jump(); });
  }
}