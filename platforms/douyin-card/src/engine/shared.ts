// 由 scripts/sync-card-engine.mjs 从 H5 源码同步，修改原模块后重新同步。
import { cardAzimuth, cardElevation, cardSpawnStage } from './CardSpawn'
import type { ScopedThreejs } from '@open-dy/threejs'
declare namespace CardTypes {
  type BufferGeometry = InstanceType<ScopedThreejs['BufferGeometry']>
  type Color = InstanceType<ScopedThreejs['Color']>
  type CylinderGeometry = InstanceType<ScopedThreejs['CylinderGeometry']>
  type Group = InstanceType<ScopedThreejs['Group']>
  type InstancedBufferAttribute = InstanceType<ScopedThreejs['InstancedBufferAttribute']>
  type InstancedMesh = InstanceType<ScopedThreejs['InstancedMesh']>
  type Intersection = ReturnType<InstanceType<ScopedThreejs['Raycaster']>['intersectObjects']>[number]
  type Material = InstanceType<ScopedThreejs['Material']>
  type Mesh<G = InstanceType<ScopedThreejs['BufferGeometry']>, M = Material | Material[]> = InstanceType<ScopedThreejs['Mesh']> & { geometry: G; material: M }
  type MeshBasicMaterial = InstanceType<ScopedThreejs['MeshBasicMaterial']>
  type MeshStandardMaterial = InstanceType<ScopedThreejs['MeshStandardMaterial']>
  type Object3D = InstanceType<ScopedThreejs['Object3D']>
  type OctahedronGeometry = InstanceType<ScopedThreejs['OctahedronGeometry']>
  type PerspectiveCamera = InstanceType<ScopedThreejs['PerspectiveCamera']>
  type RingGeometry = InstanceType<ScopedThreejs['RingGeometry']>
  type Scene = InstanceType<ScopedThreejs['Scene']>
  type ShaderMaterial = InstanceType<ScopedThreejs['ShaderMaterial']>
  type SphereGeometry = InstanceType<ScopedThreejs['SphereGeometry']>
  type TorusGeometry = InstanceType<ScopedThreejs['TorusGeometry']>
  type Vector2 = InstanceType<ScopedThreejs['Vector2']>
  type Vector3 = InstanceType<ScopedThreejs['Vector3']>
}
export type GamePhase = 'home' | 'playing' | 'dying' | 'paused' | 'upgrading' | 'victory' | 'defeat';

export type ControlMode = 'ar' | 'desktop';

export type PermissionStatus =
  | 'unknown'
  | 'prompt'
  | 'granted'
  | 'denied'
  | 'unsupported'
  | 'error';

export type EnemyType = 'eye' | 'bug' | 'crystal';

export type EnemyBehaviorState = 'spawning' | 'approaching' | 'attacking' | 'dying' | 'dead';

export type QualityLevel = 'high' | 'medium' | 'low';

export interface RadarBlip {
  id: string;
  /** 普通怪按外观配色，精英、核心和领主优先显示身份标记。 */
  type: 'sky' | 'flame' | 'sprout' | 'spark' | 'prism' | 'elite' | 'core' | 'lord';
  /** Normalized X on radar (-1 left .. +1 right) */
  x: number;
  /** Normalized Y on radar (-1 front/top .. +1 back/bottom) */
  y: number;
  /** Distance in world units */
  distance: number;
  urgent: boolean;
}

export interface EdgeIndicator {
  urgent: boolean;
  id: string;
  /** 预计距离下次攻击的秒数，用于同方向威胁排序。 */
  secondsToAttack: number;
  /** Angle in radians around screen center (0 = top, PI/2 = right) */
  angle: number;
  /** 0..1，越接近攻击时刻越亮 */
  intensity: number;
  /** Distance in meters */
  distance: number;
}

export interface DamageNumberItem {
  id: number;
  value: number;
  /** Screen percentage 0..100 */
  x: number;
  y: number;
  isCrit: boolean;
  shieldHit?: 'absorb' | 'break';
  createdAt: number;
}

export interface GameStats {
  survivalTime: number;
  kills: number;
  shotsFired: number;
  shotsHit: number;
  crits: number;
  bestCombo: number;
  score: number;
}

export interface OrientationRawData {
  alpha: number | null;
  beta: number | null;
  gamma: number | null;
  absolute: boolean;
  screenAngle: number;
  hasSignal: boolean;
}

export interface DebugTelemetry {
  fps: number;
  enemyCount: number;
  yawDeg: number;
  pitchDeg: number;
  rollDeg: number;
  quality: QualityLevel;
  orientation: OrientationRawData;
}

// 局内强化、连杀及评级与 H5 共用同一份纯规则。
/** 局内强化的说明与上限共用一份配置，数值型强化按层数相加。 */
export const upgrades = {
  haste: { name: '射速提升', detail: '每层射速提高 25%，换弹时间不变', max: 2 },
  power: { name: '伤害提升', detail: '每层提高 30% 枪械基础伤害', max: 2 },
  shield: { name: '一次护盾', detail: '完全抵挡下一次攻击，消耗后失效', max: 1 },
  pierce: { name: '穿透', detail: '子弹穿过首个目标，对后方一个目标造成基础伤害', max: 1 },
  split: { name: '多重射击', detail: '命中后对准星 25° 内最多两个其他目标造成一半基础伤害', max: 1 },
  chain: { name: '闪电链', detail: '从命中点连续跳跃两次，每跳对 10 米内最近的敌人造成 18 点伤害', max: 1 },
  frost: { name: '冰冻', detail: '子弹命中冻结目标 0.6 秒，重复命中刷新时长', max: 1 },
  drain: { name: '击杀回血', detail: '每层每次击杀回复 5 点生命，最多回满', max: 2 },
};

export type Upgrade = keyof typeof upgrades;
export type Levels = Record<Upgrade, number>;
export const emptyLevels: Levels = {
  haste: 0, power: 0, shield: 0, pierce: 0, split: 0, chain: 0, frost: 0, drain: 0,
};

/** 经典首轮固定供给。之后只在未满级的选项中无放回抽取。 */
export function offerUpgrades(levels: Levels, fixed: boolean): Upgrade[] {
  if (fixed) return ['haste', 'power', 'shield'];
  const pool = (Object.keys(upgrades) as Upgrade[]).filter(key => levels[key] < upgrades[key].max);
  const choices: Upgrade[] = [];
  while (choices.length < 3 && pool.length > 0) {
    const index = Math.floor(Math.random() * pool.length);
    choices.push(pool.splice(index, 1)[0]);
  }
  return choices;
}

/** 每次释放脉冲所需的击杀数，脉冲自身造成的击杀不计入充能。 */
export const PULSE_COST = 10;
export const COMBO_SECONDS = 4;

/** 第一只按原分值计算，从第二只开始每次增加 0.25 倍，五连杀封顶。 */
export function comboMultiplier(combo: number) {
  return 1 + Math.min(4, Math.max(0, combo - 1)) * 0.25;
}

/** 每达成一项目标提升一级，结算页逐项展示本局达成情况。 */
export function rateMatch(victory: boolean, accuracy: number, bestCombo: number) {
  const goals = [
    { label: '取得胜利', met: victory },
    { label: '命中率 ≥ 50%', met: accuracy >= 50 },
    { label: '最高连杀 ≥ 5', met: bestCombo >= 5 },
  ];
  return { grade: 'CBAS'[goals.filter(goal => goal.met).length], goals };
}

export const MAX_HEALTH = 100;
export const MAGAZINE_SIZE = 30;
export const bestiary = {
  eye: '果冻小幽灵 · 瞄准蓄力弱点暴击', bug: '独眼电球 · 优先拦截近身突袭',
  crystal: '棱镜盾灵 · 击碎四块护盾板', elite: '精英灵体 · 留意连续攻击',
  core: '领主核心 · 两侧都要击破', lord: '次元大眼领主 · 双核破坏后攻击主体',
};
export function endlessWave(seconds: number) {
  return 1 + Math.floor(seconds / 20);
}

// 共享几何体、材质、向量只属于当前画布，页面销毁后不跨实例复用。
export function createCombat(THREE: ScopedThreejs) {
// Waves.ts
  const CLASSIC_DURATION = 90;
  const warningStart = 65;
  const battleStart = 70;
  const WARNING_DURATION = battleStart - warningStart;

  /** 以局内已用秒数驱动刷怪和 HUD，interval 为零的阶段暂停常规刷怪。 */
  const waves = [
    { id: 'intro', start: 0, title: '初次入侵 · 瞄准幽灵弱点', interval: 2.6 },
    { id: 'flanks', start: 10, title: '漩涡扩散 · 留意两侧', interval: 2.2 },
    { id: 'invasion', start: 25, title: '全面入侵 · 小心电球与盾灵', interval: 1.8 },
    { id: 'supply', start: 40, title: '战场补给 · 趁机换弹', interval: 0 },
    { id: 'elite', start: 45, title: '精英波次 · 金环灵体会连续攻击', interval: 2.1 },
    { id: 'warning', start: warningStart, title: '次元大眼领主降临 · 寻找漩涡', interval: 0 },
    { id: 'battle', start: battleStart, title: '最终决战', interval: 0 },
  ] as const;

  type Wave = typeof waves[number];

  /** 找到已经开始的最后一波，暂停时主循环不会推进游戏时间。 */
  function waveAt(seconds: number): Wave {
    return waves.reduce((current, wave) => seconds >= wave.start ? wave : current, waves[0]);
  }

  interface BossStatus {
    hp: number;
    max: number;
    left: number;
    right: number;
    hint: string;
  }

// BugArmor.ts
  let sharedShieldPlateGeo: CardTypes.BufferGeometry | null = null;

  /**
   * 构建圆角六边形棱镜护盾板共享几何体，供护甲怪「棱镜盾灵」环绕护盾与碎裂弹飞复用。
   */
  function getShieldPlateGeometry(): CardTypes.BufferGeometry {
    if (sharedShieldPlateGeo) return sharedShieldPlateGeo;

    const shape = new THREE.Shape();
    const radius = 0.34;
    const corner = 0.075;
    const sides = 6;
    const pts: CardTypes.Vector2[] = [];

    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2 + Math.PI / 6;
      pts.push(new THREE.Vector2(Math.cos(a) * radius, Math.sin(a) * radius));
    }

    for (let i = 0; i < sides; i++) {
      const prev = pts[(i + sides - 1) % sides];
      const curr = pts[i];
      const next = pts[(i + 1) % sides];

      const dirToPrev = prev.clone().sub(curr).normalize();
      const dirToNext = next.clone().sub(curr).normalize();
      const p1 = curr.clone().addScaledVector(dirToPrev, corner);
      const p2 = curr.clone().addScaledVector(dirToNext, corner);

      if (i === 0) {
        shape.moveTo(p1.x, p1.y);
      } else {
        shape.lineTo(p1.x, p1.y);
      }
      shape.quadraticCurveTo(curr.x, curr.y, p2.x, p2.y);
    }
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.06,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.02,
      bevelSegments: 2,
      curveSegments: 4,
    });
    geo.center();
    sharedShieldPlateGeo = geo;
    return geo;
  }

  /** 引擎销毁时统一释放共享护盾板几何体，同一局中的敌人死亡不影响其他实例。 */
  function disposeBugArmor(): void {
    sharedShieldPlateGeo?.dispose();
    sharedShieldPlateGeo = null;
  }

