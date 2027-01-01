import { BEAM_TIP_RADIUS } from './WeaponSystem';
import { Rift } from './Rift';
import * as THREE from 'three';
import type { QualityLevel } from '../types/game';

interface PooledBubble {
  active: boolean;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  lifetime: number;
  baseScale: number;
  buoyancy: number;
  wobblePhase: number;
  r: number;
  g: number;
  b: number;
}

interface PooledShard {
  active: boolean;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  rvx: number;
  rvy: number;
  rvz: number;
  age: number;
  lifetime: number;
  baseScale: number;
}

interface ActiveBeam {
  /** 记录开火时的宽度，消散过程中不受后续拾取影响。 */
  widthScale: number;
  outerMesh: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  innerMesh: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  orbMesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  startX: number;
  startY: number;
  startZ: number;
  endX: number;
  endY: number;
  endZ: number;
  age: number;
  lifetime: number;
}

interface ActiveShockwave {
  mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  age: number;
  lifetime: number;
  maxScale: number;
}

const MAX_BUBBLES = 180;
const MAX_SHARDS = 80;

const INSTANCED_BUBBLE_VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute float aOpacity;

  varying vec3 vViewNormal;
  varying vec3 vViewPos;
  varying vec3 vColor;
  varying float vOpacity;

  void main() {
    vColor = aColor;
    vOpacity = aOpacity;

    // 显式展开前三列构造 mat3，确保 WebGL1（GLSL ES 1.00）及小程序环境零兼容风险
    mat3 instBasis = mat3(
      instanceMatrix[0].xyz,
      instanceMatrix[1].xyz,
      instanceMatrix[2].xyz
    );
    vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    vViewPos = -mvPosition.xyz;
    vec3 rawNormal = normalMatrix * (instBasis * normal);
    float nLen = length(rawNormal);
    vViewNormal = nLen > 0.0001 ? rawNormal / nLen : vec3(0.0, 0.0, 1.0);

    gl_Position = projectionMatrix * mvPosition;
  }
`;

const INSTANCED_BUBBLE_FRAG = /* glsl */ `
  varying vec3 vViewNormal;
  varying vec3 vViewPos;
  varying vec3 vColor;
  varying float vOpacity;

  void main() {
    if (vOpacity <= 0.01) discard;
    vec3 N = normalize(vViewNormal);
    vec3 V = normalize(vViewPos);
    float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);
    float fresnel = pow(max(0.0001, 1.0 - ndotv), 1.75);
    vec3 H = normalize(normalize(vec3(0.45, 0.78, 0.55)) + V);
    float spec = pow(max(dot(N, H), 0.0001), 18.0);

    // 彩色半透明荧光泡泡质感：边缘亮丽、中心通透、顶部带糖果高光
    vec3 col = mix(vColor * 0.78, mix(vColor, vec3(1.0), 0.55), fresnel);
    col += vec3(1.0) * spec * 0.85;
    float alpha = vOpacity * (0.24 + fresnel * 0.72 + spec * 0.45);
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
  }
