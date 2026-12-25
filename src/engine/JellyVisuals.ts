import * as THREE from 'three';

/**
 * 霓虹果冻灵体（Neon Jelly Spirits）配色方案（对应 docs/art-direction-neon-jelly.md）。
 * 所有色彩集中管理，确保普通怪、护甲怪、突袭怪与 Boss 在实景 AR 背景下高辨识度区分。
 */
export const JELLY_PALETTE = {
  // 普通怪 · 果冻小幽灵（青蓝/薄荷）
  wispBody: 0x22d3ee,
  wispRim: 0x67e8f9,
  wispAccent: 0xa78bfa,
  wispCore: 0xcffafe,

  // 护甲怪 · 棱镜盾灵（粉紫）
  shieldBody: 0xf472b6,
  shieldRim: 0xf9a8d4,
  shieldAccent: 0xc084fc,
  shieldCore: 0xfce7f3,

  // 突袭怪 · 独眼电球（暖橙/电黄）
  sparkBody: 0xfb923c,
  sparkRim: 0xfacc15,
  sparkAccent: 0xf97316,
  sparkCore: 0xfef08a,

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

  void main() {
    vec3 p = position;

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

export interface JellyMaterialOptions {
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
function createZigzagArcGeometry(): THREE.BufferGeometry {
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

/**
 * 跨所有果冻灵体共享的基础几何体与模板 ShaderMaterial，避免反复编译着色器与创建缓冲。
 */
export class SharedJellyAssets {
  public readonly unitSphere = new THREE.SphereGeometry(1, 20, 16);
  public readonly coreSphere = new THREE.SphereGeometry(0.28, 12, 10);
  public readonly eyeSclera = new THREE.SphereGeometry(0.16, 12, 10);
  public readonly eyePupil = new THREE.SphereGeometry(0.088, 10, 8);
  public readonly eyeHighlight = new THREE.SphereGeometry(0.036, 8, 6);
  public readonly sparkRing = new THREE.TorusGeometry(0.22, 0.026, 6, 20);
  public readonly zigzagArc = createZigzagArcGeometry();
  public readonly haloRing = new THREE.TorusGeometry(0.84, 0.028, 8, 32);
  public readonly eliteRing = new THREE.TorusGeometry(1.12, 0.038, 8, 36);
  public readonly hitSphere = new THREE.SphereGeometry(1, 10, 10);

  // 基础材质模板：实例通过 clone() 复用同一份已编译 WebGLProgram，同时独立控制 uniforms
  public readonly jellyTemplate: THREE.ShaderMaterial;
  public readonly bubbleTemplate: THREE.ShaderMaterial;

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

  public createJellyMaterial(opts: JellyMaterialOptions): THREE.ShaderMaterial {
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
    this.unitSphere.dispose();
    this.coreSphere.dispose();
    this.eyeSclera.dispose();
    this.eyePupil.dispose();
    this.eyeHighlight.dispose();
    this.sparkRing.dispose();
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

export function getSharedJellyAssets(): SharedJellyAssets {
  if (!sharedAssets) {
    sharedAssets = new SharedJellyAssets();
  }
  return sharedAssets;
}

export function disposeSharedJellyAssets(): void {
  if (sharedAssets) {
    sharedAssets.dispose();
    sharedAssets = null;
  }
}

/** 构造一只可爱的发光大眼睛（白色眼白 + 深色瞳孔 + 高光点），用于盯人与眨眼动画。 */
export function buildJellyEye(scale = 1, pupilMatOverride?: THREE.Material): THREE.Group {
  const assets = getSharedJellyAssets();
  const eye = new THREE.Group();

  const sclera = new THREE.Mesh(assets.eyeSclera, assets.scleraMat);
  sclera.scale.set(1, 1.08, 0.56);
  sclera.renderOrder = 2;
  eye.add(sclera);

  const pupil = new THREE.Mesh(assets.eyePupil, pupilMatOverride ?? assets.pupilMat);
  pupil.position.set(0, -0.01, 0.068);
  pupil.scale.set(1, 1.05, 0.62);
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
export function jellyPopScale(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const eased = 1 - Math.pow(1 - t, 3);
  return eased + Math.sin(t * Math.PI) * Math.pow(t, 0.62) * 0.24;
}