// JellyVisuals.ts
  /**
   * 霓虹果冻灵体（Neon Jelly Spirits）配色方案（对应 docs/art-direction-neon-jelly.md）。
   * 所有色彩集中管理，确保普通怪、护甲怪、突袭怪与 Boss 在实景 AR 背景下高辨识度区分。
   */
  const JELLY_PALETTE = {
    // 普通怪 · 果冻小幽灵（青蓝/薄荷）
    wispBody: 0x16e6dd,
    wispRim: 0x67e8f9,
    wispAccent: 0x239dea,

    // 护甲怪 · 棱镜盾灵（粉紫）
    shieldRim: 0xf9a8d4,
    shieldAccent: 0xc084fc,

    // Boss · 次元大眼领主（紫罗兰 + 霓虹青）
    lordBody: 0xa855f7,
    lordRim: 0xe879f9,
    lordAccent: 0x38bdf8,
    lordCore: 0xf5d0fe,

    // 通用反馈色
    hitFlash: 0xffffff,
    frozenRim: 0xbae6fd,
    weakGold: 0xfacc15,
    pupilDark: 0x0f172a,
  } as const;

  const JELLY_VERTEX_SHADER = /* glsl */ `
    uniform float uTime;
    uniform float uPhase;
    uniform float uSkirtWave;
    uniform float uWobbleAmp;
    uniform float uWobbleFreq;

    varying vec3 vViewNormal;
    varying vec3 vViewPos;
    varying float vLocalY;
    #ifdef WISP_FACE
      varying vec3 vRest;
    #endif

    void main() {
      vec3 p = position;
      #ifdef WISP_FACE
        // 五官随果冻表面一起变形，裙摆只在下缘轻摆。
        vRest = position;
        p.y += 0.045 * (1.0 - smoothstep(-0.72, -0.32, p.y))
          * sin(uTime * 4.0 + uPhase + p.x * 4.0 + p.z * 3.0);
      #endif

      // 轻柔的果冻呼吸弹性缩放（基于单位球体坐标，兼容所有体型复用）
      float breath = sin(uTime * 2.8 + uPhase) * 0.032 * uWobbleAmp;
      p.xz *= 1.0 + breath;
      p.y *= 1.0 - breath * 0.7;

      // 底部正弦波裙摆起伏（主要用于果冻小幽灵，Boss 亦带轻微披风摆动）
      if (uSkirtWave > 0.001) {
        float skirtMask = smoothstep(0.18, -0.82, position.y);
        float angle = atan(position.z, position.x);
        float waveA = sin(angle * 6.0 + uTime * 3.1 + uPhase) * 0.14;
        float waveB = sin(angle * 3.0 - uTime * 2.3 + uPhase * 0.7) * 0.07;
        float flutter = sin(uTime * 5.4 + uPhase + position.x * 2.6 + position.z * 2.6) * 0.05;

        float spread = 1.0 + skirtMask * uSkirtWave * (0.30 + waveA * 0.9);
        p.xz *= spread;
        p.y += skirtMask * uSkirtWave * (waveA * 0.55 + waveB + flutter + 0.16);
      }

      // 整体果冻抖动（受击时外部会临时提高 uWobbleAmp 与 uWobbleFreq）
      float jiggle = sin(position.y * 3.8 + uTime * uWobbleFreq + uPhase) * 0.028 * uWobbleAmp;
      p.xz += normal.xz * jiggle;

      vLocalY = position.y;
      vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
      vViewPos = -mvPosition.xyz;
      vViewNormal = normalize(normalMatrix * normal);

      gl_Position = projectionMatrix * mvPosition;
    }
  `;

  const JELLY_FRAGMENT_SHADER = /* glsl */ `
    uniform vec3 uColor;
    uniform vec3 uRimColor;
    uniform vec3 uAccentColor;
    uniform float uOpacity;
    uniform float uFlash;
    uniform float uFrozen;
    uniform float uWeak;
    uniform float uTime;

    varying vec3 vViewNormal;
    varying vec3 vViewPos;
    varying float vLocalY;
    #ifdef WISP_FACE
      varying vec3 vRest;
    #endif

    void main() {
      vec3 N = normalize(vViewNormal);
      vec3 V = normalize(vViewPos);

      // 菲涅尔边缘发光：保证在杂乱实景摄像头画面中仍拥有极高轮廓辨识度
      float ndotv = abs(dot(N, V));
      float fresnelBase = max(0.0001, 1.0 - clamp(ndotv, 0.0, 1.0));
      float fresnel = pow(fresnelBase, 2.15);
      float tightRim = pow(fresnelBase, 4.0);

      // 上下双色果冻渐变
      float gradT = smoothstep(-0.75, 0.72, vLocalY);
      vec3 bodyCol = mix(uAccentColor, uColor, gradT);

      // 轻柔的顶部糖果高光，模拟 Q 弹半透明果冻表面质感
      vec3 keyDir = normalize(vec3(0.45, 0.76, 0.56));
      vec3 H = normalize(keyDir + V);
      float spec = pow(max(dot(N, H), 0.0001), 26.0);
      float softLight = 0.72 + 0.28 * max(dot(N, keyDir), 0.0);

      vec3 rimTint = uRimColor;
      // 蓄力弱点时边缘泛起柔和电金呼吸提示
      if (uWeak > 0.01) {
        float pulse = 0.65 + 0.35 * sin(uTime * 14.0);
        rimTint = mix(rimTint, vec3(0.98, 0.80, 0.08), uWeak * pulse);
      }
      // 冰冻状态边缘切换为清透冰蓝
      if (uFrozen > 0.01) {
        rimTint = mix(rimTint, vec3(0.73, 0.90, 0.99), uFrozen);
        bodyCol = mix(bodyCol, vec3(0.38, 0.78, 0.98), uFrozen * 0.55);
      }

      vec3 col = bodyCol * softLight;
      col += rimTint * (fresnel * 1.15 + tightRim * 0.58);
      col += vec3(1.0) * spec * 0.52;

      // 中心适度透出内部发光核心，边缘高饱和更不透明
      float alpha = mix(uOpacity * 0.66, min(1.0, uOpacity + 0.28), fresnel);
      alpha = clamp(alpha + spec * 0.22, 0.0, 1.0);

      #ifdef WISP_FACE
        // 额头和侧面的柔光倒影，保持中心清透，避免额外的环境贴图。
        float glaze = max(dot(N, normalize(vec3(-0.45, 0.65, 0.63))), 0.0);
        float gleam = smoothstep(0.972, 0.995, glaze);
        col += vec3(0.48, 0.82, 0.96) * (gleam + 0.22 * pow(glaze, 8.0));
        alpha = min(1.0, alpha + 0.28 * gleam + 0.10);
        if (vRest.z > 0.0) {
          // 弧形上唇与圆弧下缘相交形成开口笑，舌尖裁在嘴内。
          vec2 q = (vRest.xy - vec2(0.0, -0.19)) / vec2(0.205, 0.20);
          #ifdef CYCLOPS
            q.y += 0.28;
          #endif
          float mouth = 1.0 - smoothstep(0.92, 1.04, max(length(q), q.y + 0.93 - 0.35*q.x*q.x));
          float tongue = 1.0 - smoothstep(0.91, 1.05, length((q - vec2(0.0, -0.94)) * vec2(1.25, 1.85)));
          col = mix(col, mix(vec3(0.19, 0.035, 0.16), vec3(1.0, 0.36, 0.54), tongue), mouth);
          // 小虎牙裁在嘴内，萌芽果冻的酒窝跟随脸颊形变。
          #ifdef FANGS
            float tooth = abs(abs(q.x) - 0.55) + (0.17 - q.y) * 0.45;
            col = mix(col, vec3(1.0), mouth * (1.0 - smoothstep(0.17, 0.22, tooth)));
          #endif
          #ifdef DIMPLES
            float cheek = length((abs(vRest.xy) - vec2(0.52, 0.18)) * vec2(7.0, 14.0));
            if (vRest.y < 0.0) col = mix(col, vec3(1.0, 0.47, 0.56), 0.7 * (1.0 - smoothstep(0.4, 1.0, cheek)));
          #endif
          alpha = mix(alpha, 1.0, mouth);
          // 左右脸颊各一颗清透的小气泡。
          vec2 bead = (vRest.xy - vec2(sign(vRest.x)*0.75, -0.13 + vRest.x*0.09)) * 17.0;
          float ring = 1.0 - smoothstep(0.06, 0.32, abs(length(bead)-0.8));
          col += vec3(0.42, 0.7, 0.8) * ring * (0.55 - 0.3 * bead.y);
        }
      #endif

      // 受击闪白（~80ms 强白叠加）
      col = mix(col, vec3(1.0, 1.0, 1.0), uFlash);
      alpha = mix(alpha, 1.0, uFlash);

      gl_FragColor = vec4(col, alpha);
    }
  `;

  const BUBBLE_VERTEX_SHADER = /* glsl */ `
    varying vec3 vViewNormal;
    varying vec3 vViewPos;

    void main() {
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      vViewPos = -mvPosition.xyz;
      vViewNormal = normalize(normalMatrix * normal);
      gl_Position = projectionMatrix * mvPosition;
    }
  `;

  const BUBBLE_FRAGMENT_SHADER = /* glsl */ `
    uniform vec3 uColor;
    uniform float uOpacity;

    varying vec3 vViewNormal;
    varying vec3 vViewPos;

    void main() {
      vec3 N = normalize(vViewNormal);
      vec3 V = normalize(vViewPos);
      float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);
      float fresnel = pow(max(0.0001, 1.0 - ndotv), 1.8);
      vec3 H = normalize(normalize(vec3(0.4, 0.8, 0.6)) + V);
      float spec = pow(max(dot(N, H), 0.0001), 20.0);

      vec3 col = mix(uColor * 0.65, mix(uColor, vec3(1.0), 0.55), fresnel);
      col += vec3(1.0) * spec * 0.85;
      float alpha = uOpacity * (0.22 + fresnel * 0.78 + spec * 0.5);
      gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
    }
  `;

  interface JellyMaterialOptions {
    color: number;
    rimColor: number;
    accentColor: number;
    opacity?: number;
    skirtWave?: number;
    wobbleAmp?: number;
    wobbleFreq?: number;
    phase?: number;
    doubleSided?: boolean;
  }

  /** 创建带细长折线路径的闪电几何体，确保在所有手机 GPU 上都比 1px GL_LINES 更饱满。 */
  function createZigzagArcGeometry(): CardTypes.BufferGeometry {
    const curve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(-0.34, -0.06, 0.0),
        new THREE.Vector3(-0.16, 0.14, 0.04),
        new THREE.Vector3(-0.02, -0.09, -0.04),
        new THREE.Vector3(0.15, 0.13, 0.03),
        new THREE.Vector3(0.34, -0.04, 0.0),
      ],
      false,
      'catmullrom',
      0.05
    );
    return new THREE.TubeGeometry(curve, 12, 0.024, 4, false);
  }

  /** 单次塑形的八瓣软裙，收拢底面并重算法线，让高光沿每瓣转折。 */
  function createWispBody(): CardTypes.BufferGeometry {
    const geometry = new THREE.SphereGeometry(1, 48, 24);
    const vertices = geometry.getAttribute('position');
    for (let i = 0; i < vertices.count; i++) {
      const x = vertices.getX(i), y = vertices.getY(i), z = vertices.getZ(i);
      if (y >= 0) continue;
      const lobe = Math.cos(8 * Math.atan2(z, x));
      const skirt = Math.sin(-y * Math.PI) ** 2;
      const radius = 1 + skirt * (0.22 + 0.065 * lobe);
      const toe = Math.sin(Math.PI * y * y) ** 2;
      vertices.setXYZ(i, x * radius, y * 0.72 - toe * (0.20 + 0.12 * lobe), z * radius);
    }
    geometry.computeVertexNormals();
    return geometry;
  }

  /** 根部圆润、顶端收尖的叶片，火苗也复用这一轮廓。 */
  function createPetal(): CardTypes.BufferGeometry {
    const geometry = new THREE.SphereGeometry(1, 10, 8);
    const points = geometry.getAttribute('position');
    for (let i = 0; i < points.count; i++) {
      const y = points.getY(i);
      points.setXYZ(i, points.getX(i) * (1 - 0.72 * y), y, points.getZ(i));
    }
    geometry.computeVertexNormals();
    return geometry;
  }

  /**
   * 跨所有果冻灵体共享的基础几何体与模板 ShaderMaterial，避免反复编译着色器与创建缓冲。
   */
  class SharedJellyAssets {
    public readonly petal = createPetal();
    public readonly gem = new THREE.SphereGeometry(1, 4, 2);
    public readonly wispBody = createWispBody();
    // 蓝色果冻的虹膜在球面上直接绘制渐变和四角星，沿用原有白色反光点。
    public readonly wispIris = new THREE.ShaderMaterial({
      vertexShader: `
        varying vec2 iris;
        void main() {
          iris = normal.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        varying vec2 iris;
        void main() {
          vec3 c = mix(vec3(0.32, 0.25, 0.82), vec3(0.035, 0.025, 0.16), smoothstep(-1.0, 0.32, iris.y));
          vec2 d = sqrt(abs(iris - vec2(-0.31, -0.32)));
          float star = 1.0 - smoothstep(0.46, 0.60, d.x + d.y);
          gl_FragColor = vec4(mix(c, vec3(1.0), star), 1.0);
        }`,
    });
    public readonly unitSphere = new THREE.SphereGeometry(1, 20, 16);
    public readonly coreSphere = new THREE.SphereGeometry(0.28, 12, 10);
    public readonly eyeSclera = new THREE.SphereGeometry(0.16, 12, 10);
    public readonly eyePupil = new THREE.SphereGeometry(0.088, 10, 8);
    public readonly eyeHighlight = new THREE.SphereGeometry(0.036, 8, 6);
    public readonly zigzagArc = createZigzagArcGeometry();
    public readonly haloRing = new THREE.TorusGeometry(0.84, 0.028, 8, 32);
    public readonly eliteRing = new THREE.TorusGeometry(1.12, 0.038, 8, 36);
    public readonly hitSphere = new THREE.SphereGeometry(1, 10, 10);

    // 基础材质模板：实例通过 clone() 复用同一份已编译 WebGLProgram，同时独立控制 uniforms
    public readonly jellyTemplate: CardTypes.ShaderMaterial;
    public readonly bubbleTemplate: CardTypes.ShaderMaterial;

    // 眼睛共用基础材质（眼球、瞳孔、高光无需每只怪单独新建材质）
    public readonly scleraMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    public readonly pupilMat = new THREE.MeshBasicMaterial({ color: JELLY_PALETTE.pupilDark });
    public readonly highlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    constructor() {
      this.jellyTemplate = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uPhase: { value: 0 },
          uSkirtWave: { value: 0 },
          uWobbleAmp: { value: 1 },
          uWobbleFreq: { value: 6.5 },
          uColor: { value: new THREE.Color(JELLY_PALETTE.wispBody) },
          uRimColor: { value: new THREE.Color(JELLY_PALETTE.wispRim) },
          uAccentColor: { value: new THREE.Color(JELLY_PALETTE.wispAccent) },
          uOpacity: { value: 0.76 },
          uFlash: { value: 0 },
          uFrozen: { value: 0 },
          uWeak: { value: 0 },
        },
        vertexShader: JELLY_VERTEX_SHADER,
        fragmentShader: JELLY_FRAGMENT_SHADER,
      });

      this.bubbleTemplate = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          uColor: { value: new THREE.Color(JELLY_PALETTE.wispRim) },
          uOpacity: { value: 0.78 },
        },
        vertexShader: BUBBLE_VERTEX_SHADER,
        fragmentShader: BUBBLE_FRAGMENT_SHADER,
      });
    }

    public createJellyMaterial(opts: JellyMaterialOptions): CardTypes.ShaderMaterial {
      const mat = this.jellyTemplate.clone();
      const u = mat.uniforms;
      u.uColor.value.setHex(opts.color);
      u.uRimColor.value.setHex(opts.rimColor);
      u.uAccentColor.value.setHex(opts.accentColor);
      u.uOpacity.value = opts.opacity ?? 0.76;
      u.uSkirtWave.value = opts.skirtWave ?? 0;
      u.uWobbleAmp.value = opts.wobbleAmp ?? 1;
      u.uWobbleFreq.value = opts.wobbleFreq ?? 6.5;
      u.uPhase.value = opts.phase ?? 0;
      if (opts.doubleSided) {
        mat.side = THREE.DoubleSide;
      }
      return mat;
    }

    public dispose(): void {
      this.petal.dispose();
      this.gem.dispose();
      this.wispBody.dispose();
      this.wispIris.dispose();
      this.unitSphere.dispose();
      this.coreSphere.dispose();
      this.eyeSclera.dispose();
      this.eyePupil.dispose();
      this.eyeHighlight.dispose();
      this.zigzagArc.dispose();
      this.haloRing.dispose();
      this.eliteRing.dispose();
      this.hitSphere.dispose();

      this.jellyTemplate.dispose();
      this.bubbleTemplate.dispose();
      this.scleraMat.dispose();
      this.pupilMat.dispose();
      this.highlightMat.dispose();
    }
  }

  let sharedAssets: SharedJellyAssets | null = null;

  function getSharedJellyAssets(): SharedJellyAssets {
    if (!sharedAssets) {
      sharedAssets = new SharedJellyAssets();
    }
    return sharedAssets;
  }

  function disposeSharedJellyAssets(): void {
    if (sharedAssets) {
      sharedAssets.dispose();
      sharedAssets = null;
    }
  }

  /** 构造一只可爱的发光大眼睛（白色眼白 + 深色瞳孔 + 高光点），用于盯人与眨眼动画。 */
  function buildJellyEye(scale = 1, pupilMatOverride?: CardTypes.Material, wispSide = 0): CardTypes.Group {
    const assets = getSharedJellyAssets();
    const eye = new THREE.Group();

    const sclera = new THREE.Mesh(assets.eyeSclera, assets.scleraMat);
    sclera.scale.set(1, 1.08, 0.56);
    sclera.renderOrder = 2;
    eye.add(sclera);

    const pupil = new THREE.Mesh(assets.eyePupil, pupilMatOverride ?? assets.pupilMat);
    pupil.position.set(0, -0.01, 0.068);
    pupil.scale.set(1, 1.05, 0.62);
    // 蓝色双眼果冻使用更大的椭圆虹膜，瞳孔向鼻侧偏移一点。
    if (wispSide) {
      pupil.scale.set(1.19, 1.31, 0.62);
      pupil.position.x = -wispSide * 0.012;
    }
    pupil.renderOrder = 3;
    eye.add(pupil);

    const highlight = new THREE.Mesh(assets.eyeHighlight, assets.highlightMat);
    highlight.position.set(0.04, 0.048, 0.112);
    highlight.renderOrder = 4;
    eye.add(highlight);

    eye.scale.setScalar(scale);
    return eye;
  }

  /**
   * 刷怪果冻弹出缓动曲线：从裂缝中心做 scale: 0 → ~1.15 → 1.0 的 Q 弹动画。
   */
  function jellyPopScale(t: number): number {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    const eased = 1 - Math.pow(1 - t, 3);
    return eased + Math.sin(t * Math.PI) * Math.pow(t, 0.62) * 0.24;
  }

  // 配色只负责视觉表现，红绿变体沿用普通果冻的战斗类型。
  const jellySkins = {
    sky: { color: JELLY_PALETTE.wispBody, rimColor: JELLY_PALETTE.wispRim, accentColor: JELLY_PALETTE.wispAccent },
    spark: { color: 0xffdf45, rimColor: 0xfff077, accentColor: 0xff8519 },
    flame: { color: 0xff5955, rimColor: 0xffab75, accentColor: 0xd81846 },
    sprout: { color: 0x9eef54, rimColor: 0xc4ff82, accentColor: 0x00b581 },
    prism: { color: 0xc18aff, rimColor: 0xffbeff, accentColor: 0x7845ed },
  } as const;
  type JellySkin = keyof typeof jellySkins;

  /** 推广卡和战斗共用同一套造型。每只仅持有自己的动效材质，几何体归画布所有。 */
  function buildJellyFamily(skin: JellySkin, phase: number, eyeRig = new THREE.Group()) {
    const assets = getSharedJellyAssets();
    const root = new THREE.Group();
    const crest = new THREE.Group();
    root.add(eyeRig, crest);
    const tint = { ...jellySkins[skin], opacity: 0.94, phase };
    const bodyMat = assets.createJellyMaterial(tint);
    bodyMat.defines = { WISP_FACE: 1, ...(skin === 'flame' ? { FANGS: 1 } : {}),
      ...(skin === 'sprout' ? { DIMPLES: 1 } : {}), ...(skin === 'spark' ? { CYCLOPS: 1 } : {}) };
    const body = new THREE.Mesh(assets.wispBody, bodyMat);
    body.scale.set(0.64, 0.66, 0.60);
    body.renderOrder = 1;
    root.add(body);

    // 独眼上移给笑嘴留出空间，其余成员保持蓝色果冻的眼距。
    const eyeScale = skin === 'spark' ? 1.62 : 1.26;
    const eyes = (skin === 'spark' ? [0] : [-1, 1]).map(side => {
      const eye = buildJellyEye(eyeScale, assets.wispIris, side);
      eye.position.set(side * 0.226, side ? 0.136 : 0.17, side ? 0.55 : 0.58);
      eye.rotation.y = side * 0.20;
      eyeRig.add(eye);
      return eye;
    });
    const handMat = assets.createJellyMaterial(tint);
    const hands = [-1, 1].map(side => {
      const hand = new THREE.Mesh(assets.coreSphere, handMat);
      hand.scale.set(0.94, 0.49, 0.52);
      hand.position.set(side * 0.61, -0.10, 0.22);
      hand.renderOrder = 2;
      root.add(hand);
      return hand;
    });

    // 头饰以轮廓区分家族成员，低面数配件复用同一份材质。
    const trim = new THREE.MeshBasicMaterial({
      color: skin === 'sprout' ? 0x80e83a : skin === 'flame' ? 0xff922d : tint.rimColor,
      transparent: true, opacity: 0.94,
    });
    crest.position.y = 0.65;
    if (skin === 'sky') {
      const halo = new THREE.Mesh(assets.haloRing, trim);
      halo.scale.set(0.46, 0.46, 0.80);
      halo.rotation.x = Math.PI * 0.42;
      crest.add(halo);
    } else if (skin === 'spark' || skin === 'sprout') {
      for (const side of [-1, 1]) {
        if (skin === 'spark') {
          const bolt = new THREE.Mesh(assets.zigzagArc, trim);
          bolt.position.set(side * 0.32, 0.09, 0);
          bolt.rotation.z = Math.PI / 2 - side * 0.48;
          bolt.scale.set(0.85, 0.72, 1);
          crest.add(bolt);
        } else {
          const leaf = new THREE.Mesh(assets.petal, trim);
          leaf.scale.set(0.112, 0.245, 0.064);
          leaf.position.set(side * 0.145, 0.125, 0);
          leaf.rotation.z = -side * 0.92;
          crest.add(leaf);
        }
      }
    } else {
      // 橙红火苗向一侧弯曲，紫色三棱冠则保持对称。
      const fire = skin === 'flame';
      for (const side of [-1, 0, 1]) {
        const tip = new THREE.Mesh(fire ? assets.petal : assets.gem, trim);
        tip.position.set(side * 0.172, side ? 0.014 : 0.102, 0);
        tip.scale.set(fire ? 0.147 : 0.132, side ? 0.19 : 0.27, 0.12);
        tip.rotation.z = -side * 0.38 - (fire ? 0.32 : 0);
        crest.add(tip);
      }
    }

    /** 只修改局部姿态，角色移动、碰撞和攻击时序由战斗引擎管理。 */
    function pose(age: number, attacking: boolean) {
      const beat = age * (skin === 'flame' ? 5.6 : 3.2) + phase;
      if (skin === 'sky') {
        crest.position.y = 0.80 + Math.sin(beat) * 0.045;
        crest.rotation.y = Math.sin(beat * 0.65) * 0.14;
      } else if (skin === 'sprout') {
        root.position.y = Math.abs(Math.sin(beat)) * 0.085;
        crest.rotation.z = Math.sin(beat) * 0.22;
      } else if (skin === 'flame') {
        crest.scale.y = 1 + Math.sin(beat * 2) * 0.18;
        root.rotation.z = Math.sin(beat) * 0.085;
      } else if (skin === 'spark') {
        crest.rotation.z = Math.sin(age * 15) * (attacking ? 0.19 : 0.08);
      } else {
        crest.rotation.y = Math.sin(beat) * 0.25;
      }
      const lift = attacking ? 0.58 : 0.12;
      for (let i = 0; i < 2; i++) {
        const side = i === 0 ? -1 : 1;
        const swing = Math.sin(beat + side * 1.2);
        hands[i].rotation.z = side * (lift + swing * 0.32);
        hands[i].position.y = -0.13 + lift * 0.18 + swing * 0.065;
      }
    }
    return { root, eyeRig, eyes, eyeScale, bodyMat, handMat, trim, pose };
  }

