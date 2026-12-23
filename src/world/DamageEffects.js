import * as THREE from 'three';

const WEAPON_DAMAGE_STYLE = [
  'slash', 'dent', 'bullet', 'puncture', 'plasma',
  'slash', 'slash', 'dent', 'tear', 'burn',
];

export class DamageEffects {
  constructor(scene) {
    this.scene = scene;
    this.particles = [];
    this.detachedParts = [];
    this.materials = {
      groove: new THREE.MeshStandardMaterial({ color: 0x171b1c, metalness: 0.72, roughness: 0.42 }),
      edge: new THREE.MeshStandardMaterial({ color: 0xa94e3d, metalness: 0.62, roughness: 0.3, emissive: 0x35100a, emissiveIntensity: 0.35 }),
      dent: new THREE.MeshStandardMaterial({ color: 0x22292c, metalness: 0.86, roughness: 0.48 }),
      soot: new THREE.MeshStandardMaterial({ color: 0x101214, metalness: 0.15, roughness: 1 }),
      ember: new THREE.MeshBasicMaterial({ color: 0xff6a24 }),
      hole: new THREE.MeshStandardMaterial({ color: 0x080b0c, metalness: 0.35, roughness: 0.95 }),
    };
  }

  apply(target, weaponIndex, worldPoint = null) {
    if (!target?.isObject3D || !target.parent) return;
    const style = WEAPON_DAMAGE_STYLE[weaponIndex] || 'slash';
    const point = worldPoint?.isVector3 ? worldPoint.clone() : target.localToWorld(new THREE.Vector3(0, target.userData.kind === 'boss' ? 2.2 : 1.05, -0.28));
    const local = target.worldToLocal(point);
    const marks = target.userData.damageMarks || (target.userData.damageMarks = []);
    const mark = new THREE.Group();
    mark.position.copy(local);
    mark.position.z -= 0.035;
    mark.rotation.z = ((marks.length % 5) - 2) * 0.16;
    target.add(mark);

    if (style === 'dent') {
      const crater = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 8), this.materials.dent);
      crater.scale.set(1.25, 0.7, 0.16);
      mark.add(crater);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.025, 5, 16), this.materials.edge);
      rim.scale.set(1.25, 0.7, 0.5);
      mark.add(rim);
      this._particles(point, 5, 0x9ca9aa, 0.45);
    } else if (style === 'bullet' || style === 'puncture') {
      const radius = style === 'bullet' ? 0.075 : 0.11;
      const hole = new THREE.Mesh(new THREE.CircleGeometry(radius, 12), this.materials.hole);
      mark.add(hole);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.18, 0.018, 5, 12), this.materials.edge);
      mark.add(rim);
      if (style === 'puncture') {
        const split = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.42, 0.018), this.materials.groove);
        split.rotation.z = 0.12;
        split.position.y = -0.2;
        mark.add(split);
      }
      this._particles(point, 3, 0xffb05a, 0.28);
    } else if (style === 'burn' || style === 'plasma') {
      const scorch = new THREE.Mesh(new THREE.CircleGeometry(style === 'burn' ? 0.25 : 0.17, 18), this.materials.soot);
      mark.add(scorch);
      const hot = new THREE.Mesh(new THREE.CircleGeometry(style === 'burn' ? 0.12 : 0.09, 14), this.materials.ember);
      hot.position.z = 0.012;
      hot.material = this.materials.ember;
      mark.add(hot);
      if (style === 'plasma') {
        const cut = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.58, 0.025), this.materials.edge);
        cut.rotation.z = 0.32;
        mark.add(cut);
      }
      this._particles(point, style === 'burn' ? 9 : 5, style === 'burn' ? 0xff6a24 : 0x9d6cff, 0.7);
    } else {
      const length = style === 'tear' ? 0.62 : 0.48;
      for (let i = 0; i < (style === 'tear' ? 3 : 2); i++) {
        const groove = new THREE.Mesh(new THREE.BoxGeometry(style === 'tear' ? 0.075 : 0.045, length * (1 - i * 0.12), 0.028), this.materials.groove);
        groove.rotation.z = (i - 1) * 0.28;
        groove.position.x = (i - 1) * 0.11;
        mark.add(groove);
        const edge = new THREE.Mesh(new THREE.BoxGeometry(0.018, length * 0.88, 0.02), this.materials.edge);
        edge.rotation.z = groove.rotation.z;
        edge.position.set(groove.position.x + 0.045, 0, 0.012);
        mark.add(edge);
      }
      this._particles(point, style === 'tear' ? 7 : 4, 0xaeb8b8, 0.4);
    }

    marks.push(mark);
    if ((style === 'slash' || style === 'tear' || style === 'plasma') && marks.length % 3 === 0) {
      this._severLimb(target);
    }
    while (marks.length > 14) {
      const old = marks.shift();
      old.parent?.remove(old);
      old.traverse((node) => { if (node.isMesh) node.geometry.dispose(); });
    }
  }

  _severLimb(target) {
    const parts = target.userData.animationParts;
    if (!parts) return;
    const candidates = [...(parts.arms || []), ...(parts.legs || [])].filter((limb) => !limb.userData.severed);
    const limb = candidates[0];
    if (!limb) return;
    target.updateMatrixWorld(true);
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    limb.getWorldPosition(position);
    limb.getWorldQuaternion(quaternion);
    limb.getWorldScale(scale);
    limb.parent?.remove(limb);
    this.scene.add(limb);
    limb.position.copy(position);
    limb.quaternion.copy(quaternion);
    limb.scale.copy(scale);
    limb.userData.severed = true;
    limb.userData.velocity = new THREE.Vector3((Math.random() - .5) * 2, 2.2 + Math.random() * 1.2, (Math.random() - .5) * 2);
    limb.userData.life = 4;
    this.detachedParts.push(limb);
    if (parts.arms) parts.arms = parts.arms.filter((item) => item !== limb);
    if (parts.legs) parts.legs = parts.legs.filter((item) => item !== limb);
    this._particles(position, 8, 0x9b4435, .55);
  }

  _particles(origin, count, color, life) {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.025 + Math.random() * 0.035, 5, 4),
        new THREE.MeshBasicMaterial({ color, transparent: true })
      );
      mesh.position.copy(origin);
      mesh.userData.velocity = new THREE.Vector3(
        (Math.random() - 0.5) * 2.2,
        Math.random() * 2.4,
        (Math.random() - 0.5) * 2.2
      );
      mesh.userData.life = life * (0.65 + Math.random() * 0.7);
      mesh.userData.maxLife = mesh.userData.life;
      this.scene.add(mesh);
      this.particles.push(mesh);
    }
  }

  update(dt) {
    for (let i = this.detachedParts.length - 1; i >= 0; i--) {
      const limb = this.detachedParts[i];
      limb.userData.life -= dt;
      limb.position.addScaledVector(limb.userData.velocity, dt);
      limb.userData.velocity.y -= 9.2 * dt;
      limb.rotation.x += dt * 3.5;
      limb.rotation.z += dt * 2.1;
      if (limb.position.y < .12) {
        limb.position.y = .12;
        limb.userData.velocity.y *= -.22;
        limb.userData.velocity.x *= .72;
        limb.userData.velocity.z *= .72;
      }
      if (limb.userData.life <= 0) {
        this.scene.remove(limb);
        limb.traverse((node) => { if (node.isMesh) node.geometry.dispose(); });
        this.detachedParts.splice(i, 1);
      }
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const particle = this.particles[i];
      particle.userData.life -= dt;
      particle.position.addScaledVector(particle.userData.velocity, dt);
      particle.userData.velocity.y -= 4.5 * dt;
      particle.material.opacity = Math.max(0, particle.userData.life / particle.userData.maxLife);
      if (particle.userData.life <= 0) {
        this.scene.remove(particle);
        particle.geometry.dispose();
        particle.material.dispose();
        this.particles.splice(i, 1);
      }
    }
  }

  reset() {
    for (const particle of this.particles) {
      this.scene.remove(particle);
      particle.geometry.dispose();
      particle.material.dispose();
    }
    this.particles.length = 0;
    for (const limb of this.detachedParts) {
      this.scene.remove(limb);
      limb.traverse((node) => { if (node.isMesh) node.geometry.dispose(); });
    }
    this.detachedParts.length = 0;
  }

  dispose() {
    this.reset();
    Object.values(this.materials).forEach((material) => material.dispose());
  }
}
