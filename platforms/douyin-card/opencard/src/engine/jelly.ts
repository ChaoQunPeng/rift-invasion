// 由 scripts/sync-card-engine.mjs 同步，修改源文件 src/engine/JellyVisuals.ts。
import type { ScopedThreejs } from '@open-dy/threejs'
declare namespace CardTypes {
  type BufferGeometry = InstanceType<ScopedThreejs['BufferGeometry']>
  type Group = InstanceType<ScopedThreejs['Group']>
  type Material = InstanceType<ScopedThreejs['Material']>
  type ShaderMaterial = InstanceType<ScopedThreejs['ShaderMaterial']>
}

/** 几何体、着色器只在本张推广卡画布内共享。 */
export function createJellyGallery(THREE: ScopedThreejs) {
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
  return { buildJellyFamily, disposeSharedJellyAssets }
}