// Enemy.ts
  interface EnemyConfig {
    type: EnemyType;
    name: string;
    maxHealth: number;
    speed: number;
    attackDamage: number;
    attackRange: number;
    attackCooldown: number;
    scoreValue: number;
    hitRadius: number;
  }

  const ENEMY_CONFIGS: Record<EnemyType, EnemyConfig> = {
    eye: {
      type: 'eye',
      name: '果冻小幽灵',
      maxHealth: 65,
      speed: 1.55,
      attackDamage: 12,
      attackRange: 2.8,
      attackCooldown: 1.9,
      scoreValue: 120,
      hitRadius: 0.95,
    },
    bug: {
      type: 'bug',
      name: '独眼电球',
      maxHealth: 40,
      speed: 2.75,
      attackDamage: 9,
      attackRange: 2.4,
      attackCooldown: 1.35,
      scoreValue: 150,
      hitRadius: 0.9,
    },
    crystal: {
      type: 'crystal',
      name: '棱镜盾灵',
      maxHealth: 135,
      speed: 1.15,
      attackDamage: 18,
      attackRange: 3.3,
      attackCooldown: 2.4,
      scoreValue: 260,
      hitRadius: 1.3,
    },
  };

  function disposeSharedEnemyGeometries(): void {
    disposeSharedJellyAssets();
  }

  let enemySeq = 1;

  interface ShieldPlateState {
    mesh: CardTypes.Mesh<CardTypes.BufferGeometry, CardTypes.ShaderMaterial>;
    angleOffset: number;
    // 0 = 环绕护盾, 1 = 碎裂弹飞中, 2 = 已消失
    phase: 0 | 1 | 2;
    timer: number;
    vx: number;
    vy: number;
    vz: number;
    rx: number;
    ry: number;
    rz: number;
  }

  /**
   * 程序化霓虹果冻灵体（Neon Jelly Spirit）：
   * - 共享基础几何体与 Fresnel 果冻着色器，所有呼吸/裙摆/发光动画均在 GPU 着色器中完成。
   * - 内置盯人眨眼大眼睛、受击 Q 弹弹簧挤压与 ~85ms 瞬时闪白。
   * - 棱镜盾灵支持 4 块圆角六边形护盾板逐块碎裂弹飞。
   */
  class Enemy {
    public readonly id: string;
    public readonly type: EnemyType;
    public readonly config: EnemyConfig;
    public readonly root: CardTypes.Group;
    public readonly hitCollider: CardTypes.Mesh;

    public state: EnemyBehaviorState = 'spawning';
    public health: number;
    public readonly maxHealth: number;
    public readonly speed: number;
    public readonly isStaticTarget: boolean;

    private readonly visualGroup: CardTypes.Group;
    private readonly eyeRig: CardTypes.Group;
    private readonly eyes: CardTypes.Group[] = [];
    private readonly jellyMaterials: CardTypes.ShaderMaterial[] = [];
    private readonly flashBasicMaterials: CardTypes.MeshBasicMaterial[] = [];
    private readonly originalBasicColors: CardTypes.Color[] = [];
    private readonly animatedParts: CardTypes.Object3D[] = [];
    private readonly ownedMaterials: CardTypes.Material[] = [];

    // 棱镜盾灵：4 块环绕公转的半透明六边形护盾板状态（零每帧分配）
    private readonly maxShield: number;
    private readonly shieldOrbitGroup = new THREE.Group();
    private readonly shieldPlates: ShieldPlateState[] = [];
    private shieldOrbitAngle = 0;

    // 普通怪与精英共享表情动画，领主及其核心仍使用独立模型。
    private family: ReturnType<typeof buildJellyFamily> | null = null;
    public readonly skin: JellySkin;
    public readonly burstColor: number;

    // 内部发光核心
    private coreMesh: CardTypes.Mesh | null = null;
    private baseCoreScale = 1;

    private age = 0;
    private spawnDuration = 1.15;
    private attackTimer = 1.2;
    public frozenFor = 0;
    public shield = 0;
    private followUp = false;
    private readonly modelScale: number;
    private readonly signal: CardTypes.Mesh<CardTypes.TorusGeometry, CardTypes.MeshBasicMaterial>;
    public lordAttackIn = Infinity;
    public locked = false;
    public exposed = false;
    private deathTimer = 0;
    private deathDuration = 0.42;
    private hitFlashTimer = 0;

    // 果冻 Q 弹弹簧挤压状态（仅作用于 visualGroup，不改变 hitCollider 判定半径）
    private squashPos = 0;
    private squashVel = 0;
    private wobbleExcite = 0;

    // 眨眼计时
    private blinkWait = 1.8 + Math.random() * 2.6;
    private blinkElapsed = -1;
    private readonly blinkDuration = 0.16;

    private strafePhase: number;
    private bobPhase: number;

    // 复用临时数学向量，杜绝 update 主循环中的对象分配
    private readonly toOrigin = new THREE.Vector3();
    private readonly strafeDir = new THREE.Vector3();
    private readonly upAxis = new THREE.Vector3(0, 1, 0);

    constructor(
      type: EnemyType,
      spawnPosition: CardTypes.Vector3,
      speedMultiplier = 1,
      isStaticTarget = false,
      public readonly role: 'normal' | 'elite' | 'core' | 'lord' = 'normal',
      private readonly openingHold = 0,
      eyeSkin: 'sky' | 'flame' | 'sprout' = 'sky'
    ) {
      this.id = `enemy-${enemySeq++}`;
      this.type = type;
      this.skin = type === 'bug' ? 'spark' : type === 'crystal' ? 'prism' : eyeSkin;
      this.burstColor = role === 'lord' ? 0xe879f9 : role === 'core' ? 0xf472b6 : jellySkins[this.skin].color;
      const base = ENEMY_CONFIGS[type];
      this.config = base;
      this.modelScale = role === 'lord' ? 2.25 : 1;
      // 巨型裂隙与两侧核心共享同一段预警时间。
      if (role === 'lord' || role === 'core') this.spawnDuration = WARNING_DURATION;
      else if (isStaticTarget) this.spawnDuration = 0.55;

      if (role === 'elite') {
        this.config = { ...base, maxHealth: base.maxHealth * 2, scoreValue: base.scoreValue * 2 };
      } else if (role === 'lord') {
        this.config = { ...base, name: '次元大眼领主', maxHealth: 850 };
      } else if (role === 'core') {
        this.config = { ...base, name: '领主核心', maxHealth: 120 };
      }
      this.maxHealth = this.config.maxHealth;
      this.health = this.maxHealth;
      this.speed = this.config.speed * speedMultiplier;
      this.isStaticTarget = isStaticTarget;
      this.strafePhase = Math.random() * Math.PI * 2;
      this.bobPhase = Math.random() * Math.PI * 2;

      this.root = new THREE.Group();
      this.root.position.copy(spawnPosition);
      this.root.userData.enemyId = this.id;

      this.visualGroup = new THREE.Group();
      this.root.add(this.visualGroup);

      this.eyeRig = new THREE.Group();
      this.visualGroup.add(this.eyeRig);

      const assets = getSharedJellyAssets();

      this.buildProceduralModel();

      // 保留宽松且不可见的球形碰撞体，保证手机端射线瞄准手感
      const hitMat = new THREE.MeshBasicMaterial({ visible: false });
      this.ownedMaterials.push(hitMat);
      this.hitCollider = new THREE.Mesh(assets.hitSphere, hitMat);
      this.hitCollider.scale.setScalar(this.config.hitRadius);
      this.hitCollider.userData.enemyId = this.id;
      this.root.add(this.hitCollider);

      // 棱镜盾灵：4 块环绕公转的半透明六边形护盾板（对应 55 护盾值，独立吸收伤害）
      if (type === 'crystal' && !isStaticTarget) {
        this.maxShield = 55;
        this.shield = this.maxShield;
        this.buildShieldPlates();
      } else {
        this.maxShield = 0;
      }

      const marker = new THREE.MeshBasicMaterial({
        color: 0xff5030,
        transparent: true,
        opacity: 0.88,
      });
      this.ownedMaterials.push(marker);
      this.signal = new THREE.Mesh(assets.haloRing, marker);
      this.signal.visible = false;
      this.root.add(this.signal);

      if (role === 'elite') {
        const gold = new THREE.MeshBasicMaterial({
          color: 0xfacc15,
          transparent: true,
          opacity: 0.9,
        });
        this.ownedMaterials.push(gold);
        const badge = new THREE.Mesh(assets.eliteRing, gold);
        badge.scale.setScalar(1.08);
        this.root.add(badge);
      }

      // 子模型沿用同一个怪物编号，射线只检测专用碰撞体。
      this.root.traverse((child) => {
        child.userData.enemyId = this.id;
      });

      this.root.scale.setScalar(0.01);
      // 引导怪直接以可命中的正常尺寸登场，普通怪仍从裂隙弹出。
      if (openingHold > 0) {
        this.state = 'approaching';
        this.root.scale.setScalar(this.modelScale);
        this.root.lookAt(0, 0, 0);
      }
    }

    public isAlive(): boolean {
      return this.state === 'spawning' || this.state === 'approaching' || this.state === 'attacking';
    }

    /** 蓄力果冻小幽灵与末阶段领主中心弱点承受额外伤害。 */
    get weak(): boolean {
      return this.exposed || (this.type === 'eye' && this.state === 'attacking' && this.attackTimer <= 1);
    }

    /** 出场中的目标仅参与雷达提示。 */
    get targetable(): boolean {
      return this.isAlive() && this.state !== 'spawning' && !this.locked;
    }

    /** 估算接近和攻击冷却的剩余时间，供屏外预警排序。固定靶不会攻击。 */
    public secondsToAttack(distance: number): number {
      if (this.role === 'lord') return this.frozenFor + this.lordAttackIn;
      if (this.isStaticTarget) return Infinity;
      const approach = this.state === 'attacking' && this.type === 'bug'
        ? 0 : Math.max(0, distance - this.attackDistance) / this.speed;
      return this.frozenFor + Math.max(0, this.spawnDuration - this.age) + approach + this.attackTimer;
    }

    /** 独眼电球在较远处停顿蓄势，最后四分之一秒突进。 */
    private get attackDistance() {
      return this.type === 'bug' ? 6 : this.config.attackRange;
    }

    /** 脉冲可提前消灭出生中的小怪，领主与核心仍遵守阶段保护。 */
    get pulseTargetable(): boolean {
      return this.targetable || (this.state === 'spawning' && (this.role === 'normal' || this.role === 'elite'));
    }

    /** 分别结算护盾和本体伤害，并触发 Q 弹弹簧挤压与 ~85ms 瞬时闪白。 */
    public takeDamage(amount: number, hitDirection: CardTypes.Vector3, pulse = false): boolean {
      if (!(pulse ? this.pulseTargetable : this.targetable)) return false;
      // 脉冲一次命中同时击碎护盾并伤害本体，普通子弹仍由护盾独立吸收。
      if (pulse && this.shield > 0) {
        this.shield = 0;
        this.syncShieldPlates();
      }
      // 护盾和本体共用短促闪白与 Q 弹反馈，护盾承伤时不击退怪物。
      this.hitFlashTimer = 0.085;
      this.setHitFlash(true);
      this.wobbleExcite = 1.0;

      if (this.shield > 0) {
        this.shield = Math.max(0, this.shield - amount);
        this.squashVel += this.role === 'lord' ? 3.5 : 5.2;
        this.syncShieldPlates();
        return false;
      }

      this.health = Math.max(0, this.health - amount);
      // 额外的后仰只作用在可见模型，不旋转碰撞体或改变原本的击退距离。
      this.visualGroup.rotation.x = -0.22;
      // 触发横向拉宽、纵向压扁的果冻 Q 弹弹簧速度冲量
      this.squashVel += this.role === 'lord' ? 4.2 : 8.4;

      if (!this.isStaticTarget) {
        this.root.position.addScaledVector(hitDirection, 0.25);
      }

      if (this.health <= 0) {
        this.state = 'dying';
        this.deathTimer = 0;
        return true;
      }
      return false;
    }

    /**
     * 更新怪物行为状态机与果冻程序化动画。
     * 返回本帧对玩家造成的伤害（无攻击时为 0）。
     */
    public update(dt: number): number {
      this.age += dt;
      let damageDealt = 0;
      this.visualGroup.rotation.x *= Math.exp(-16 * dt);

      // 弹簧 Q 弹回弹（阻尼谐振子，零分配）
      const stiffness = this.role === 'lord' ? 140 : 195;
      const damping = this.role === 'lord' ? 12 : 13.5;
      this.squashVel += (-stiffness * this.squashPos - damping * this.squashVel) * dt;
      this.squashPos += this.squashVel * dt;
      const squash = THREE.MathUtils.clamp(this.squashPos, -0.26, 0.34);
      const sx = 1 + squash;
      const sy = Math.max(0.66, 1 - squash * 0.85);
      this.visualGroup.scale.set(sx, sy, sx);

      this.wobbleExcite = Math.max(0, this.wobbleExcite - dt * 2.8);

      // 受击闪白恢复
      if (this.hitFlashTimer > 0) {
        this.hitFlashTimer -= dt;
        if (this.hitFlashTimer <= 0) {
          this.setHitFlash(false);
        }
      }

      // 同步着色器时间、果冻抖动与状态 tint
      const frozenAmt = this.frozenFor > 0 ? 1 : 0;
      const weakAmt = this.weak ? 1 : 0;
      for (let i = 0; i < this.jellyMaterials.length; i++) {
        const u = this.jellyMaterials[i].uniforms;
        if (frozenAmt === 0) u.uTime.value = this.age;
        u.uWobbleAmp.value = 1 + this.wobbleExcite * 2.2 + (this.type === 'bug' ? 0.55 : 0);
        u.uWobbleFreq.value = 6.5 + this.wobbleExcite * 14 + (this.type === 'bug' ? 4 : 0);
        u.uFrozen.value = frozenAmt;
        u.uWeak.value = weakAmt;
      }

      // 碎裂弹飞的护盾板在怪物存活期间继续物理飞行消散
      if (this.shieldPlates.length > 0) {
        this.updateShieldPlates(dt);
      }

      if (this.state === 'spawning') {
        const p = Math.min(1, this.age / this.spawnDuration);
        // 巨型裂隙先预警，再用最后一秒显现模型；普通怪等裂纹展开再果冻弹出。
        const emergeAt = this.role === 'lord' || this.role === 'core'
          ? 1 - 1 / WARNING_DURATION : this.isStaticTarget ? 0 : 0.35;
        const localT = THREE.MathUtils.clamp((p - emergeAt) / Math.max(0.001, 1 - emergeAt), 0, 1);
        // scale: 0 → ~1.15 → 1.0 果冻弹出演出
        const pop = jellyPopScale(localT);
        const emergeZ = THREE.MathUtils.smoothstep(p, emergeAt, 1);
        this.visualGroup.position.z = (emergeZ - 1) * 0.85;
        this.root.visible = localT > 0;
        const stretch = 1 + Math.sin(localT * Math.PI) * 0.14;
        this.root.scale.set(
          pop * this.modelScale * (2 - stretch),
          pop * this.modelScale * stretch,
          pop * this.modelScale * (2 - stretch)
        );
        this.root.lookAt(0, 0, 0);
        if (localT > 0.001) {
          this.eyeRig.lookAt(0, 0, 0);
        }
        if (p >= 1) {
          this.root.scale.setScalar(this.modelScale);
          this.state = 'approaching';
        }
        this.animateModel(dt);
        return 0;
      }

      if (this.state === 'dying') {
        this.deathTimer += dt;
        const p = Math.min(1, this.deathTimer / this.deathDuration);
        // 果冻泡泡爆裂前先短促鼓起至 1.28 倍，再迅速收缩消失
        const puff = p < 0.28
          ? THREE.MathUtils.lerp(1, 1.28, p / 0.28)
          : Math.max(0.001, THREE.MathUtils.lerp(1.28, 0.001, (p - 0.28) / 0.72));
        this.root.scale.set(
          puff * this.modelScale * (1 + p * 0.25),
          puff * this.modelScale * (1 - p * 0.12),
          puff * this.modelScale * (1 + p * 0.25)
        );
        this.visualGroup.rotation.y += dt * 10;
        this.visualGroup.rotation.z += dt * 6;
        if (p >= 1) {
          this.state = 'dead';
        }
        return 0;
      }

      if (this.state === 'dead') return 0;

      // 冰冻暂停移动和攻击，仍可受击、破盾和死亡。冰蓝色圆环标记冻结状态。
      if (this.frozenFor > 0) {
        this.frozenFor = Math.max(0, this.frozenFor - dt);
        this.signal.visible = true;
        this.signal.material.color.setHex(JELLY_PALETTE.frozenRim);
        this.signal.position.z = this.config.hitRadius * 0.85;
        this.signal.scale.setScalar(1.08);
        return 0;
      }

      // 面向世界原点处的玩家摄像头
      this.root.lookAt(0, 0, 0);

      // 停留只限制主动移动和攻击，保留眨眼、受击和击杀反馈。
      if (!this.isStaticTarget && this.age >= this.openingHold) {
        const dist = this.root.position.length();

        if (dist > this.attackDistance && !(this.type === 'bug' && this.state === 'attacking')) {
          this.state = 'approaching';
          this.toOrigin.copy(this.root.position).multiplyScalar(-1 / Math.max(dist, 0.001));
          this.root.position.addScaledVector(this.toOrigin, this.speed * dt);

          // 独眼电球高速左右穿插突袭
          if (this.type === 'bug') {
            this.strafeDir.crossVectors(this.toOrigin, this.upAxis).normalize();
            const weave = Math.sin(this.age * 4.6 + this.strafePhase) * 2.1;
            this.root.position.addScaledVector(this.strafeDir, weave * dt);
          }

          // 轻柔悬浮上下起伏
          const bobAmp = this.type === 'crystal' ? 0.26 : 0.46;
          this.root.position.y += Math.sin(this.age * 2.4 + this.bobPhase) * bobAmp * dt;
        } else {
          this.state = 'attacking';
          this.attackTimer -= dt;
          if (this.type === 'bug' && this.attackTimer < 0.25) {
            this.root.position.setLength(Math.max(this.config.attackRange, dist - dt * 16));
          }
          if (this.attackTimer <= 0) {
            // 金环精英分两次攻击，第二次前保留 0.9 秒反击窗口。
            this.followUp = this.role === 'elite' && !this.followUp;
            this.attackTimer = this.followUp ? 0.9 : this.config.attackCooldown;
            damageDealt = this.config.attackDamage;
            // 攻击前扑回弹 + Q 弹挤压
            this.visualGroup.position.z = 0.48;
            this.squashVel -= 4.5;
          }
        }
      }

      // 收紧的珊瑚红环预告攻击，电金色内圈标明可暴击的蓄力弱点。
      this.signal.visible = this.locked || this.weak || (this.state === 'attacking' && this.attackTimer <= 1);
      this.signal.material.color.setHex(
        this.locked ? JELLY_PALETTE.lordAccent : this.weak ? JELLY_PALETTE.weakGold : 0xfb7185
      );
      this.signal.position.z = this.config.hitRadius * 0.85;
      const radius = this.weak ? 0.56 : this.locked ? 1.15 : 0.72 + this.attackTimer;
      this.signal.scale.setScalar(this.followUp ? radius * (1 + 0.12 * Math.sin(this.age * 32)) : radius);

      // 恢复攻击前扑位移
      this.visualGroup.position.z = THREE.MathUtils.lerp(this.visualGroup.position.z, 0, Math.min(1, dt * 8));

      // 大眼睛实时盯住玩家摄像头（抵消受击后仰）
      this.eyeRig.lookAt(0, 0, 0);

      this.animateModel(dt);
      return damageDealt;
    }

    public dispose(): void {
      for (const mat of this.ownedMaterials) {
        mat.dispose();
      }
      this.ownedMaterials.length = 0;
      this.jellyMaterials.length = 0;
      this.flashBasicMaterials.length = 0;
      this.originalBasicColors.length = 0;
      this.shieldPlates.length = 0;
      this.family = null;
      this.eyes.length = 0;
    }

    private setHitFlash(active: boolean): void {
      const flashVal = active ? 1.0 : 0.0;
      for (let i = 0; i < this.jellyMaterials.length; i++) {
        this.jellyMaterials[i].uniforms.uFlash.value = flashVal;
      }
      for (let i = 0; i < this.flashBasicMaterials.length; i++) {
        const mat = this.flashBasicMaterials[i];
        if (active) {
          mat.color.setHex(JELLY_PALETTE.hitFlash);
        } else {
          mat.color.copy(this.originalBasicColors[i]);
        }
      }
    }

    private registerBasicFlashMat(mat: CardTypes.MeshBasicMaterial): CardTypes.MeshBasicMaterial {
      this.ownedMaterials.push(mat);
      this.flashBasicMaterials.push(mat);
      this.originalBasicColors.push(mat.color.clone());
      return mat;
    }

    private registerJellyMat(mat: CardTypes.ShaderMaterial): CardTypes.ShaderMaterial {
      this.ownedMaterials.push(mat);
      this.jellyMaterials.push(mat);
      return mat;
    }

    /** 构建 4 块环绕公转的圆角六边形棱镜护盾板。 */
    private buildShieldPlates(): void {
      const plateGeo = getShieldPlateGeometry();
      const assets = getSharedJellyAssets();
      this.visualGroup.add(this.shieldOrbitGroup);

      for (let i = 0; i < 4; i++) {
        const mat = this.registerJellyMat(
          assets.createJellyMaterial({
            color: JELLY_PALETTE.shieldRim,
            rimColor: 0xffffff,
            accentColor: JELLY_PALETTE.shieldAccent,
            opacity: 0.66,
            skirtWave: 0,
            wobbleAmp: 0.35,
            phase: i * 1.57,
            doubleSided: true,
          })
        );
        const mesh = new THREE.Mesh(plateGeo, mat);
        mesh.scale.setScalar(1.22);
        mesh.renderOrder = 3;
        this.shieldOrbitGroup.add(mesh);

        this.shieldPlates.push({
          mesh,
          angleOffset: (i / 4) * Math.PI * 2 + Math.PI / 4,
          phase: 0,
          timer: 0,
          vx: 0,
          vy: 0,
          vz: 0,
          rx: 0,
          ry: 0,
          rz: 0,
        });
      }
    }

    /** 依据当前剩余护盾比例逐块触发碎裂弹飞，全部打碎后暴露本体。 */
    private syncShieldPlates(): void {
      if (this.maxShield <= 0 || this.shieldPlates.length === 0) return;
      const intactCount = this.shield <= 0 ? 0 : Math.ceil((this.shield / this.maxShield) * 4);
      for (let i = 0; i < this.shieldPlates.length; i++) {
        const plate = this.shieldPlates[i];
        if (i >= intactCount && plate.phase === 0) {
          plate.phase = 1;
          plate.timer = 0;
          const a = this.shieldOrbitAngle + plate.angleOffset;
          const outX = Math.sin(a);
          const outZ = Math.cos(a);
          plate.vx = outX * (4.2 + (i % 2) * 1.1);
          plate.vy = 2.4 + (i % 3) * 0.65;
          plate.vz = outZ * (4.2 + ((i + 1) % 2) * 1.1);
          plate.rx = 6.5 * (i % 2 === 0 ? 1 : -1);
          plate.ry = 8.2 * (i < 2 ? 1 : -1);
          plate.rz = 4.8;
        }
      }
    }

    private updateShieldPlates(dt: number): void {
      this.shieldOrbitAngle += dt * (this.shield <= this.maxShield * 0.5 ? 1.85 : 1.15);
      const orbitR = 0.98;
      for (let i = 0; i < this.shieldPlates.length; i++) {
        const plate = this.shieldPlates[i];
        if (plate.phase === 2) continue;

        if (plate.phase === 0) {
          const a = this.shieldOrbitAngle + plate.angleOffset;
          plate.mesh.position.set(
            Math.sin(a) * orbitR,
            Math.sin(this.age * 2.6 + plate.angleOffset) * 0.14,
            Math.cos(a) * orbitR
          );
          plate.mesh.rotation.set(
            Math.sin(this.age * 1.8 + plate.angleOffset) * 0.15,
            a,
            0
          );
        } else {
          // 碎裂弹飞物理轨迹 + 重力 + 缩放淡出
          plate.timer += dt;
          const p = Math.min(1, plate.timer / 0.58);
          plate.vy -= 9.5 * dt;
          plate.mesh.position.x += plate.vx * dt;
          plate.mesh.position.y += plate.vy * dt;
          plate.mesh.position.z += plate.vz * dt;
          plate.mesh.rotation.x += plate.rx * dt;
          plate.mesh.rotation.y += plate.ry * dt;
          plate.mesh.rotation.z += plate.rz * dt;
          plate.mesh.scale.setScalar(1.22 * (1 - p * 0.72));
          plate.mesh.material.uniforms.uOpacity.value = 0.72 * (1 - p);
          if (p >= 1) {
            plate.phase = 2;
            plate.mesh.visible = false;
          }
        }
      }
    }

    private buildProceduralModel(): void {
      const assets = getSharedJellyAssets();

      // Boss · 次元大眼领主主体（双环与三枚菱形王冠由 Lord.ts 挂载）
      if (this.role === 'lord') {
        const bodyMat = this.registerJellyMat(
          assets.createJellyMaterial({
            color: JELLY_PALETTE.lordBody,
            rimColor: JELLY_PALETTE.lordRim,
            accentColor: JELLY_PALETTE.lordAccent,
            opacity: 0.82,
            skirtWave: 0.34,
            wobbleAmp: 0.85,
            phase: this.bobPhase,
          })
        );
        const body = new THREE.Mesh(assets.unitSphere, bodyMat);
        body.scale.set(0.64, 0.68, 0.62);
        body.renderOrder = 1;
        this.visualGroup.add(body);

        const coreMat = this.registerBasicFlashMat(
          new THREE.MeshBasicMaterial({ color: JELLY_PALETTE.lordCore })
        );
        this.coreMesh = new THREE.Mesh(assets.coreSphere, coreMat);
        this.baseCoreScale = 1.05;
        this.coreMesh.scale.setScalar(this.baseCoreScale);
        this.coreMesh.renderOrder = 0;
        this.visualGroup.add(this.coreMesh);

        // 三只联动追踪大眼（中央主眼 + 两侧副眼）
        const centerEye = buildJellyEye(1.18);
        centerEye.position.set(0, 0.08, 0.54);
        this.eyeRig.add(centerEye);
        this.eyes.push(centerEye);

        const leftEye = buildJellyEye(0.72);
        leftEye.position.set(-0.34, 0.22, 0.44);
        leftEye.rotation.y = -0.35;
        this.eyeRig.add(leftEye);
        this.eyes.push(leftEye);

        const rightEye = buildJellyEye(0.72);
        rightEye.position.set(0.34, 0.22, 0.44);
        rightEye.rotation.y = 0.35;
        this.eyeRig.add(rightEye);
        this.eyes.push(rightEye);
        return;
      }

      if (this.role !== 'core') {
        // 只缩放可见造型，保留原有碰撞球、护盾轨道与攻击距离。
        const family = buildJellyFamily(this.skin, this.bobPhase, this.eyeRig);
        this.family = family;
        family.root.scale.setScalar(this.type === 'bug' ? 0.78 : this.type === 'crystal' ? 1.06 : 1);
        this.visualGroup.add(family.root);
        this.eyes.push(...family.eyes);
        this.registerJellyMat(family.bodyMat);
        this.registerJellyMat(family.handMat);
        this.registerBasicFlashMat(family.trim);
        return;
      }

      // 领主两侧的核心保持原有单眼与转环。
      const bodyMat = this.registerJellyMat(
        assets.createJellyMaterial({
          color: JELLY_PALETTE.lordAccent,
          rimColor: JELLY_PALETTE.lordRim,
          accentColor: JELLY_PALETTE.lordBody,
          opacity: 0.8,
          skirtWave: 0.16,
          wobbleAmp: 0.82,
          phase: this.bobPhase,
        })
      );
      const body = new THREE.Mesh(assets.unitSphere, bodyMat);
      body.scale.set(0.68, 0.66, 0.66);
      body.renderOrder = 1;
      this.visualGroup.add(body);

      const coreMat = this.registerBasicFlashMat(
        new THREE.MeshBasicMaterial({
          color: 0xe0f2fe,
        })
      );
      this.coreMesh = new THREE.Mesh(assets.coreSphere, coreMat);
      this.baseCoreScale = 1.02;
      this.coreMesh.scale.setScalar(this.baseCoreScale);
      this.coreMesh.renderOrder = 0;
      this.visualGroup.add(this.coreMesh);

      const coreEye = buildJellyEye(1.1);
      coreEye.position.set(0, 0.04, 0.57);
      this.eyeRig.add(coreEye);
      this.eyes.push(coreEye);

      const coreRingMat = this.registerBasicFlashMat(
        new THREE.MeshBasicMaterial({
          color: JELLY_PALETTE.lordRim,
          transparent: true,
          opacity: 0.85,
        })
      );
      const coreRing = new THREE.Mesh(assets.haloRing, coreRingMat);
      coreRing.scale.setScalar(1.08);
      this.visualGroup.add(coreRing);
      this.animatedParts.push(coreRing);
    }

    /** 定时眨眼缩放动画（scale.y: 1 → 0.08 → 1） */
    private updateEyeBlink(dt: number): void {
      if (this.eyes.length === 0) return;

      let blinkScaleY = 1;
      if (this.blinkElapsed >= 0) {
        this.blinkElapsed += dt;
        const p = this.blinkElapsed / this.blinkDuration;
        if (p >= 1) {
          this.blinkElapsed = -1;
          this.blinkWait = 2.2 + Math.random() * 2.8;
        } else {
          const closeT = Math.sin(p * Math.PI);
          blinkScaleY = 1 - closeT * 0.92;
        }
      } else {
        this.blinkWait -= dt;
        if (this.blinkWait <= 0) {
          this.blinkElapsed = 0;
        }
      }

      // 蓄力弱点时眼睛略微睁大增加压迫感与识别度
      const wide = this.weak ? 1.12 : 1;
      const baseScale = this.family ? this.family.eyeScale : this.role === 'lord' ? 1.18 : 1.1;
      for (let i = 0; i < this.eyes.length; i++) {
        const s = this.role === 'lord' && i > 0 ? 0.72 : baseScale;
        this.eyes[i].scale.set(s * wide, s * wide * blinkScaleY, s);
      }
    }

    /** 阵亡慢放只推进模型动作，不触发攻击。 */
    public animateAfterDefeat(dt: number): void {
      this.age += dt;
      this.animateModel(dt);
    }

    private animateModel(dt: number): void {
      this.updateEyeBlink(dt);

      // 内部发光核心呼吸脉动
      if (this.coreMesh) {
        const pulseSpeed = this.type === 'bug' ? 9.5 : this.weak ? 11.0 : 3.6;
        const pulse = 1 + Math.sin(this.age * pulseSpeed + this.bobPhase) * 0.12;
        this.coreMesh.scale.setScalar(this.baseCoreScale * pulse);
      }

      if (this.family) {
        this.family.pose(this.age, this.state === 'attacking');
        if (this.type === 'bug') {
          this.visualGroup.rotation.z = Math.cos(this.age * 5.2 + this.strafePhase) * 0.16;
        }
        return;
      }

      // crystal / core 轻柔旋转光环
      const ring = this.animatedParts[0];
      if (ring) {
        ring.rotation.z -= dt * (this.health < this.maxHealth * 0.5 ? 2.4 : 1.35);
        ring.rotation.x = Math.sin(this.age * 1.4) * 0.22;
      }
    }
  }