`;

/**
 * 程序化霓虹果冻视觉特效管理器：
 * - 对象池化的单 DrawCall 彩色半透明荧光泡泡（带轻微上浮与重力消散）+ 几何碎块。
 * - 双层高饱和霓虹脉冲光束 + 高速飞行能量弹头 + 短暂拖尾消散。
 * - 异界漩涡裂缝管理与击破扩散光环。
 * 严格零 DOM 访问，零主循环对象分配。
 */
export class ParticleSystem {
  private readonly scene: THREE.Scene;
  private readonly rifts: Rift[] = [];
  private readonly beams: ActiveBeam[] = [];
  private readonly shockwaves: ActiveShockwave[] = [];

  // 共享几何体
  // 收窄近端光晕和亮芯，保留枪口环轮廓，减轻透视放大的扇形效果。
  private readonly beamOuterGeo = new THREE.CylinderGeometry(BEAM_TIP_RADIUS, 0.026, 1, 8, 1, true);
  private readonly beamInnerGeo = new THREE.CylinderGeometry(0.006, 0.009, 1, 6, 1, true);
  private readonly boltOrbGeo = new THREE.SphereGeometry(0.085, 8, 6);
  private readonly shockwaveGeo = new THREE.RingGeometry(0.68, 1.0, 32);

  // 对象池：荧光泡泡（InstancedMesh，1 draw call）
  private readonly bubbleGeo = new THREE.SphereGeometry(1, 10, 8);
  private readonly bubbleMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: INSTANCED_BUBBLE_VERT,
    fragmentShader: INSTANCED_BUBBLE_FRAG,
  });
  private readonly bubbleMesh: THREE.InstancedMesh;
  private readonly bubbleColors = new Float32Array(MAX_BUBBLES * 3);
  private readonly bubbleOpacities = new Float32Array(MAX_BUBBLES);
  private readonly bubbleColorAttr: THREE.InstancedBufferAttribute;
  private readonly bubbleOpacityAttr: THREE.InstancedBufferAttribute;
  private readonly bubbles: PooledBubble[] = [];
  private bubbleCursor = 0;

  // 对象池：几何碎块（InstancedMesh，1 draw call）
  private readonly shardGeo = new THREE.OctahedronGeometry(1, 0);
  private readonly shardMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.92,
  });
  private readonly shardMesh: THREE.InstancedMesh;
  private readonly shards: PooledShard[] = [];
  private shardCursor = 0;

  // 复用临时对象，防止 update 主循环产生 GC
  private readonly upVec = new THREE.Vector3(0, 1, 0);
  private readonly dirVec = new THREE.Vector3();
  private readonly midVec = new THREE.Vector3();
  private readonly dummy = new THREE.Object3D();
  private readonly tempColor = new THREE.Color();

  private quality: QualityLevel = 'high';

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    // 初始化泡泡 InstancedMesh 对象池
    this.bubbleColorAttr = new THREE.InstancedBufferAttribute(this.bubbleColors, 3);
    this.bubbleOpacityAttr = new THREE.InstancedBufferAttribute(this.bubbleOpacities, 1);
    this.bubbleGeo.setAttribute('aColor', this.bubbleColorAttr);
    this.bubbleGeo.setAttribute('aOpacity', this.bubbleOpacityAttr);

    this.bubbleMesh = new THREE.InstancedMesh(this.bubbleGeo, this.bubbleMat, MAX_BUBBLES);
    this.bubbleMesh.frustumCulled = false;
    this.bubbleMesh.renderOrder = 5;
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    for (let i = 0; i < MAX_BUBBLES; i++) {
      this.bubbleMesh.setMatrixAt(i, this.dummy.matrix);
      this.bubbles.push({
        active: false,
        px: 0, py: 0, pz: 0,
        vx: 0, vy: 0, vz: 0,
        age: 0, lifetime: 1,
        baseScale: 0.1,
        buoyancy: 0,
        wobblePhase: 0,
        r: 1, g: 1, b: 1,
      });
    }
    this.bubbleMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.bubbleMesh);

    // 初始化几何碎块 InstancedMesh 对象池
    this.shardMesh = new THREE.InstancedMesh(this.shardGeo, this.shardMat, MAX_SHARDS);
    this.shardMesh.frustumCulled = false;
    this.shardMesh.renderOrder = 4;
    for (let i = 0; i < MAX_SHARDS; i++) {
      this.shardMesh.setMatrixAt(i, this.dummy.matrix);
      this.shardMesh.setColorAt(i, this.tempColor.setHex(0x67e8f9));
      this.shards.push({
        active: false,
        px: 0, py: 0, pz: 0,
        vx: 0, vy: 0, vz: 0,
        rx: 0, ry: 0, rz: 0,
        rvx: 0, rvy: 0, rvz: 0,
        age: 0, lifetime: 1,
        baseScale: 0.1,
      });
    }
    this.shardMesh.instanceMatrix.needsUpdate = true;
    if (this.shardMesh.instanceColor) this.shardMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.shardMesh);
  }

  public setQuality(quality: QualityLevel): void {
    this.quality = quality;
  }

  /** 生成异界漩涡裂缝，关闭时炸出轻柔紫青泡泡。 */
  public spawnRift(position: THREE.Vector3, giant = false): void {
    const rift = new Rift(position, giant);
    this.scene.add(rift.mesh);
    this.rifts.push(rift);
  }

  /** 清场后旧裂隙不能继续出现在补给与预警阶段。 */
  public clearRifts(): void {
    for (const rift of this.rifts) rift.dispose();
    this.rifts.length = 0;
  }

  /** 更新异界漩涡裂缝生命周期，消散时炸出轻柔紫青泡泡。 */
  public updateRifts(dt: number): void {
    for (let i = this.rifts.length - 1; i >= 0; i--) {
      const rift = this.rifts[i];
      if (rift.update(dt, this.quality === 'low')) {
        this.spawnBubbleBurst(rift.mesh.position, 0xc084fc, 0x67e8f9, 8, 2.8, 0.18, 0.55);
        rift.dispose();
        this.rifts.splice(i, 1);
      }
    }
  }

  /** 高饱和双层霓虹脉冲光束 + 高速飞行能量弹头。 */
  public spawnBeam(start: THREE.Vector3, end: THREE.Vector3, isHit: boolean, widthScale: number, colorHex?: number): void {
    this.dirVec.subVectors(end, start);
    const length = Math.max(0.2, this.dirVec.length());
    this.midVec.addVectors(start, end).multiplyScalar(0.5);
    this.dirVec.normalize();

    const outerColor = colorHex ?? (isHit ? 0x22d3ee : 0x67e8f9);
    const outerMat = new THREE.MeshBasicMaterial({
      color: outerColor,
      transparent: true,
      opacity: 0.68,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const orbMat = new THREE.MeshBasicMaterial({
      color: isHit ? 0xfef08a : 0xecfeff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const outerMesh = new THREE.Mesh(this.beamOuterGeo, outerMat);
    outerMesh.position.copy(this.midVec);
    outerMesh.scale.set(widthScale, length, widthScale);
    outerMesh.quaternion.setFromUnitVectors(this.upVec, this.dirVec);

    const innerMesh = new THREE.Mesh(this.beamInnerGeo, innerMat);
    innerMesh.position.copy(this.midVec);
    innerMesh.scale.set(widthScale, length, widthScale);
    innerMesh.quaternion.copy(outerMesh.quaternion);

    const orbMesh = new THREE.Mesh(this.boltOrbGeo, orbMat);
    orbMesh.position.copy(start);

    this.scene.add(outerMesh, innerMesh, orbMesh);
    this.beams.push({
      widthScale,
      outerMesh,
      innerMesh,
      orbMesh,
      startX: start.x,
      startY: start.y,
      startZ: start.z,
      endX: end.x,
      endY: end.y,
      endZ: end.z,
      age: 0,
      lifetime: 0.13,
    });
  }

  /** 受击喷溅小型荧光泡泡与少量脆亮棱镜碎块。 */
  public spawnHitSparks(position: THREE.Vector3, colorHex = 0x67e8f9): void {
    const bubbleCount = this.quality === 'high' ? 10 : this.quality === 'medium' ? 7 : 4;
    const shardCount = this.quality === 'high' ? 4 : 2;
    this.spawnBubbleBurst(position, colorHex, 0xffffff, bubbleCount, 3.8, 0.15, 0.48);
    this.spawnShardBurst(position, colorHex, shardCount, 4.6, 0.09, 0.36);
  }

  /** 击破爆发：彩色半透明荧光泡泡（上浮）+ 几何碎块（重力抛落）+ 霓虹扩散光环。 */
  public spawnDeathExplosion(position: THREE.Vector3, colorHex = 0xa855f7): void {
    const bubbleCount = this.quality === 'high' ? 28 : this.quality === 'medium' ? 18 : 10;
    const shardCount = this.quality === 'high' ? 12 : this.quality === 'medium' ? 7 : 4;

    this.spawnBubbleBurst(position, colorHex, 0x67e8f9, bubbleCount, 5.2, 0.27, 0.92);
    this.spawnShardBurst(position, colorHex, shardCount, 6.2, 0.14, 0.65);

    const swMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sw = new THREE.Mesh(this.shockwaveGeo, swMat);
    sw.position.copy(position);
    sw.lookAt(0, 0, 0);
    sw.scale.setScalar(0.24);
    this.scene.add(sw);

    this.shockwaves.push({
      mesh: sw,
      age: 0,
      lifetime: 0.44,
      maxScale: 3.3,
    });
  }

  public update(dt: number): void {
    // 1. 更新泡泡对象池（轻微上浮 + 果冻呼吸晃动 + 柔和重力消散）
    let bubblesDirty = false;
    const drag = Math.exp(-3.1 * dt);
    for (let i = 0; i < MAX_BUBBLES; i++) {
      const b = this.bubbles[i];
      if (!b.active) continue;
      bubblesDirty = true;
      b.age += dt;
      if (b.age >= b.lifetime) {
        b.active = false;
        this.bubbleOpacities[i] = 0;
        this.dummy.position.set(0, -999, 0);
        this.dummy.scale.setScalar(0);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.bubbleMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      const t = b.age / b.lifetime;
      b.vx *= drag;
      b.vy = b.vy * drag + b.buoyancy * dt;
      b.vz *= drag;
      b.px += (b.vx + Math.sin(b.age * 7.5 + b.wobblePhase) * 0.35) * dt;
      b.py += b.vy * dt;
      b.pz += (b.vz + Math.cos(b.age * 6.5 + b.wobblePhase) * 0.35) * dt;

      // 泡泡出生迅速膨胀，末段轻盈微胀并透明消散
      const popIn = Math.min(1, t / 0.14);
      const s = b.baseScale * (0.4 + popIn * 0.6) * (1 + t * 0.35);
      const squash = 1 + Math.sin(b.age * 14 + b.wobblePhase) * 0.09;
      this.dummy.position.set(b.px, b.py, b.pz);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(s * squash, s / squash, s * squash);
      this.dummy.updateMatrix();
      this.bubbleMesh.setMatrixAt(i, this.dummy.matrix);
      this.bubbleOpacities[i] = (1 - t * t) * 0.92;
    }
    if (bubblesDirty) {
      this.bubbleMesh.instanceMatrix.needsUpdate = true;
      this.bubbleOpacityAttr.needsUpdate = true;
    }

    // 2. 更新几何碎块对象池（受重力下坠 + 翻滚缩小）
    let shardsDirty = false;
    for (let i = 0; i < MAX_SHARDS; i++) {
      const s = this.shards[i];
      if (!s.active) continue;
      shardsDirty = true;
      s.age += dt;
      if (s.age >= s.lifetime) {
        s.active = false;
        this.dummy.position.set(0, -999, 0);
        this.dummy.scale.setScalar(0);
        this.dummy.updateMatrix();
        this.shardMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      const t = s.age / s.lifetime;
      s.vy -= 8.8 * dt;
      s.px += s.vx * dt;
      s.py += s.vy * dt;
      s.pz += s.vz * dt;
      s.rx += s.rvx * dt;
      s.ry += s.rvy * dt;
      s.rz += s.rvz * dt;

      const scale = s.baseScale * (1 - t);
      this.dummy.position.set(s.px, s.py, s.pz);
      this.dummy.rotation.set(s.rx, s.ry, s.rz);
      this.dummy.scale.set(scale * 0.72, scale * 1.45, scale * 0.72);
      this.dummy.updateMatrix();
      this.shardMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (shardsDirty) {
      this.shardMesh.instanceMatrix.needsUpdate = true;
    }

    // 3. 更新双层霓虹光束与飞驰能量弹头
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const beam = this.beams[i];
      beam.age += dt;
      if (beam.age >= beam.lifetime) {
        this.scene.remove(beam.outerMesh, beam.innerMesh, beam.orbMesh);
        beam.outerMesh.material.dispose();
        beam.innerMesh.material.dispose();
        beam.orbMesh.material.dispose();
        this.beams.splice(i, 1);
        continue;
      }
      const p = beam.age / beam.lifetime;
      const remain = 1 - p;
      // 亮芯和外晕按相同比例缩窄，保持原有淡出节奏。
      const width = remain * beam.widthScale;
      beam.outerMesh.material.opacity = remain * 0.68;
      beam.outerMesh.scale.x = width * 1.15;
      beam.outerMesh.scale.z = width * 1.15;

      beam.innerMesh.material.opacity = remain * 0.94;
      beam.innerMesh.scale.x = width;
      beam.innerMesh.scale.z = width;

      // 能量弹头前 70% 时间飞向目标，末段膨胀消散
      const travel = Math.min(1, p / 0.68);
      beam.orbMesh.position.set(
        beam.startX + (beam.endX - beam.startX) * travel,
        beam.startY + (beam.endY - beam.startY) * travel,
        beam.startZ + (beam.endZ - beam.startZ) * travel
      );
      beam.orbMesh.scale.setScalar(0.85 + travel * 0.95);
      beam.orbMesh.material.opacity = remain * 0.95;
    }

    // 4. 更新霓虹扩散冲击环
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += dt;
      if (sw.age >= sw.lifetime) {
        this.scene.remove(sw.mesh);
        sw.mesh.material.dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const p = sw.age / sw.lifetime;
      const eased = 1 - Math.pow(1 - p, 2);
      sw.mesh.scale.setScalar(0.24 + eased * sw.maxScale);
      sw.mesh.material.opacity = (1 - p) * 0.88;
    }
  }

  public clear(): void {
    this.dummy.scale.setScalar(0);
    this.dummy.position.set(0, -999, 0);
    this.dummy.updateMatrix();
    for (let i = 0; i < MAX_BUBBLES; i++) {
      this.bubbles[i].active = false;
      this.bubbleOpacities[i] = 0;
      this.bubbleMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.bubbleMesh.instanceMatrix.needsUpdate = true;
    this.bubbleOpacityAttr.needsUpdate = true;

    for (let i = 0; i < MAX_SHARDS; i++) {
      this.shards[i].active = false;
      this.shardMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.shardMesh.instanceMatrix.needsUpdate = true;

    for (const beam of this.beams) {
      this.scene.remove(beam.outerMesh, beam.innerMesh, beam.orbMesh);
      beam.outerMesh.material.dispose();
      beam.innerMesh.material.dispose();
      beam.orbMesh.material.dispose();
    }
    this.beams.length = 0;

    this.clearRifts();

    for (const sw of this.shockwaves) {
      this.scene.remove(sw.mesh);
      sw.mesh.material.dispose();
    }
    this.shockwaves.length = 0;
  }

  public dispose(): void {
    this.clear();
    this.scene.remove(this.bubbleMesh, this.shardMesh);
    this.bubbleGeo.dispose();
    this.bubbleMat.dispose();
    this.shardGeo.dispose();
    this.shardMat.dispose();
    this.beamOuterGeo.dispose();
    this.beamInnerGeo.dispose();
    this.boltOrbGeo.dispose();
    this.shockwaveGeo.dispose();
  }

  private spawnBubbleBurst(
    origin: THREE.Vector3,
    primaryHex: number,
    accentHex: number,
    count: number,
    speed: number,
    maxScale: number,
    lifetime: number
  ): void {
    let colorDirty = false;
    for (let i = 0; i < count; i++) {
      const idx = this.bubbleCursor;
      this.bubbleCursor = (this.bubbleCursor + 1) % MAX_BUBBLES;
      const b = this.bubbles[idx];

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const spd = speed * (0.35 + Math.random() * 0.85);

      b.active = true;
      b.px = origin.x + (Math.random() - 0.5) * 0.25;
      b.py = origin.y + (Math.random() - 0.5) * 0.25;
      b.pz = origin.z + (Math.random() - 0.5) * 0.25;
      b.vx = Math.sin(phi) * Math.cos(theta) * spd;
      b.vy = Math.cos(phi) * spd + 0.6;
      b.vz = Math.sin(phi) * Math.sin(theta) * spd;
      b.age = 0;
      b.lifetime = lifetime * (0.72 + Math.random() * 0.48);
      b.baseScale = maxScale * (0.45 + Math.random() * 0.72);
      // 大多数泡泡轻盈上浮，少数受轻微重力飘落，层次自然
      b.buoyancy = Math.random() > 0.25 ? 1.4 + Math.random() * 1.4 : -1.8;
      b.wobblePhase = Math.random() * Math.PI * 2;

      this.tempColor.setHex(i % 3 === 0 ? accentHex : primaryHex);
      b.r = this.tempColor.r;
      b.g = this.tempColor.g;
      b.b = this.tempColor.b;
      this.bubbleColors[idx * 3] = b.r;
      this.bubbleColors[idx * 3 + 1] = b.g;
      this.bubbleColors[idx * 3 + 2] = b.b;
      this.bubbleOpacities[idx] = 0.9;
      colorDirty = true;
    }
    if (colorDirty) {
      this.bubbleColorAttr.needsUpdate = true;
      this.bubbleOpacityAttr.needsUpdate = true;
    }
  }

  private spawnShardBurst(
    origin: THREE.Vector3,
    colorHex: number,
    count: number,
    speed: number,
    maxScale: number,
    lifetime: number
  ): void {
    let colorDirty = false;
    for (let i = 0; i < count; i++) {
      const idx = this.shardCursor;
      this.shardCursor = (this.shardCursor + 1) % MAX_SHARDS;
      const s = this.shards[idx];

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const spd = speed * (0.5 + Math.random() * 0.8);

      s.active = true;
      s.px = origin.x;
      s.py = origin.y;
      s.pz = origin.z;
      s.vx = Math.sin(phi) * Math.cos(theta) * spd;
      s.vy = Math.abs(Math.cos(phi)) * spd + 1.8;
      s.vz = Math.sin(phi) * Math.sin(theta) * spd;
      s.rx = Math.random() * 6;
      s.ry = Math.random() * 6;
      s.rz = Math.random() * 6;
      s.rvx = (Math.random() - 0.5) * 16;
      s.rvy = (Math.random() - 0.5) * 16;
      s.rvz = (Math.random() - 0.5) * 16;
      s.age = 0;
      s.lifetime = lifetime * (0.7 + Math.random() * 0.5);
      s.baseScale = maxScale * (0.55 + Math.random() * 0.75);

      this.tempColor.setHex(i % 3 === 0 ? 0xffffff : colorHex);
      this.shardMesh.setColorAt(idx, this.tempColor);
      colorDirty = true;
    }
    if (colorDirty && this.shardMesh.instanceColor) {
      this.shardMesh.instanceColor.needsUpdate = true;
    }
  }
}
