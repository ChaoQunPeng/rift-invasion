import * as THREE from 'three';
import type { QualityLevel } from '../types/game';

interface ActiveParticleBurst {
  points: THREE.Points;
  velocities: Float32Array;
  age: number;
  lifetime: number;
  gravity: number;
  material: THREE.PointsMaterial;
}

interface ActiveBeam {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  age: number;
  lifetime: number;
}

interface ActiveRift {
  group: THREE.Group;
  outerRing: THREE.Mesh;
  innerDisc: THREE.Mesh;
  materials: THREE.MeshBasicMaterial[];
  age: number;
  lifetime: number;
}

interface ActiveShockwave {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  age: number;
  lifetime: number;
  maxScale: number;
}

/**
 * Procedural 3D visual effects manager:
 * dimensional spawn rifts, energy weapon beams, hit sparks, shockwaves, and death dissolve bursts.
 */
export class ParticleSystem {
  private readonly scene: THREE.Scene;
  private readonly bursts: ActiveParticleBurst[] = [];
  private readonly beams: ActiveBeam[] = [];
  private readonly rifts: ActiveRift[] = [];
  private readonly shockwaves: ActiveShockwave[] = [];

  // Shared geometries
  private readonly beamGeo = new THREE.CylinderGeometry(0.024, 0.045, 1, 6, 1, true);
  private readonly riftRingGeo = new THREE.TorusGeometry(1.15, 0.08, 10, 32);
  private readonly riftDiscGeo = new THREE.CircleGeometry(1.1, 24);
  private readonly shockwaveGeo = new THREE.RingGeometry(0.65, 1.0, 28);

  private readonly upVec = new THREE.Vector3(0, 1, 0);
  private readonly dirVec = new THREE.Vector3();
  private readonly midVec = new THREE.Vector3();

  private quality: QualityLevel = 'high';

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  public setQuality(quality: QualityLevel): void {
    this.quality = quality;
  }