// Lord.ts
  const phases = ['能量弹', '电球召唤', '激光扫射', '瞄准金色弱点'];
  const attackPeriod = 2.4;

  interface LordTickResult {
    damage: number;
    phaseChanged: boolean;
    laserWarning: boolean;
  }

  /**
   * 次元大眼领主（Rift Lord）：
   * - 主体与双核复用 Enemy 的果冻灵体伤害、闪白、Q 弹与死亡流程。
   * - 外观由双层交叉旋转霓虹圆环（TorusGeometry）+ 顶部悬浮三枚菱形王冠碎片组成。
   * - 装饰结构不参与射线检测，保证碰撞边界清晰可控。
   */
  class Lord {
    readonly body = new Enemy('eye', new THREE.Vector3(0, 0, -12), 1, true, 'lord');
    readonly cores = [-3, 3].map((x) => new Enemy('crystal', new THREE.Vector3(x, 0, -12), 1, true, 'core'));
    private phase = 0;
    private timer = 0;
    private elapsed = 0;

    // 双层交叉旋转霓虹圆环（霓虹青 + 荧光粉紫）
    private readonly outerRing: CardTypes.Mesh<CardTypes.TorusGeometry, CardTypes.MeshBasicMaterial>;
    private readonly innerRing: CardTypes.Mesh<CardTypes.TorusGeometry, CardTypes.MeshBasicMaterial>;
    // 顶部悬浮三枚菱形王冠碎片
    private readonly crownGroup = new THREE.Group();
    private readonly crownGems: CardTypes.Mesh<CardTypes.OctahedronGeometry, CardTypes.MeshBasicMaterial>[] = [];
    private readonly gemGeo = new THREE.OctahedronGeometry(0.16, 0);

    // 能量弹（外发光球 + 亮白核心）
    private readonly bolt = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 14, 12),
      new THREE.MeshBasicMaterial({ color: JELLY_PALETTE.lordRim, transparent: true, opacity: 0.9, depthWrite: false })
    );
    private readonly boltCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false })
    );

    // 扫射激光（外层粉紫光带 + 中心白亮核心）
    private readonly laser = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 5.4, 0.06),
      new THREE.MeshBasicMaterial({
        color: JELLY_PALETTE.lordRim,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    private readonly laserCore = new THREE.Mesh(
      new THREE.BoxGeometry(0.045, 5.4, 0.045),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
      })
    );

    constructor(scene: CardTypes.Scene) {
      this.body.locked = true;

      this.outerRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.96, 0.036, 10, 48),
        new THREE.MeshBasicMaterial({
          color: JELLY_PALETTE.lordAccent,
          transparent: true,
          opacity: 0.85,
        })
      );
      this.outerRing.rotation.set(0.45, 0.25, 0);

      this.innerRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.84, 0.028, 8, 40),
        new THREE.MeshBasicMaterial({
          color: JELLY_PALETTE.lordRim,
          transparent: true,
          opacity: 0.82,
        })
      );
      this.innerRing.rotation.set(-0.62, 0.55, 0.3);

      // 顶部三枚悬浮菱形王冠碎片（中央高、两侧微倾）
      const crownSpecs = [
        { x: -0.36, y: 0.96, s: 0.92, rz: 0.24 },
        { x: 0, y: 1.14, s: 1.25, rz: 0 },
        { x: 0.36, y: 0.96, s: 0.92, rz: -0.24 },
      ];
      for (let i = 0; i < crownSpecs.length; i++) {
        const spec = crownSpecs[i];
        const mat = new THREE.MeshBasicMaterial({
          color: i === 1 ? JELLY_PALETTE.lordAccent : JELLY_PALETTE.lordRim,
          transparent: true,
          opacity: 0.95,
        });
        const gem = new THREE.Mesh(this.gemGeo, mat);
        gem.position.set(spec.x, spec.y, 0.06);
        gem.scale.set(spec.s * 0.72, spec.s * 1.48, spec.s * 0.52);
        gem.rotation.z = spec.rz;
        this.crownGems.push(gem);
        this.crownGroup.add(gem);
      }

      this.bolt.add(this.boltCore);
      this.laser.add(this.laserCore);
      this.body.root.add(this.outerRing, this.innerRing, this.crownGroup, this.bolt, this.laser);
      this.bolt.visible = this.laser.visible = false;
      scene.add(this.body.root, ...this.cores.map((core) => core.root));
    }

    /** 先击破两侧核心。主体每损失四分之一生命切换一次，召唤只在进入阶段时发生。 */
    update(dt: number, summon: () => void): LordTickResult {
      const body = this.body;
      if (body.state === 'spawning') {
        return { damage: 0, phaseChanged: false, laserWarning: false };
      }
      body.locked = this.cores.some((core) => core.isAlive());
      // 冰冻延缓领主攻击计时，血量阶段仍按实际伤害切换。
      if (body.frozenFor > 0) dt = 0;
      this.elapsed += dt;

      const ratio = body.health / body.maxHealth;
      let phaseChanged = false;
      if (this.phase < 3 && ratio <= 1 - (this.phase + 1) * 0.25) {
        this.phase++;
        this.timer = 0;
        phaseChanged = true;
        if (this.phase === 1) summon();
        body.exposed = this.phase === 3;
      }

      // 双层交叉圆环动态旋转与状态变色
      const speedMult = body.locked ? 0.55 : body.exposed ? 1.85 : 1.05;
      this.outerRing.rotation.z += dt * 0.85 * speedMult;
      this.outerRing.rotation.y += dt * 0.42 * speedMult;
      this.innerRing.rotation.z -= dt * 1.15 * speedMult;
      this.innerRing.rotation.x += dt * 0.55 * speedMult;

      const targetRingScale = body.locked ? 1.0 : body.exposed ? 1.18 : 1.08;
      const smoothScale = THREE.MathUtils.damp(this.outerRing.scale.x, targetRingScale, 5, dt);
      this.outerRing.scale.setScalar(smoothScale);
      this.innerRing.scale.setScalar(smoothScale);

      this.outerRing.material.color.setHex(
        body.exposed ? JELLY_PALETTE.weakGold : JELLY_PALETTE.lordAccent
      );
      this.innerRing.material.color.setHex(
        body.locked ? JELLY_PALETTE.shieldRim : body.exposed ? 0xfb923c : JELLY_PALETTE.lordRim
      );

      // 三枚菱形王冠碎片轻盈浮动
      for (let i = 0; i < this.crownGems.length; i++) {
        const gem = this.crownGems[i];
        const baseY = i === 1 ? 1.14 : 0.96;
        gem.position.y = baseY + Math.sin(this.elapsed * 3.1 + i * 1.2) * 0.065;
        gem.rotation.y += dt * 1.8;
        gem.material.color.setHex(
          body.exposed ? JELLY_PALETTE.weakGold : i === 1 ? JELLY_PALETTE.lordAccent : JELLY_PALETTE.lordRim
        );
      }

      this.bolt.visible = this.phase === 0;
      this.laser.visible = this.phase === 2;
      body.lordAttackIn = Infinity;

      const previous = this.timer;
      this.timer = (previous + dt) % attackPeriod;
      let damage = 0;
      let laserWarning = false;
      if (this.phase === 0) {
        // 能量弹沿弧线飞向玩家，临近镜头时淡出，避免遮挡瞄准。
        const t = this.timer / attackPeriod;
        const alpha = 1 - THREE.MathUtils.smoothstep(t, 0.72, 1);
        this.bolt.position.set(0, Math.sin(t * Math.PI) * 0.8, 0.8 + t * 4.35);
        this.bolt.scale.setScalar(0.85 + Math.sin(this.elapsed * 16) * 0.14);
        this.bolt.material.opacity = 0.88 * alpha;
        this.boltCore.material.opacity = 0.95 * alpha;
        body.lordAttackIn = attackPeriod - this.timer;
        if (this.timer < previous) damage = 8;
      } else if (this.phase === 2) {
        // 光束从左向右扫过视野中心，越过中心前 0.7 秒发出警示，每次越过中心只结算一次。
        const middle = attackPeriod / 2;
        const warnAt = middle - 0.7;
        this.laser.position.set((this.timer - middle) * 2, 0, 1.4);
        body.lordAttackIn = (middle - this.timer + attackPeriod) % attackPeriod;
        if (previous < warnAt && this.timer >= warnAt) laserWarning = true;
        if (previous < middle && this.timer >= middle) damage = 12;
      }
      return { damage, phaseChanged, laserWarning };
    }

    /** 双核数值独立显示，破坏一侧后明确指向另一侧。 */
    status(): BossStatus {
      const left = this.cores[0].health;
      const right = this.cores[1].health;
      let hint = phases[this.phase];
      if (left && right) hint = '先击破双核';
      else if (left || right) hint = left ? '击破左核' : '击破右核';
      return { hp: this.body.health, max: this.body.maxHealth, left, right, hint };
    }

    /** 释放领主独占的圆环、王冠碎片、能量弹与激光资源。 */
    dispose(): void {
      this.gemGeo.dispose();
      for (const gem of this.crownGems) {
        gem.material.dispose();
      }
      this.crownGems.length = 0;

      for (const mesh of [
        this.outerRing,
        this.innerRing,
        this.bolt,
        this.boltCore,
        this.laser,
        this.laserCore,
      ]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    }
  }

// EnemyManager.ts
  interface EnemyUpdateEvents {
    // 同帧多次攻击分别记录，一次护盾只抵消第一击。
    attacks: { position: CardTypes.Vector3; damage: number }[];
    supply?: 'fixed' | 'random';
    spawns: { position: CardTypes.Vector3; giant: boolean }[];
    clearRifts: boolean;
    bossPhasePos?: CardTypes.Vector3;
    laserWarningPos?: CardTypes.Vector3;
  }

  /**
   * Spawns, updates, and manages all 3D monsters in independent world coordinates
   * across the full 360° sphere around the player.
   */
  class EnemyManager {
    private readonly scene: CardTypes.Scene;
    private readonly enemies: Enemy[] = [];
    private readonly enemyMap = new Map<string, Enemy>();

    private wave: Wave | null = null;
    public lord: Lord | null = null;
    private spawnTimer = 0.6;
    private spawnedTotal = 0;
    private readonly targets: CardTypes.Mesh[] = [];
    private debugTargetMode = false;

    constructor(scene: CardTypes.Scene) {
      this.scene = scene;
    }

    public setDebugTargetMode(enabled: boolean): void {
      this.debugTargetMode = enabled;
    }

    public getEnemies(): readonly Enemy[] {
      return this.enemies;
    }

    public getAliveCount(): number {
      let count = 0;
      for (let i = 0; i < this.enemies.length; i++) {
        if (this.enemies[i].isAlive()) count++;
      }
      return count;
    }

    /** 自动射击复用列表，渲染前同步本帧的怪物移动和出场缩放。 */
    public getRaycastTargets(): CardTypes.Mesh[] {
      this.targets.length = 0;
      for (const enemy of this.enemies) {
        if (!enemy.targetable) continue;
        enemy.hitCollider.updateWorldMatrix(true, false);
        this.targets.push(enemy.hitCollider);
      }
      return this.targets;
    }

    public getEnemyById(id: string): Enemy | undefined {
      return this.enemyMap.get(id);
    }

    public reset(): void {
      this.wave = null;
      this.lord?.dispose();
      this.lord = null;
      this.targets.length = 0;
      for (const enemy of this.enemies) {
        this.scene.remove(enemy.root);
        enemy.dispose();
      }
      this.enemies.length = 0;
      this.enemyMap.clear();
      this.spawnTimer = 0;
      this.spawnedTotal = 0;
    }

    /**
     * Spawns 6 fixed targets in 360° directions (Front, Back, Left, Right, Up-Left, Up-Right)
     * for Stage-1 AR orientation verification.
     */
    public spawnVerificationTargets(): CardTypes.Vector3[] {
      this.reset();
      const specs: Array<{ type: EnemyType; pos: [number, number, number] }> = [
        { type: 'eye', pos: [0, 0.3, -10] },
        { type: 'bug', pos: [10, 0.2, 0] },
        { type: 'crystal', pos: [0, 0.5, 11] },
        { type: 'eye', pos: [-10, 0.2, 0] },
        { type: 'bug', pos: [-7, 4.2, -7] },
        { type: 'crystal', pos: [7, 4.2, 7] },
      ];
      const positions: CardTypes.Vector3[] = [];
      for (const s of specs) {
        const pos = new THREE.Vector3(s.pos[0], s.pos[1], s.pos[2]);
        const enemy = new Enemy(s.type, pos, 1, true);
        this.enemies.push(enemy);
        this.enemyMap.set(enemy.id, enemy);
        this.scene.add(enemy.root);
        positions.push(pos);
      }
      return positions;
    }

    /** 兴趣卡按无尽波次控制刷怪，怪物成长仍使用 elapsedProgress。 */
    public update(dt: number, elapsedProgress: number, classicTime: number | null, cardWave: number): EnemyUpdateEvents {
      const events: EnemyUpdateEvents = {
        attacks: [],
        spawns: [],
        clearRifts: false,
      };

      let enemyDt = dt;
      const wave = classicTime === null ? null : waveAt(classicTime);
      if (classicTime !== null && wave && wave !== this.wave) {
        // 补给与预警清场，不计击杀分，以保证玩家有完整准备时间。
        if (wave.id === 'supply' || wave.id === 'warning') {
          this.reset();
          events.clearRifts = true;
          events.supply = wave.id === 'supply' ? 'fixed' : 'random';
        }
        this.wave = wave;
        this.spawnTimer = 0;
        if (wave.id === 'warning') {
          // 跨入预警时仅计算波次内的帧时间，双核与决战倒计时同步解锁。
          enemyDt = classicTime - wave.start;
          const lord = new Lord(this.scene);
          this.lord = lord;
          for (const part of [lord.body, ...lord.cores]) {
            this.enemies.push(part);
            this.enemyMap.set(part.id, part);
          }
          events.spawns.push({ position: lord.body.root.position, giant: true });
        }
      }
      if (!this.debugTargetMode && wave?.interval !== 0) {
        this.spawnTimer -= dt;
        const alive = this.getAliveCount();
        const { interval, limit: targetMax } = cardSpawnStage(cardWave);

        if (this.spawnTimer <= 0 && alive < targetMax) {
          const pos = this.spawnRandomEnemy(elapsedProgress);
          events.spawns.push({ position: pos, giant: false });

          // 成功生成后再随机浮动 ±15%，满场时不累积补刷次数。
          this.spawnTimer = interval * (0.85 + Math.random() * 0.3);
        }
      }

      // Update all enemies
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const enemy = this.enemies[i];
        const dmg = enemy.update(enemyDt);
        if (dmg > 0) {
          events.attacks.push({ position: enemy.root.position.clone(), damage: dmg });
        }

        if (enemy.state === 'dead') {
          this.scene.remove(enemy.root);
          enemy.dispose();
          this.enemyMap.delete(enemy.id);
          this.enemies.splice(i, 1);
        }
      }

      if (this.lord) {
        const lordResult = this.lord.update(enemyDt, () => {
          for (const x of [-4,4]) {
            const pos = new THREE.Vector3(x,0,-10);
            this.spawn('bug', pos, 1);
            events.spawns.push({ position: pos, giant: false });
          }
        });
        if (lordResult.phaseChanged) {
          events.bossPhasePos = this.lord.body.root.position;
        }
        if (lordResult.laserWarning) {
          events.laserWarningPos = this.lord.body.root.position;
        }
        if (lordResult.damage) {
          events.attacks.push({ position: this.lord.body.root.position, damage: lordResult.damage });
        }
      }
      return events;
    }

    public dispose(): void {
      this.reset();
      disposeSharedEnemyGeometries();
    }

    /** 首道裂隙固定在眼平线前方，后续按波次选择敌人和方位。 */
    private spawnRandomEnemy(elapsedProgress: number): CardTypes.Vector3 {
      if (this.spawnedTotal === 0) {
        const front = new THREE.Vector3(0, 0, -14);
        this.spawn('eye', front, 1);
        return front;
      }
      const type = this.wave?.id === 'intro' ? 'eye' : this.wave?.id === 'invasion' ?
        (this.spawnedTotal % 2 ? 'bug' : 'crystal') : this.pickEnemyType(elapsedProgress);
      const radius = 13 + Math.random() * 8;

      const azimuth = cardAzimuth();
      const elevation = cardElevation();
      const horiz = Math.cos(elevation) * radius;
      const x = Math.sin(azimuth) * horiz;
      const y = Math.sin(elevation) * radius;
      const z = -Math.cos(azimuth) * horiz;

      const pos = new THREE.Vector3(x, y, z);
      const speedMult = 1 + elapsedProgress * 0.45;
      this.spawn(type, pos, speedMult);
      return pos;
    }

    /** 普通刷怪和领主召唤共用出场效果。 */
    private spawn(type: EnemyType, pos: CardTypes.Vector3, speedMult: number) {
      const elite = this.wave?.id === 'elite' && this.spawnedTotal % 3 === 0;
      // 首只固定蓝色，之后仅在普通怪名额内抽取外观，不改变怪物种类概率。
      const eyeSkin = type === 'eye' && this.spawnedTotal > 0 && !elite
        ? (['sky', 'flame', 'sprout'] as const)[Math.floor(Math.random() * 3)] : 'sky';
      const enemy = new Enemy(type, pos, speedMult, false, elite ? 'elite' : 'normal', this.spawnedTotal === 0 ? 1.5 : 0, eyeSkin);

      this.enemies.push(enemy);
      this.enemyMap.set(enemy.id, enemy);
      this.scene.add(enemy.root);
      this.spawnedTotal++;
    }

    private pickEnemyType(elapsedProgress: number): EnemyType {
      const r = Math.random();
      if (elapsedProgress < 0.25) {
        return r < 0.65 ? 'eye' : 'bug';
      }
      if (r < 0.42) return 'eye';
      if (r < 0.78) return 'bug';
      return 'crystal';
    }
  }