  public spawnRift(position: THREE.Vector3): void {
    const group = new THREE.Group();
    group.position.copy(position);
    group.lookAt(0, 0, 0);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerRing = new THREE.Mesh(this.riftRingGeo, ringMat);
    group.add(outerRing);

    const discMat = new THREE.MeshBasicMaterial({
      color: 0x38e8ff,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const innerDisc = new THREE.Mesh(this.riftDiscGeo, discMat);
    group.add(innerDisc);

    group.scale.setScalar(0.05);
    this.scene.add(group);

    this.rifts.push({
      group,
      outerRing,
      innerDisc,
      materials: [ringMat, discMat],
      age: 0,
      lifetime: 1.15,
    });
  }

  public spawnBeam(start: THREE.Vector3, end: THREE.Vector3, isHit: boolean): void {
    this.dirVec.subVectors(end, start);
    const length = Math.max(0.2, this.dirVec.length());
    this.midVec.addVectors(start, end).multiplyScalar(0.5);

    const mat = new THREE.MeshBasicMaterial({
      color: isHit ? 0x38e8ff : 0x67e8f9,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const mesh = new THREE.Mesh(this.beamGeo, mat);
    mesh.position.copy(this.midVec);
    mesh.scale.set(1, length, 1);
    this.dirVec.normalize();
    mesh.quaternion.setFromUnitVectors(this.upVec, this.dirVec);

    this.scene.add(mesh);
    this.beams.push({
      mesh,
      material: mat,
      age: 0,
      lifetime: 0.11,
    });
  }

  public spawnHitSparks(position: THREE.Vector3, colorHex = 0x38e8ff): void {
    const count = this.quality === 'high' ? 18 : this.quality === 'medium' ? 12 : 8;
    this.spawnBurst(position, count, colorHex, 0.16, 4.5, 0.34, -2.5);
  }

  public spawnDeathExplosion(position: THREE.Vector3, colorHex = 0xa855f7): void {
    const count = this.quality === 'high' ? 48 : this.quality === 'medium' ? 30 : 18;
    // Main energy explosion
    this.spawnBurst(position, count, colorHex, 0.24, 7.2, 0.72, -1.2);
    // Upward cyan dissolve embers
    const emberCount = Math.floor(count * 0.45);
    this.spawnBurst(position, emberCount, 0x38e8ff, 0.18, 3.2, 0.9, 2.2);

    // Expanding shockwave ring facing player
    const swMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sw = new THREE.Mesh(this.shockwaveGeo, swMat);
    sw.position.copy(position);
    sw.lookAt(0, 0, 0);
    sw.scale.setScalar(0.2);
    this.scene.add(sw);

    this.shockwaves.push({
      mesh: sw,
      material: swMat,
      age: 0,
      lifetime: 0.45,
      maxScale: 3.4,
    });
  }

  public update(dt: number): void {
    // 1. Update particle bursts
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.age += dt;
      if (b.age >= b.lifetime) {
        this.scene.remove(b.points);
        b.points.geometry.dispose();
        b.material.dispose();
        this.bursts.splice(i, 1);
        continue;
      }

      const posAttr = b.points.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const vels = b.velocities;
      const drag = Math.exp(-2.8 * dt);

      for (let j = 0; j < arr.length; j += 3) {
        vels[j] *= drag;
        vels[j + 1] = vels[j + 1] * drag + b.gravity * dt;
        vels[j + 2] *= drag;

        arr[j] += vels[j] * dt;
        arr[j + 1] += vels[j + 1] * dt;
        arr[j + 2] += vels[j + 2] * dt;
      }
      posAttr.needsUpdate = true;

      const t = b.age / b.lifetime;
      b.material.opacity = 1 - t * t;
    }

    // 2. Update beams
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const beam = this.beams[i];
      beam.age += dt;
      if (beam.age >= beam.lifetime) {
        this.scene.remove(beam.mesh);
        beam.material.dispose();
        this.beams.splice(i, 1);
        continue;
      }
      const remain = 1 - beam.age / beam.lifetime;
      beam.material.opacity = remain * 0.92;
      beam.mesh.scale.x = remain;
      beam.mesh.scale.z = remain;
    }

    // 3. Update rifts
    for (let i = this.rifts.length - 1; i >= 0; i--) {
      const rift = this.rifts[i];
      rift.age += dt;
      if (rift.age >= rift.lifetime) {
        this.scene.remove(rift.group);
        rift.materials.forEach((m) => m.dispose());
        this.rifts.splice(i, 1);
        continue;
      }
      const p = rift.age / rift.lifetime;
      // Open fast, then collapse smoothly
      const scale = p < 0.35 ? p / 0.35 : 1 - (p - 0.35) / 0.65;
      rift.group.scale.setScalar(Math.max(0.01, scale * 1.15));
      rift.outerRing.rotation.z += dt * 4.5;
      rift.innerDisc.rotation.z -= dt * 3;
      rift.materials[0].opacity = Math.max(0, scale * 0.9);
      rift.materials[1].opacity = Math.max(0, scale * 0.45);
    }

    // 4. Update shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += dt;
      if (sw.age >= sw.lifetime) {
        this.scene.remove(sw.mesh);
        sw.material.dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const p = sw.age / sw.lifetime;
      const eased = 1 - Math.pow(1 - p, 2);
      sw.mesh.scale.setScalar(0.2 + eased * sw.maxScale);
      sw.material.opacity = (1 - p) * 0.85;
    }
  }

  public clear(): void {
    for (const b of this.bursts) {
      this.scene.remove(b.points);
      b.points.geometry.dispose();
      b.material.dispose();
    }
    this.bursts.length = 0;

    for (const beam of this.beams) {
      this.scene.remove(beam.mesh);
      beam.material.dispose();
    }
    this.beams.length = 0;

    for (const rift of this.rifts) {
      this.scene.remove(rift.group);
      rift.materials.forEach((m) => m.dispose());
    }
    this.rifts.length = 0;

    for (const sw of this.shockwaves) {
      this.scene.remove(sw.mesh);
      sw.material.dispose();
    }
    this.shockwaves.length = 0;
  }

  public dispose(): void {
    this.clear();
    this.beamGeo.dispose();
    this.riftRingGeo.dispose();
    this.riftDiscGeo.dispose();
    this.shockwaveGeo.dispose();
  }

  private spawnBurst(
    origin: THREE.Vector3,
    count: number,
    colorHex: number,
    size: number,
    speed: number,
    lifetime: number,
    gravity: number
  ): void {
    // Cap concurrent bursts on mobile
    const maxBursts = this.quality === 'high' ? 24 : 14;
    if (this.bursts.length >= maxBursts) {
      const oldest = this.bursts.shift()!;
      this.scene.remove(oldest.points);
      oldest.points.geometry.dispose();
      oldest.material.dispose();
    }

    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = origin.x;
      positions[i * 3 + 1] = origin.y;
      positions[i * 3 + 2] = origin.z;

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const spd = speed * (0.35 + Math.random() * 0.85);
      velocities[i * 3] = Math.sin(phi) * Math.cos(theta) * spd;
      velocities[i * 3 + 1] = Math.cos(phi) * spd;
      velocities[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * spd;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const mat = new THREE.PointsMaterial({
      color: colorHex,
      size,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const points = new THREE.Points(geo, mat);
    this.scene.add(points);

    this.bursts.push({
      points,
      velocities,
      age: 0,
      lifetime,
      gravity,
      material: mat,
    });
  }
}