// Rift.ts
  /**
   * 异界漩涡裂缝（Neon Vortex Rift）：
   * - 双面 PlaneGeometry + 极坐标漩涡扭曲自定义片元着色器。
   * - 霓虹青/粉紫流光边缘 + 深邃暗色漩涡中心，在杂乱 AR 实景中鲜明抢眼。
   * - 保留完整五阶段时序与低画质降级路径。
   */
  class Rift {
    private age = 0;
    private readonly duration: number;
    private readonly material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        time: { value: 0 },
        opening: { value: 0 },
        closing: { value: 0 },
        low: { value: false },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv * 2.0 - 1.0;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform float time, opening, closing;
        uniform bool low;

        void main() {
          // 先以果冻弹性张开成圆形漩涡，刷怪完毕后再向中心平滑收缩消散
          float openRaw = clamp(opening, 0.0, 1.0);
          float openPop = smoothstep(0.0, 0.72, openRaw) + sin(openRaw * 3.14159) * 0.12 * openRaw;
          float closeAmt = smoothstep(0.0, 1.0, clamp(closing, 0.0, 1.0));
          float aperture = openPop * (1.0 - closeAmt * 0.96);

          if (aperture <= 0.01) discard;

          // 略微椭圆形漩涡轮廓，贴合竖屏视野与灵体出场方向
          vec2 q = vec2(vUv.x * 1.15, vUv.y * 0.98) / max(0.08, aperture * 0.78);
          float r = length(q);
          float a = atan(q.y, q.x);

          // 极坐标漩涡扭曲与柔和花瓣波动边缘
          float edgeRipple = 0.055 * sin(a * 5.0 - time * 4.2) + 0.028 * sin(a * 9.0 + time * 5.8);
          float d = r - 1.0 + edgeRipple;
          if (d > 0.34) discard;

          float swirl = a + 4.2 * (1.0 - smoothstep(0.0, 1.15, r)) - time * 3.4;

          // 霓虹青 / 粉紫 / 电紫流光渐变
          vec3 cyan = vec3(0.13, 0.83, 0.93);
          vec3 magenta = vec3(0.91, 0.47, 0.98);
          vec3 violet = vec3(0.66, 0.33, 0.97);
          vec3 abyss = vec3(0.03, 0.01, 0.11);

          float colorWave = 0.5 + 0.5 * sin(a * 2.0 - time * 3.0 + r * 3.0);
          vec3 neonRim = mix(cyan, magenta, colorWave);

          vec3 color;
          if (low) {
            float simpleBand = smoothstep(0.35, 0.95, r);
            color = mix(abyss, neonRim * 0.85, simpleBand);
          } else {
            float armA = 0.5 + 0.5 * sin(swirl * 3.0 + sin(r * 8.0 - time * 3.5));
            float armB = 0.5 + 0.5 * sin(swirl * 5.0 - r * 7.5 + time * 2.6);
            float arms = smoothstep(0.22, 0.92, armA * 0.65 + armB * 0.35);

            // 中心保持深邃暗紫黑色，外圈由螺旋能量丝带过渡到高饱和流光边缘
            float depthMask = smoothstep(0.16, 0.88, r);
            vec3 swirlCol = mix(violet, neonRim, arms);
            color = mix(abyss, swirlCol, depthMask * (0.35 + arms * 0.65));

            // 漩涡内部细微星光高亮
            float innerGlow = exp(-abs(r - 0.58) * 7.5) * arms * 0.38;
            color += mix(cyan, magenta, armB) * innerGlow;
          }

          // 外缘霓虹流光亮环与柔和光晕
          float rim = exp(-abs(d) * 14.0);
          float outerHalo = exp(-max(d, 0.0) * 7.5) * smoothstep(-0.18, 0.02, d);
          float alpha = (1.0 - smoothstep(-0.02, 0.22, d));

          color += mix(neonRim, vec3(1.0), 0.28) * (rim * 1.15 + outerHalo * 0.32);
          float finalAlpha = clamp(max(alpha, outerHalo * 0.55), 0.0, 1.0) * (1.0 - smoothstep(0.66, 1.0, closing));
          gl_FragColor = vec4(color, finalAlpha);
        }
      `,
    });
    readonly mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.material);

    /** 将漩涡放在出生点后方，怪物前移和击退不改变门的方位。 */
    constructor(pos: CardTypes.Vector3, giant: boolean) {
      const size = giant ? 15.5 : 5.2;
      this.duration = giant ? WARNING_DURATION + 1 : 1.7;
      this.mesh.position.copy(pos).multiplyScalar(1.06);
      this.mesh.lookAt(0, 0, 0);
      this.mesh.scale.set(size, size * 1.06, 1);
      this.mesh.renderOrder = -1;
    }

    /** 最后约三成时间用于收缩和消散，巨型门要覆盖完整的领主预警。 */
    update(dt: number, low: boolean): boolean {
      this.age += dt;
      const u = this.material.uniforms;
      u.time.value = this.age;
      u.opening.value = this.age / (this.duration * 0.4);
      u.closing.value = 1 - (this.duration - this.age) / Math.min(1, this.duration * 0.3);
      u.low.value = low;
      return this.age >= this.duration;
    }

    /** 重开和自然消散共享资源释放路径。 */
    dispose(): void {
      this.mesh.removeFromParent();
      this.mesh.geometry.dispose();
      this.material.dispose();
    }
  }

// ParticleSystem.ts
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
    outerMesh: CardTypes.Mesh<CardTypes.CylinderGeometry, CardTypes.MeshBasicMaterial>;
    innerMesh: CardTypes.Mesh<CardTypes.CylinderGeometry, CardTypes.MeshBasicMaterial>;
    orbMesh: CardTypes.Mesh<CardTypes.SphereGeometry, CardTypes.MeshBasicMaterial>;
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
    mesh: CardTypes.Mesh<CardTypes.RingGeometry, CardTypes.MeshBasicMaterial>;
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
  class ParticleSystem {
    private readonly scene: CardTypes.Scene;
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
    private readonly bubbleMesh: CardTypes.InstancedMesh;
    private readonly bubbleColors = new Float32Array(MAX_BUBBLES * 3);
    private readonly bubbleOpacities = new Float32Array(MAX_BUBBLES);
    private readonly bubbleColorAttr: CardTypes.InstancedBufferAttribute;
    private readonly bubbleOpacityAttr: CardTypes.InstancedBufferAttribute;
    private readonly bubbles: PooledBubble[] = [];
    private bubbleCursor = 0;

    // 对象池：几何碎块（InstancedMesh，1 draw call）
    private readonly shardGeo = new THREE.OctahedronGeometry(1, 0);
    private readonly shardMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
    });
    private readonly shardMesh: CardTypes.InstancedMesh;
    private readonly shards: PooledShard[] = [];
    private shardCursor = 0;

    // 复用临时对象，防止 update 主循环产生 GC
    private readonly upVec = new THREE.Vector3(0, 1, 0);
    private readonly dirVec = new THREE.Vector3();
    private readonly midVec = new THREE.Vector3();
    private readonly dummy = new THREE.Object3D();
    private readonly tempColor = new THREE.Color();

    private quality: QualityLevel = 'high';

    constructor(scene: CardTypes.Scene) {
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
    public spawnRift(position: CardTypes.Vector3, giant = false): void {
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
    public spawnBeam(start: CardTypes.Vector3, end: CardTypes.Vector3, isHit: boolean, widthScale: number, colorHex?: number): void {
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
    public spawnHitSparks(position: CardTypes.Vector3, colorHex = 0x67e8f9): void {
      const bubbleCount = this.quality === 'high' ? 10 : this.quality === 'medium' ? 7 : 4;
      const shardCount = this.quality === 'high' ? 4 : 2;
      this.spawnBubbleBurst(position, colorHex, 0xffffff, bubbleCount, 3.8, 0.15, 0.48);
      this.spawnShardBurst(position, colorHex, shardCount, 4.6, 0.09, 0.36);
    }

    /** 击破爆发：彩色半透明荧光泡泡（上浮）+ 几何碎块（重力抛落）+ 霓虹扩散光环。 */
    public spawnDeathExplosion(position: CardTypes.Vector3, colorHex = 0xa855f7): void {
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
      origin: CardTypes.Vector3,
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
      origin: CardTypes.Vector3,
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

// pickups/PickupTypes.ts
  /** 两端各自维护战斗状态，拾取时回传屏障增量和脉冲充满标记。 */
  interface PickupEffect {
    weapon: WeaponSystem;
    level: number;
    barriersAdded: number;
    fillPulse: boolean;
  }

  /** 注册表只存静态定义，层数、出现记录及剩余时间由每局独立持有。 */
  interface PickupDefinition {
    name: string;
    detail: string;
    color: string;
    icon: string;
    weight: number;
    max: number;
    guaranteedAt?: number;
    currentLevel?(barriers: number): number;
    apply(effect: PickupEffect): void;
    timed?: {
      duration: number;
      expire(weapon: WeaponSystem, debugNoReload: boolean): void;
    };
  }

// pickups/items/Pulse.ts
  /** 独立于普通权重，避免其他道具满级后充能越来越常见。 */
  const PULSE_PICKUP_CHANCE = 0.06;

  const pulsePickup: PickupDefinition = {
    name: '脉冲充能', detail: '立即充满脉冲', color: '#bb83ff', weight: 0, max: Infinity,
    // 闪电不左右对称，使用未镜像的圆盘坐标。
    icon: `
        float bolt = min(lineDist(p, vec2(.13,.37), vec2(-.19,-.02)),
                         lineDist(p, vec2(-.19,-.02), vec2(.18,.04)));
        return min(bolt, lineDist(p, vec2(.18,.04), vec2(-.13,-.37)));`,
    /** 只补满能量，保留玩家手动释放的时机。 */
    apply(effect) {
      effect.fillPulse = true;
    },
  };

// pickups/items/Ammo.ts
  const ammoPickup: PickupDefinition = {
    name: '弹药补给', detail: '立即补满弹匣', color: '#49e6da', weight: 20, max: Infinity,
    // 弹药箱中间绘制补给十字，区别于扩容的双弹图标。
    icon: `
        float boxEdge = abs(max(q.x - .36, abs(q.y) - .29));
        return min(boxEdge, min(lineDist(q, vec2(0.), vec2(.15,0.)),
                                lineDist(q, vec2(0.,-.14), vec2(0.,.14))));`,
    /** 按当前扩容后的上限补给，不改变容量。 */
    apply({ weapon }) {
      weapon.refillMagazine();
    },
  };

// pickups/items/Power.ts
  // 提示与实际伤害共用每次拾取的固定增量。
  const POWER_STEP = 5;

  const powerPickup: PickupDefinition = {
    name: '攻击强化', detail: `攻击 +${POWER_STEP}`, color: '#ff7586', weight: 20, max: Infinity,
    icon: `
        return min(lineDist(q, vec2(0.,.36), vec2(.3,.1)),
                   lineDist(q, vec2(0.,.04), vec2(.3,-.22)));`,
    /** 按本局累计拾取次数计算固定加成，无层数上限。 */
    apply({ weapon, level }) {
      weapon.setPowerBonus(level * POWER_STEP);
    },
  };

// pickups/items/Spread.ts
  /** 按等级列出 4°、8°、12° 三圈的发数，中心主弹另计。 */
  const spreadRings = [
    [], [3], [0, 5], [3, 4], [3, 6], [4, 7],
    [3, 4, 6], [3, 5, 7], [4, 5, 8], [4, 6, 9], [4, 7, 10],
  ];

  const spreadPickup: PickupDefinition = {
    name: '多重射击', detail: '旋转散射 · 最高 22 发', color: '#d298ff', weight: 20, max: spreadRings.length - 1,
    icon: `
        return min(lineDist(q, vec2(0.,-.25), vec2(0.,.36)),
                   lineDist(q, vec2(.14,-.25), vec2(.35,.21)));`,
    // 前两次未出现时第三次保底，错过也计为出现。
    guaranteedAt: 3,
    /** 保留主弹，按当前等级重新排列外围弹道。 */
    apply({ weapon, level }) {
      weapon.setSpread(level);
    },
  };

// pickups/items/Magazine.ts
  const magPickup: PickupDefinition = {
    name: '弹匣扩容', detail: '容量 +10', color: '#65ceff', weight: 20, max: 7,
    icon: `
        float ammo = min(lineDist(q, vec2(.11,-.18), vec2(.11,.27)),
                         lineDist(q, vec2(.33,-.18), vec2(.33,.19)));
        return min(ammo, lineDist(q, vec2(0.,-.33), vec2(.34,-.33)));`,
    /** 扩容后立即补满并取消自动换弹。 */
    apply({ weapon }) {
      weapon.expandMagazine(10);
    },
  };

// pickups/items/Shield.ts
  const shieldPickup: PickupDefinition = {
    name: '能量屏障', detail: '抵挡 1 次', color: '#ffe375', weight: 20, max: 5,
    icon: `
        float rim = min(lineDist(q, vec2(0.,.37), vec2(.32,.25)),
                        lineDist(q, vec2(.32,.25), vec2(.28,-.14)));
        return min(rim, lineDist(q, vec2(.28,-.14), vec2(0.,-.39)));`,
    /** 受击会消耗屏障，抽取前以当前剩余次数为准。 */
    currentLevel(barriers) { return barriers; },
    /** 同帧可能先受击再拾取，只给最新的生命状态追加一次。 */
    apply(effect) {
      effect.barriersAdded = 1;
    },
  };

// pickups/items/Burst.ts
  const burstPickup: PickupDefinition = {
    name: '无限火力', detail: '持续 10 秒', color: '#ffac55', weight: 20, max: Infinity,
    icon: `
        return abs(length(q - vec2(.2,0.)) - .19);`,
    /** 拾取和刷新都补满弹匣，并点亮枪身。 */
    apply({ weapon }) {
      weapon.burstActive = true;
      weapon.setInfiniteAmmo(true);
    },
    timed: {
      duration: 10,
      /** 结束时恢复当前调试设置，兴趣卡始终传入 false。 */
      expire(weapon, debugNoReload) {
        weapon.burstActive = false;
        weapon.setInfiniteAmmo(debugNoReload);
      },
    },
  };

// pickups/registry.ts
  /** 按原抽取顺序注册，同时决定共享着色器中的图标编号。 */
  const pickupRegistry = {
    power: powerPickup,
    spread: spreadPickup,
    mag: magPickup,
    shield: shieldPickup,
    burst: burstPickup,
    ammo: ammoPickup,
    pulse: pulsePickup,
  };

  // 多重射击的密集光束遮挡准星，暂时从生成列表排除，第三次保底也随之停用。
  const pickupItems = Object.values(pickupRegistry).filter(item => item !== pickupRegistry.spread);

// pickups/PickupManager.ts
  /** 每个战斗实例单独创建记录，重开时统一清空。 */
  function createPickupSlots() {
    return pickupItems.map((item, mark) => ({
      item, mark, level: 0, pending: 0, remaining: 0, offered: false,
    }));
  }

  /** 单个圆盘的表现与生命周期，升级层数由同类道具共享。 */
  interface PickupBall {
    label: CardTypes.Object3D;
    slot: ReturnType<typeof createPickupSlots>[number];
    baseY: number;
    life: number;
    opacity: number;
    hint: string;
    caption: string;
  }

  /** 五个光球共享抽取与升级记录，各自保留位置、类型和寿命。 */
  class PickupManager {
    /** 武器只检测仍在场的圆盘，按生成顺序保留相同距离的命中优先级。 */
    readonly targets: CardTypes.Object3D[] = [];
    private readonly localPosition = new THREE.Vector3();
    private readonly slots = createPickupSlots();
    protected readonly balls: PickupBall[];
    protected readonly lifetime = 5;

    /** 预分配光球记录，场上物体只在开局时创建一次。 */
    constructor(protected readonly labels: CardTypes.Object3D[]) {
      this.balls = labels.map(label => {
        label.visible = false;
        return { label, slot: this.slots[0], baseY: 0, life: 0, opacity: 1, hint: '', caption: '' };
      });
    }

    // HUD 每帧读取倒计时，初始化时定位一次，重开时原地清空记录。
    private readonly pulseSlot = this.slots.find(slot => slot.item === pickupRegistry.pulse)!;
    private readonly burstSlot = this.slots.find(slot => slot.item === pickupRegistry.burst)!;
    private current = this.slots[0];
    private next = 0.5;
    private count = 0;
    private notice = 0;

    /** 新局清除保底记录、临时增益和上局遗留道具。 */
    reset() {
      for (const ball of this.balls) ball.label.visible = false;
      this.targets.length = 0;
      this.count = this.notice = 0;
      this.next = 0.5;
      for (const slot of this.slots) {
        slot.level = slot.pending = slot.remaining = 0;
        slot.offered = false;
      }
      this.current = this.slots[0];
    }

    /** 只在战斗推进时计时，屏障按剩余次数重新进入掉落池。 */
    update(dt: number, camera: CardTypes.PerspectiveCamera, shields: number, weapon: WeaponSystem, debugNoReload: boolean, pulseFull: boolean) {
      for (const slot of this.slots) {
        const { currentLevel, timed } = slot.item;
        if (currentLevel) slot.level = currentLevel(shields);
        if (timed && slot.remaining > 0) {
          slot.remaining = Math.max(0, slot.remaining - dt);
          if (slot.remaining === 0) timed.expire(weapon, debugNoReload);
        }
      }
      this.notice = Math.max(0, this.notice - dt);
      for (const ball of this.balls) {
        if (!ball.label.visible) continue;
        ball.life -= dt;
        if (ball.life <= 0) this.remove(ball);
      }
      this.next -= dt;
      if (this.next <= 0 && this.targets.length < this.balls.length) this.spawn(camera, pulseFull);
      for (const ball of this.balls) {
        if (!ball.label.visible) continue;
        ball.label.quaternion.copy(camera.quaternion);
        ball.label.position.y = ball.baseY + Math.sin(ball.life * 2.4) * 0.12;
        ball.opacity = ball.life < 1 ? 0.72 + 0.28 * Math.cos(ball.life * 12) : 1;
        ball.label.updateMatrixWorld();
      }
    }

    /** 过期或命中时立即退出射线检测，并释放预留的升级次数。 */
    private remove(ball: PickupBall) {
      ball.label.visible = false;
      ball.slot.pending--;
      this.targets.splice(this.targets.indexOf(ball.label), 1);
    }

    /** 从左右两列、每列上中下三个候选点中选净空最大的一个，把已有光球投影到同一深度后比较。 */
    private place(label: CardTypes.Object3D, camera: CardTypes.PerspectiveCamera) {
      const halfHeight = 8 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const unit = halfHeight * Math.min(camera.aspect, 1);
      label.scale.set(unit * 0.42, unit * 0.42, 1);
      const start = Math.floor(Math.random() * 6);
      let best = -Infinity;
      for (let i = 0; i < 6; i++) {
        const corner = (start + i) % 6;
        const x = (corner % 2 ? 1 : -1) * unit * 0.46;
        const y = (1 - Math.floor(corner / 2)) * halfHeight * 0.5;
        let clearance = Infinity;
        for (const other of this.targets) {
          const v = this.localPosition.copy(other.position).applyMatrix4(camera.matrixWorldInverse);
          if (v.z >= 0) continue;
          const scale = -8 / v.z;
          const gap = Math.hypot(x - v.x * scale, y - v.y * scale) - other.scale.x * scale * 0.5;
          clearance = Math.min(clearance, gap);
        }
        if (clearance > best) {
          best = clearance;
          label.position.set(x, y, -8);
        }
      }
      camera.localToWorld(label.position);
    }

    /** 在场同类光球预留层数，避免多个光球同时拾取后超过上限。 */
    private spawn(camera: CardTypes.PerspectiveCamera, pulseFull: boolean) {
      const pool = this.slots.filter(slot =>
        slot !== this.pulseSlot && slot.level + slot.pending < slot.item.max
      );
      let roll = Math.random() * pool.reduce((sum, slot) => sum + slot.item.weight, 0);
      this.count++;
      const guaranteed = pool.find(slot => !slot.offered && slot.item.guaranteedAt === this.count);
      // 脉冲未满时独立抽取，未抽中或已满时由普通道具分配剩余概率。
      const pulse = !pulseFull && Math.random() < PULSE_PICKUP_CHANCE;
      const slot = guaranteed ?? (pulse ? this.pulseSlot : pool.find(slot => (roll -= slot.item.weight) < 0)!);
      slot.offered = true;
      slot.pending++;
      const ball = this.balls.find(entry => !entry.label.visible)!;
      ball.slot = slot;
      ball.life = this.lifetime;
      ball.hint = slot.item.name + ' · 瞄准光球射击';
      ball.caption = slot.item.name + ' · ' + slot.item.detail + ' · 射击拾取';
      this.place(ball.label, camera);
      ball.baseY = ball.label.position.y;
      ball.label.visible = true;
      this.targets.push(ball.label);
      // 满场时等待空位，实际生成后再开始下一轮计时。
      this.next = 1.5 + Math.random() * 0.5;
    }

    /** 只结算中央射线命中的光球，其他光球继续计时。 */
    collect(target: CardTypes.Object3D) {
      const ball = this.balls[this.labels.indexOf(target)];
      this.remove(ball);
      this.current = ball.slot;
      this.notice = 1.6;
      const slot = this.current;
      if (slot.item.timed) slot.remaining = slot.item.timed.duration;
      else slot.level++;
      return slot.item;
    }

    /** 在各端原有的音效、粒子与状态同步之间结算本次效果。 */
    applyEffect(weapon: WeaponSystem) {
      const effect: PickupEffect = { weapon, level: this.current.level, barriersAdded: 0, fillPulse: false };
      this.current.item.apply(effect);
      return effect;
    }

    get seconds() {
      return Math.ceil(this.burstSlot.remaining);
    }

    get message() {
      const { name, detail } = this.current.item;
      return this.notice > 0 ? name + ' · ' + detail : '';
    }
  }

// pickups/PickupRenderer.ts
  // 各道具提供自己的图标距离函数体，所有图标仍共用一个着色器。
  const badgeIcons = pickupItems.map(({ icon }, index) =>
    index === pickupItems.length - 1 ? icon : `if (mark < ${index + 0.5}) {${icon}
      }`
  ).join('\n    ');
  const badgeFragment = `
    varying vec2 p;
    uniform vec3 tint;
    uniform float mark, clockTime, alpha, focus;

    // 胶囊线段用于绘制箭头、弹药和盾牌。
    float lineDist(vec2 q, vec2 a, vec2 b) {
      vec2 v = b - a;
      return length(q - a - v * clamp(dot(q - a, v) / dot(v,v), 0., 1.));
    }
    float symbolDist(vec2 q) {
      q.x = abs(q.x);
      ${badgeIcons}
    }
    void main() {
      float r = length(p);
      float a = atan(p.y, p.x) + clockTime * .95;
      float pulse = .5 + .5 * sin(clockTime * 4.);
      float edge = .62 + .035 * focus;
      float ring = 1. - smoothstep(.018,.05,abs(r-edge));
      float arc = (1. - smoothstep(.022,.052,abs(r-.83))) * smoothstep(-.3,.1,cos(3.*a));
      float glow = exp(-7.*abs(r-edge));
      float symbol = 1. - smoothstep(.053,.083,symbolDist(p));
      vec3 glass = vec3(.025,.05,.12) + tint * (.2 + .4 * glow + .14 * p.y);
      float shine = 1. - smoothstep(.02,.32,length(p-vec2(-.24,.36)));
      vec3 c = mix(glass,tint,smoothstep(edge-.02,edge,r)) + shine*.25;
      c += ring * .62 + arc * (.28 + focus) + focus * .16;
      c = mix(c,vec3(1.),symbol);
      float opacity = max(1.-smoothstep(edge,edge+.04,r),max(arc,glow*(.55+.3*pulse)));
      gl_FragColor = vec4(c,alpha*opacity*(1.-smoothstep(.91,1.,r)));
    }
  `;

  /** 两端都在战斗画布绘制圆形徽章，碰撞、发光和移动共用同一变换。 */
  class PickupRenderer extends PickupManager {
    private readonly disk: CardTypes.RingGeometry;
    private readonly materials: CardTypes.ShaderMaterial[];
    private readonly local = new THREE.Vector3();
    private prompt = '';

    /** 五个圆盘复用几何体和着色器程序，各自维护颜色、闪烁和高亮。 */
    constructor(scene: CardTypes.Scene) {
      const disk = new THREE.RingGeometry(0, .5, 40);
      const materials = Array.from({ length: 5 }, () => new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, depthTest: false,
        uniforms: {
          tint: { value: new THREE.Color() }, mark: { value: 0 },
          clockTime: { value: 0 }, alpha: { value: 1 }, focus: { value: 0 },
        },
        vertexShader: `
          varying vec2 p;
          void main() {
            p = position.xy * 2.;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
          }
        `,
        fragmentShader: badgeFragment,
      }));
      const labels = materials.map(material => {
        const badge = new THREE.Mesh(disk, material);
        badge.renderOrder = 1000;
        scene.add(badge);
        return badge;
      });
      super(labels);
      this.disk = disk;
      this.materials = materials;
    }

    /** 重开时清除上局的瞄准提示。 */
    override reset() {
      super.reset();
      this.prompt = '';
    }

    /** 准星重叠时优先高亮最近的圆盘，未瞄准时提示最靠近准星的可见光球。 */
    override update(dt: number, camera: CardTypes.PerspectiveCamera, shields: number, weapon: WeaponSystem, debugNoReload: boolean, pulseFull: boolean) {
      super.update(dt, camera, shields, weapon, debugNoReload, pulseFull);
      this.prompt = '';
      let focused = -1;
      let depth = Infinity;
      let nearest = Infinity;
      for (const label of this.targets) {
        const index = this.labels.indexOf(label);
        const ball = this.balls[index];
        const v = this.local.copy(label.position).applyMatrix4(camera.matrixWorldInverse);
        if (v.z >= 0) continue;
        const radius = label.scale.x * .5;
        if (v.x * v.x + v.y * v.y <= radius * radius && -v.z < depth) {
          focused = index;
          depth = -v.z;
        }
        const x = v.x * camera.projectionMatrix.elements[0] / -v.z;
        const y = v.y * camera.projectionMatrix.elements[5] / -v.z;
        const distance = x * x + y * y;
        if (Math.abs(x) < 1 && Math.abs(y) < 1 && distance < nearest) {
          nearest = distance;
          this.prompt = ball.hint;
        }
      }
      if (focused >= 0) this.prompt = this.balls[focused].caption;
      for (let i = 0; i < this.balls.length; i++) {
        const ball = this.balls[i];
        if (!ball.label.visible) continue;
        const u = this.materials[i].uniforms;
        if (ball.life === this.lifetime) {
          u.tint.value.set(ball.slot.item.color);
          u.mark.value = ball.slot.mark;
          u.focus.value = 0;
        }
        u.clockTime.value += dt;
        u.alpha.value = ball.opacity;
        u.focus.value += (Number(i === focused) - u.focus.value) * Math.min(1, dt * 18);
      }
    }

    /** 命中反馈优先，结束后恢复当前瞄准提示。 */
    override get message() {
      return super.message || this.prompt;
    }

    /** 移除所有碰撞圆盘，共用几何体只释放一次。 */
    dispose() {
      for (const ball of this.balls) ball.label.removeFromParent();
      for (const material of this.materials) material.dispose();
      this.disk.dispose();
    }
  }

// WeaponSystem.ts
  /** 激光目标端的初始外半径，渲染与擦边判定共用世界单位。 */
  const BEAM_TIP_RADIUS = 0.018;

  // 一次开火只扣一发子弹，每个目标单独结算伤害和击杀。
  interface Impact {
    enemy: Enemy;
    isKill: boolean;
    isCrit: boolean;
    damage: number;
    shieldHit?: 'absorb' | 'break';
    origin: CardTypes.Vector3;
    point: CardTypes.Vector3;
    visible: boolean;
    screenX: number;
    screenY: number;
  }

  interface ShotOutcome {
    muzzlePos: CardTypes.Vector3;
    impacts: Impact[];
    missPoint?: CardTypes.Vector3;
    pickup?: CardTypes.Object3D;
    sideMisses?: CardTypes.Vector3[];
  }

  interface WeaponLayout {
    x: number;
    y: number;
    z: number;
    scale: number;
  }

  /**
   * 根据相机视口宽高比计算武器挂点。
   * PerspectiveCamera 固定垂直 FOV，竖屏时水平视锥收窄，
   * 需要将枪模按视锥宽度回拉、适度缩放并抬升高度，避免右侧裁切或被底部弹药栏遮挡。
   */
  function computeWeaponLayout(aspect: number, fovDeg: number, out: WeaponLayout): WeaponLayout {
    const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
    const halfTan = Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5));
    const portrait = THREE.MathUtils.clamp((1.25 - safeAspect) / (1.25 - 0.5), 0, 1);
    const t = portrait * portrait * (3 - 2 * portrait);

    const z = THREE.MathUtils.lerp(-0.52, -0.56, t);
    const halfW = -z * halfTan * Math.max(safeAspect, 0.35);

    out.x = Math.min(0.24, halfW * THREE.MathUtils.lerp(0.64, 0.6, t));
    out.y = THREE.MathUtils.lerp(-0.27, -0.178, t);
    out.z = z;
    out.scale = THREE.MathUtils.lerp(1, 0.72, t);
    return out;
  }

  // 自动开火只认准星直击，辅助模式只修正手动射击的擦边弹。
  type FireMode = 'manual' | 'assisted' | 'auto';
  const ASSIST_ANGLE = THREE.MathUtils.degToRad(1.5);
  const CENTER_NDC = new THREE.Vector2(0, 0);

  /**
   * Procedural sci-fi energy weapon attached to the camera,
   * plus center-screen Raycaster shooting, magazine management, recoil, and muzzle flash.
   */
  class WeaponSystem {
    public readonly weaponGroup: CardTypes.Group;

    private readonly camera: CardTypes.PerspectiveCamera;
    private readonly raycaster = new THREE.Raycaster();
    private readonly muzzleAnchor: CardTypes.Object3D;
    private readonly muzzleFlashMesh: CardTypes.Mesh;
    private readonly energyRailMat: CardTypes.MeshStandardMaterial;

    private readonly bodyMat: CardTypes.MeshStandardMaterial;
    private ammo = MAGAZINE_SIZE;
    private maxAmmo = MAGAZINE_SIZE;
    private infiniteAmmo = false;
    private isReloading = false;
    private reloadTimer = 0;
    private readonly reloadDuration = 1.35;

    private fireCooldown = 0;
    private readonly fireInterval = 0.135;
    private triggerHeld = false;

    // Visual recoil & flash state
    private recoilOffset = 0;
    private flashTimer = 0;
    private idleTime = 0;
    private readonly layout: WeaponLayout = { x: 0.24, y: -0.27, z: -0.52, scale: 1 };
    private lastAspect = -1;
    private lastFov = -1;

    // Reusable vectors
    private readonly muzzleWorld = new THREE.Vector3();
    private readonly targetWorld = new THREE.Vector3();
    private readonly assistPoint = new THREE.Vector3();
    private readonly missPoint = new THREE.Vector3();
    private readonly hits: CardTypes.Intersection[] = [];
    private readonly projVec = new THREE.Vector3();

    // 满级齐射可能全部落空，每条光束需要独立的终点。
    private readonly sideEnds = Array.from({
      length: spreadRings[spreadRings.length - 1].reduce((total, count) => total + count, 0),
    }, () => new THREE.Vector3());
    private readonly offsets = this.sideEnds.map(() => new THREE.Vector2());
    private readonly sideAim = new THREE.Vector2();
    private readonly pickupHits: CardTypes.Intersection[] = [];
    private powerBonus = 0;
    private readonly colliderMatrix = new THREE.Matrix4();
    private readonly colliderScale = new THREE.Vector3();

    /** 攻击加成前 100 点每点增粗 1%，之后减半，+300 时达到三倍。 */
    public get beamWidthScale() {
      const bonus = this.powerBonus;
      return 1 + Math.min(bonus, 100) / 100 + Math.min(200, Math.max(0, bonus - 100)) / 200;
    }
    private sideCount = 0;
    public burstActive = false;

    /** 两端界面和命中检测共用总发数，包含始终保留的中心主弹。 */
    public get pelletsPerShot() {
      return 1 + this.sideCount;
    }

    /** 两端直接展示已生效的固定加成。 */
    public get attackBonus() {
      return this.powerBonus;
    }

    /** 接收本局累计的攻击点数。 */
    public setPowerBonus(bonus: number) {
      this.powerBonus = bonus;
    }

    /** 只在升级或重开时计算各圈偏移，相邻圈错开半格。 */
    public setSpread(spread: number) {
      this.sideCount = 0;
      spreadRings[spread].forEach((count, ring) => {
        const radius = Math.tan(THREE.MathUtils.degToRad(4 * (ring + 1)));
        for (let i = 0; i < count; i++) {
          const angle = (i + (ring % 2) * 0.5) * Math.PI * 2 / count;
          this.offsets[this.sideCount++].set(Math.cos(angle) * radius, Math.sin(angle) * radius);
        }
      });
    }

    /** 扩容同时补满，取消最后一发触发的自动换弹。 */
    public expandMagazine(amount: number) {
      this.maxAmmo += amount;
      this.refillMagazine();
    }

    /** 补满当前弹匣，并取消最后一发可能触发的自动换弹。 */
    public refillMagazine() {
      this.ammo = this.maxAmmo;
      this.isReloading = false;
      this.reloadTimer = 0;
    }

    constructor(camera: CardTypes.PerspectiveCamera, private readonly pickupTargets: CardTypes.Object3D[] = []) {
      this.camera = camera;
      this.weaponGroup = new THREE.Group();
      // Positioned at lower-right foreground of camera view
      this.weaponGroup.position.set(0.24, -0.27, -0.52);

      // Build procedural sleek neon jelly pulse emitter
      const bodyMat = this.bodyMat = new THREE.MeshStandardMaterial({
        color: 0x1e1b4b,
        roughness: 0.22,
        metalness: 0.45,
      });
      const accentMat = new THREE.MeshStandardMaterial({
        color: 0x312e81,
        roughness: 0.28,
        metalness: 0.35,
        transparent: true,
        opacity: 0.88,
      });
      this.energyRailMat = new THREE.MeshStandardMaterial({
        color: 0x67e8f9,
        emissive: 0x22d3ee,
        emissiveIntensity: 1.9,
        roughness: 0.15,
      });

      // Rounded capsule receiver chassis (friendlier neon toy-blaster silhouette)
      const chassis = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.26, 6, 12), bodyMat);
      chassis.rotation.x = Math.PI / 2;
      this.weaponGroup.add(chassis);

      // Top translucent glowing jelly core window
      const shroud = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.16, 4, 10), accentMat);
      shroud.rotation.x = Math.PI / 2;
      shroud.position.set(0, 0.048, -0.02);
      this.weaponGroup.add(shroud);

      // Left & right rounded neon plasma rails
      const railGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.31, 8);
      const leftRail = new THREE.Mesh(railGeo, this.energyRailMat);
      leftRail.rotation.x = Math.PI / 2;
      leftRail.position.set(-0.056, 0.01, -0.05);
      this.weaponGroup.add(leftRail);

      const rightRail = new THREE.Mesh(railGeo, this.energyRailMat);
      rightRail.rotation.x = Math.PI / 2;
      rightRail.position.set(0.056, 0.01, -0.05);
      this.weaponGroup.add(rightRail);

      // Glowing jelly barrel emitter ring
      const barrelRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.046, 0.011, 10, 24),
        this.energyRailMat
      );
      barrelRing.position.set(0, 0.01, -0.22);
      this.weaponGroup.add(barrelRing);

      // Muzzle anchor
      this.muzzleAnchor = new THREE.Object3D();
      this.muzzleAnchor.position.set(0, 0.01, -0.25);
      this.weaponGroup.add(this.muzzleAnchor);

      // Muzzle flash glowing bubble star
      const flashMat = new THREE.MeshBasicMaterial({
        color: 0x67e8f9,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.muzzleFlashMesh = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), flashMat);
      this.muzzleFlashMesh.position.set(0, 0.01, -0.26);
      this.weaponGroup.add(this.muzzleFlashMesh);

      this.camera.add(this.weaponGroup);
      this.updateLayout();
    }

    /** 视口比例变化时同步武器挂点，保证竖屏与横屏都能完整展示枪身。 */
    public updateLayout(): void {
      const aspect = this.camera.aspect;
      const fov = this.camera.fov;
      if (aspect === this.lastAspect && fov === this.lastFov) return;
      this.lastAspect = aspect;
      this.lastFov = fov;
      computeWeaponLayout(aspect, fov, this.layout);
      this.applyWeaponPose(0, 0, 0);
    }

    public getAmmo(): number {
      return this.ammo;
    }

    public getMaxAmmo(): number {
      return this.maxAmmo;
    }

    public getIsReloading(): boolean {
      return this.isReloading;
    }

    public getReloadProgress(): number {
      return this.isReloading ? Math.min(1, 1 - this.reloadTimer / this.reloadDuration) : 0;
    }

    public setInfiniteAmmo(enabled: boolean): void {
      this.infiniteAmmo = enabled;
      if (enabled) this.refillMagazine();
    }

    public setTriggerHeld(held: boolean): void {
      this.triggerHeld = held;
    }

    public startReload(): boolean {
      if (this.infiniteAmmo || this.isReloading || this.ammo >= this.maxAmmo) return false;
      this.isReloading = true;
      this.reloadTimer = this.reloadDuration;
      return true;
    }

    /** 开局装备脉冲步枪和已解锁涂装，局内强化独立计算。 */
    public reset(color: number): void {
      this.setPowerBonus(0);
      this.setSpread(0);
      this.burstActive = false;
      this.maxAmmo = MAGAZINE_SIZE;
      this.bodyMat.color.setHex(color);
      this.ammo = this.maxAmmo;
      this.isReloading = false;
      this.reloadTimer = 0;
      this.fireCooldown = 0;
      this.triggerHeld = false;
      this.recoilOffset = 0;
      this.flashTimer = 0;
      this.applyWeaponPose(0, 0, 0);
    }

    public update(
      dt: number,
      enemyManager: EnemyManager,
      settings: { aimAssist: boolean; autoFire: boolean; levels: Levels }
    ): { shot: ShotOutcome | null; reloadStarted: boolean; reloadCompleted: boolean } {
      this.idleTime += dt;
      this.fireCooldown = Math.max(0, this.fireCooldown - dt);

      let reloadStarted = false;
      let reloadCompleted = false;

      if (this.isReloading) {
        this.reloadTimer -= dt;
        if (this.reloadTimer <= 0) {
          this.isReloading = false;
          this.reloadTimer = 0;
          this.ammo = this.maxAmmo;
          reloadCompleted = true;
        }
      }

      // 手动输入优先，所有开火方式共用弹匣、换弹和射速限制。
      let shot: ShotOutcome | null = null;
      if (this.triggerHeld || settings.autoFire) {
        const mode = this.triggerHeld ? (settings.aimAssist ? 'assisted' : 'manual') : 'auto';
        ({ shot, reloadStarted } = this.tryFireOnce(enemyManager, mode, settings.levels));
      }

      // Update weapon animation (sway, recoil kickback, reload tilt)
      this.updateLayout();
      this.recoilOffset = THREE.MathUtils.lerp(this.recoilOffset, 0, Math.min(1, dt * 16));
      const swayX = Math.sin(this.idleTime * 1.8) * 0.005;
      const swayY = Math.cos(this.idleTime * 3.6) * 0.004;

      const reloadTilt = this.isReloading
        ? Math.sin(this.getReloadProgress() * Math.PI) * 0.45
        : 0;

      this.applyWeaponPose(swayX, swayY, reloadTilt);

      // Muzzle flash fade
      const flashMat = this.muzzleFlashMesh.material as CardTypes.MeshBasicMaterial;
      if (this.flashTimer > 0) {
        this.flashTimer -= dt;
        const p = Math.max(0, this.flashTimer / 0.06);
        flashMat.opacity = p * 0.95;
        this.muzzleFlashMesh.scale.setScalar(0.7 + p * 0.9);
        this.muzzleFlashMesh.rotation.z += dt * 35;
      } else {
        flashMat.opacity = 0;
      }

      // 无限火力期间枪身显示橙色能量。
      if (this.burstActive) {
        this.energyRailMat.emissive.setHex(0xff8800);
        this.energyRailMat.emissiveIntensity = 2;
      } else if (this.isReloading) {
        this.energyRailMat.emissive.setHex(0xc084fc);
        this.energyRailMat.emissiveIntensity = 1.3 + Math.sin(this.idleTime * 16) * 0.7;
      } else if (this.ammo <= this.maxAmmo * 0.2) {
        this.energyRailMat.emissive.setHex(0xf472b6);
        this.energyRailMat.emissiveIntensity = 1.65;
      } else {
        this.energyRailMat.emissive.setHex(0x22d3ee);
        this.energyRailMat.emissiveIntensity = 1.9;
      }

      return { shot, reloadStarted, reloadCompleted };
    }

    /** 点射、长按和自动射击共用的单次开火入口。 */
    public tryFireOnce(enemyManager: EnemyManager, mode: FireMode, levels: Levels): {
      shot: ShotOutcome | null;
      reloadStarted: boolean;
    } {
      if (this.isReloading || this.fireCooldown > 0) {
        return { shot: null, reloadStarted: false };
      }
      if (!this.infiniteAmmo && this.ammo <= 0) {
        const reloadStarted = this.startReload();
        return { shot: null, reloadStarted };
      }

      const shot = this.executeShot(enemyManager, mode, levels);
      let reloadStarted = false;
      if (!this.infiniteAmmo && this.ammo === 0) {
        reloadStarted = this.startReload();
      }
      return { shot, reloadStarted };
    }

    public dispose(): void {
      this.camera.remove(this.weaponGroup);
      this.weaponGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
    }

    /** 让枪管轴线投影穿过准星，视觉姿态不参与命中射线计算。 */
    private applyWeaponPose(swayX: number, swayY: number, reloadTilt: number): void {
      const { x, y, z, scale } = this.layout;
      const group = this.weaponGroup;
      const axisHeight = this.muzzleAnchor.position.y * scale;
      const axisX = x + swayX * scale;
      const axisY = y + swayY * scale + axisHeight;

      // 以相机前方 2.6 个单位为视觉汇聚点，保持右下角持枪透视，避免随目标距离跳动。
      const depth = 2.6 + z;
      const yaw = Math.atan2(axisX, depth);
      const pitch = Math.atan2(-axisY, Math.hypot(axisX, depth));
      group.rotation.set(pitch - reloadTilt * 0.8, yaw, reloadTilt * 0.35, 'YXZ');
      group.scale.setScalar(scale);

      // 枪管中心略高于模型原点。绕枪管中心摆动，并沿局部 Z 轴后坐，避免开火时枪口上挑。
      group.position.set(axisX, axisY - reloadTilt * 0.12 * scale, z);
      group.translateY(-axisHeight);
      group.translateZ(this.recoilOffset * scale);
    }

    /** 只在本次射线检测中扩展怪物碰撞球，随后恢复原尺寸供暴击判定使用。 */
    private intersectEnemies(targets: CardTypes.Mesh[]): void {
      const extra = BEAM_TIP_RADIUS * (this.beamWidthScale - 1);
      if (!extra) {
        this.raycaster.intersectObjects(targets, false, this.hits);
        return;
      }
      for (const target of targets) {
        const world = target.matrixWorld;
        this.colliderMatrix.copy(world);
        // 按世界半径增加相同的擦边宽度，避免大型怪物获得额外倍率。
        world.scale(this.colliderScale.setScalar(1 + extra / world.getMaxScaleOnAxis()));
        target.raycast(this.raycaster, this.hits);
        world.copy(this.colliderMatrix);
      }
      // 逐个检测后恢复从近到远的顺序，保证前排遮挡和穿透顺序不变。
      this.hits.sort((a, b) => a.distance - b.distance);
    }

    /** 找到与准星角距最小的目标边缘，只向内修正少许，保持摄像头朝向不变。 */
    private assistRay(targets: CardTypes.Mesh[]): void {
      const ray = this.raycaster.ray;
      let bestGap = ASSIST_ANGLE;
      let selected = false;
      for (const target of targets) {
        const center = this.projVec.setFromMatrixPosition(target.matrixWorld);
        const offset = this.targetWorld.subVectors(center, ray.origin);
        const depth = offset.dot(ray.direction);
        if (depth <= 0) continue;

        // 单位球的世界半径已包含出场缩放。以轮廓为基准，远近目标都有相同的角度容差。
        const radius = target.matrixWorld.getMaxScaleOnAxis();
        const gap = offset.angleTo(ray.direction) - Math.asin(radius / offset.length());
        if (gap >= bestGap) continue;
        bestGap = gap;
        selected = true;
        ray.at(depth, this.assistPoint).sub(center).setLength(radius * 0.88).add(center);
      }
      if (!selected) return;

      // 按修正后的方向重新检测所有目标，避免穿透前方怪物。
      ray.lookAt(this.assistPoint);
      this.intersectEnemies(targets);
    }

    /** 确认目标后再扣弹，自动瞄准落空时不产生后坐力或开火冷却。 */
    private executeShot(enemyManager: EnemyManager, mode: FireMode, levels: Levels): ShotOutcome | null {
      this.camera.updateMatrixWorld(true);
      this.raycaster.setFromCamera(CENTER_NDC, this.camera);
      const targets = enemyManager.getRaycastTargets();
      this.hits.length = 0;
      this.intersectEnemies(targets);
      // 道具光球绘制在最前层，准星直接命中时优先拾取，辅助瞄准不吸附道具。
      this.pickupHits.length = 0;
      // 仅中央射线检测在场光球，按交点距离只拾取最近的一个。
      if (this.pickupTargets.length) this.raycaster.intersectObjects(this.pickupTargets, false, this.pickupHits);
      const pickup = this.pickupHits[0];
      if (mode === 'auto' && !this.hits.length && !pickup) return null;
      const assisted = mode === 'assisted' && !this.hits.length;
      if (assisted) this.assistRay(targets);

      if (!this.infiniteAmmo) this.ammo--;
      this.fireCooldown = this.fireInterval / (1 + levels.haste * 0.25);
      this.recoilOffset = 0.065;
      this.flashTimer = 0.06;
      this.muzzleAnchor.getWorldPosition(this.muzzleWorld);

      const muzzlePos = this.muzzleWorld.clone();
      if (pickup) return { muzzlePos, impacts: [], pickup: pickup.object, missPoint: pickup.point };
      const impacts: Impact[] = [];
      const ray = this.raycaster.ray;
      const base = 24 * (1 + 0.3 * levels.power) + this.powerBonus;
      const struck = new Set<Enemy>();
      let firstHitPoint: CardTypes.Vector3 | null = null;

      // 只有首个直击目标可触发暴击；穿透开启时可继续命中后方目标。
      for (const hit of this.hits) {
        const enemy = enemyManager.getEnemyById(hit.object.userData.enemyId);
        if (!enemy || struck.has(enemy)) continue;
        const collider = hit.object.matrixWorld;
        const crit = !assisted && !struck.size &&
          ray.distanceToPoint(this.projVec.setFromMatrixPosition(collider)) < collider.getMaxScaleOnAxis() * 0.45;
        const multiplier = crit ? (enemy.weak ? 2.5 : 1.45) : 1;
        const damage = Math.round(base * multiplier + Math.random() * 4 - 2);
        impacts.push(this.hit(enemy, muzzlePos, hit.point, damage, crit, levels.frost > 0));
        if (!firstHitPoint) firstHitPoint = hit.point;
        struck.add(enemy);
        if (struck.size >= 1 + levels.pierce) break;
      }

      // 外围弹道独立结算半伤。主弹落空时仍保留侧弹命中。
      if (this.sideCount) {
        const missPoint = firstHitPoint ? undefined : ray.at(32, this.missPoint);
        const sideMisses: CardTypes.Vector3[] = [];
        // 每枪整体随机旋转一次，按当前视场和宽高比投影到准星周围。
        const rotation = Math.random() * Math.PI * 2;
        const scale = 1 / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
        const cos = Math.cos(rotation) * scale;
        const sin = Math.sin(rotation) * scale;
        for (let i = 0; i < this.sideCount; i++) {
          const { x, y } = this.offsets[i];
          this.sideAim.set((x * cos - y * sin) / this.camera.aspect, x * sin + y * cos);
          this.raycaster.setFromCamera(this.sideAim, this.camera);
          this.hits.length = 0;
          this.intersectEnemies(targets);
          const hit = this.hits[0];
          const enemy = hit && enemyManager.getEnemyById(hit.object.userData.enemyId);
          // 同轮前一颗子弹可能已经击杀该目标。
          if (enemy?.targetable) {
            impacts.push(this.hit(enemy, muzzlePos, hit.point, Math.round(base / 2)));
          } else sideMisses.push(ray.at(32, this.sideEnds[sideMisses.length]));
        }
        return { muzzlePos, impacts, missPoint, sideMisses };
      }

      if (!firstHitPoint) return { muzzlePos, impacts, missPoint: ray.at(32, this.missPoint) };

      // 分裂弹先寻找准星周围 25° 内的目标，闪电再从主命中点逐跳寻找最近目标。
      // 同一发的所有分支共享命中记录，避免破盾后同一发再次伤害本体。
      if (levels.split || levels.chain) {
        const candidates = enemyManager.getEnemies().filter(e => e.targetable && !struck.has(e));
        if (levels.split) {
          const angle = (e: Enemy) => e.root.position.angleTo(this.raycaster.ray.direction);
          const nearby = candidates.filter(e => angle(e) <= THREE.MathUtils.degToRad(25));
          nearby.sort((a, b) => angle(a) - angle(b));
          for (const enemy of nearby.slice(0, 2)) {
            const point = enemy.root.position.clone();
            impacts.push(this.hit(enemy, muzzlePos, point, Math.round(base / 2), false, levels.frost > 0));
            struck.add(enemy);
          }
        }
        if (levels.chain) {
          let from = firstHitPoint;
          for (let jump = 0; jump < 2; jump++) {
            let nearest: Enemy | undefined;
            let range = 10;
            for (const enemy of candidates) {
              if (struck.has(enemy)) continue;
              const distance = enemy.root.position.distanceTo(from);
              if (distance > range) continue;
              nearest = enemy;
              range = distance;
            }
            if (!nearest) break;
            const point = nearest.root.position.clone();
            impacts.push(this.hit(nearest, from, point, 18));
            struck.add(nearest);
            from = point;
          }
        }
      }
      return { muzzlePos, impacts };
    }

    /** 出生秒杀优先于精英减伤，盾灵破盾后承受原有的 80 点本体伤害。 */
    private pulseDamage(enemy: Enemy): number {
      if (enemy.state === 'spawning') return enemy.health;
      if (enemy.role === 'lord') return enemy.maxHealth * 0.3;
      if (enemy.role === 'elite') return enemy.maxHealth * 0.5;
      if (enemy.role === 'core' || enemy.shield > 0) return 80;
      return enemy.health;
    }

    /** 360° 脉冲命中所有可攻击目标，镜头视野只影响伤害数字的显示。 */
    public pulse(enemies: readonly Enemy[]): Impact[] {
      this.camera.updateMatrixWorld(true);
      const impacts: Impact[] = [];
      for (const enemy of enemies) {
        if (!enemy.pulseTargetable) continue;
        const point = enemy.root.position.clone();
        impacts.push(this.hit(enemy, this.camera.position, point, this.pulseDamage(enemy), false, false, true));
      }
      return impacts;
    }

    /** 仅普通武器伤害受护盾吸收上限限制，飘字使用击退前的世界坐标。 */
    private hit(
      enemy: Enemy, origin: CardTypes.Vector3, point: CardTypes.Vector3,
      amount: number, isCrit = false, frost = false, pulse = false
    ): Impact {
      const shield = enemy.shield;
      const damage = !pulse && shield > 0 ? Math.min(shield, amount) : amount;
      // 主弹和穿透沿实际射线击退，分裂弹及脉冲沿玩家到目标的方向推开。
      const direction = this.targetWorld.copy(point).normalize();
      const isKill = enemy.takeDamage(damage, direction, pulse);
      if (frost && !isKill) enemy.frozenFor = 0.6;
      const screen = this.projVec.copy(point).project(this.camera);
      return {
        enemy, origin, point, isCrit, isKill, damage,
        shieldHit: shield > 0 ? (enemy.shield > 0 ? 'absorb' : 'break') : undefined,
        visible: Math.abs(screen.z) <= 1 && Math.abs(screen.x) <= 1 && Math.abs(screen.y) <= 1,
        screenX: (screen.x * 0.5 + 0.5) * 100,
        screenY: (-screen.y * 0.5 + 0.5) * 100,
      };
    }
  }

// RadarSystem.ts
  const RADAR_MAX_RANGE = 22;
  // 提前一秒显示红色警报，相距不足 20° 的箭头只保留最紧急的一支。
  const WARNING_SECONDS = 1;
  const MIN_SEPARATION = THREE.MathUtils.degToRad(20);

  /**
   * Computes 360° top-down radar blips (yaw-stabilized) and screen-edge red danger indicators
   * for off-screen enemies. Uses reusable vectors to avoid GC pressure.
   */
  class RadarSystem {
    private readonly camForward = new THREE.Vector3();
    private readonly camRight = new THREE.Vector3();
    private readonly invCamQuat = new THREE.Quaternion();
    private readonly localPos = new THREE.Vector3();
    private readonly projected = new THREE.Vector3();

    public compute(
      camera: CardTypes.PerspectiveCamera,
      enemies: readonly Enemy[]
    ): { blips: RadarBlip[]; indicators: EdgeIndicator[] } {
      const blips: RadarBlip[] = [];
      const candidates: EdgeIndicator[] = [];

      // Horizontal forward vector (projected onto XZ plane so tilting phone doesn't flip radar)
      this.camForward.set(0, 0, -1).applyQuaternion(camera.quaternion);
      this.camForward.y = 0;
      if (this.camForward.lengthSq() < 1e-4) {
        this.camForward.set(0, 0, -1);
      } else {
        this.camForward.normalize();
      }
      // Right vector in XZ plane: forward x UP(0,1,0) = (-fz, 0, fx)
      this.camRight.set(-this.camForward.z, 0, this.camForward.x);

      this.invCamQuat.copy(camera.quaternion).invert();

      for (let i = 0; i < enemies.length; i++) {
        const enemy = enemies[i];
        if (!enemy.isAlive()) continue;
        // 巨型裂隙预警只显示主体方向，出场完成后再分别标出双核。
        if (enemy.role === 'core' && enemy.state === 'spawning') continue;

        const pos = enemy.root.position;
        const dist = pos.length();
        const secondsToAttack = enemy.secondsToAttack(dist);
        const urgent = secondsToAttack <= WARNING_SECONDS;

        // 1. Radar blip (yaw-stabilized top-down)
        const relRight = pos.x * this.camRight.x + pos.z * this.camRight.z;
        const relForward = pos.x * this.camForward.x + pos.z * this.camForward.z;

        let rx = relRight / RADAR_MAX_RANGE;
        let ry = -relForward / RADAR_MAX_RANGE; // -1 is top (front of player)
        const mag = Math.hypot(rx, ry);
        if (mag > 0.94) {
          rx = (rx / mag) * 0.94;
          ry = (ry / mag) * 0.94;
        }

        blips.push({
          id: enemy.id,
          type: enemy.role === 'normal' ? enemy.skin : enemy.role,
          x: rx,
          y: ry,
          distance: dist,
          urgent,
        });

        // 2. Screen-edge danger indicator for enemies outside camera FOV
        this.localPos.copy(pos).applyQuaternion(this.invCamQuat);
        this.projected.copy(pos).project(camera);

        const isBehind = this.localPos.z >= 0;
        const isOffscreen =
          isBehind || Math.abs(this.projected.x) > 1 || Math.abs(this.projected.y) > 1;

        if (isOffscreen) {
          // 身后目标指向下方或左右后方，避免把正后方稍高的怪物误报为正上方。
          const angle = Math.atan2(this.localPos.x, isBehind ? -this.localPos.z : this.localPos.y);
          candidates.push({
            id: enemy.id,
            angle,
            urgent,
            secondsToAttack,
            intensity: THREE.MathUtils.clamp(1 - (secondsToAttack - WARNING_SECONDS) / 6, 0.4, 1),
            distance: dist,
          });
        }
      }

      // 用余弦比较方向，跨越 -π / π 时也能合并背后的相邻箭头。
      candidates.sort((a, b) => a.secondsToAttack - b.secondsToAttack || a.distance - b.distance);
      const indicators: EdgeIndicator[] = [];
      for (const candidate of candidates) {
        const overlaps = indicators.some(
          (other) => Math.cos(candidate.angle - other.angle) > Math.cos(MIN_SEPARATION)
        );
        if (!overlaps) indicators.push(candidate);
        if (indicators.length === 6) break;
      }

      return { blips, indicators };
    }
  }
  return { EnemyManager, PickupRenderer, WeaponSystem, ParticleSystem, RadarSystem, emptyLevels, disposeBugArmor }
}
