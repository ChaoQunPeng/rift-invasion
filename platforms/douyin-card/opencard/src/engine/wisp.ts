import { createScopedThreejs, type MiniappCanvas, type MiniappRuntimeApi } from '@open-dy/threejs'

export interface CanvasInfo { node: MiniappCanvas; width: number; height: number; left: number; top: number }

// 《异界入侵》JellyVisuals 的果冻表面和裙摆动画，保留原始 GLSL。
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
// 画布各自持有 Three 实例，避免卡面与落地页共享图形资源。
export function mountWisp(api: MiniappRuntimeApi, info: CanvasInfo) {
  const { node, width, height, left, top } = info
  const THREE = createScopedThreejs(node, { api, displaySize: { width, height, left, top } })
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(THREE.pixelRatio, 2))
  renderer.setSize(width, height, false)
  renderer.setClearColor(0x09132b)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 20)
  camera.position.z = 2.9 * Math.max(1, height / width)
  const ghost = new THREE.Group()
  scene.add(ghost)
  const skin = new THREE.ShaderMaterial({

      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uPhase: { value: 0 },
        uSkirtWave: { value: 1 },
        uWobbleAmp: { value: 1 },
        uWobbleFreq: { value: 6.5 },
        uColor: { value: new THREE.Color(0x22d3ee) },
        uRimColor: { value: new THREE.Color(0x67e8f9) },
        uAccentColor: { value: new THREE.Color(0xa78bfa) },
        uOpacity: { value: 0.76 },
        uFlash: { value: 0 },
        uFrozen: { value: 0 },
        uWeak: { value: 0 },
      },
      vertexShader: JELLY_VERTEX_SHADER,
      fragmentShader: JELLY_FRAGMENT_SHADER,

  })
  // 原作 eye 的核心、半透明躯体、左右眼及光环。
  const sphere = new THREE.SphereGeometry(1, 24, 18)
  const ring = new THREE.TorusGeometry(0.437, 0.015, 8, 40)
  const light = new THREE.MeshBasicMaterial({ color: 0xffffff })
  const dark = new THREE.MeshBasicMaterial({ color: 0x101730 })
  const glow = new THREE.MeshBasicMaterial({ color: 0xcffafe })
  const body = new THREE.Mesh(sphere, skin)
  body.scale.set(0.58, 0.64, 0.56)
  ghost.add(body)
  const core = new THREE.Mesh(sphere, glow)
  core.scale.setScalar(0.246)
  core.position.y = 0.04
  ghost.add(core)
  for (const side of [-1, 1]) {
    const eye = new THREE.Group()
    eye.position.set(side * 0.2, 0.12, 0.47)
    eye.rotation.y = side * 0.18
    eye.scale.setScalar(0.92)
    const white = new THREE.Mesh(sphere, light)
    white.scale.set(0.16, 0.173, 0.09)
    const pupil = new THREE.Mesh(sphere, dark)
    pupil.position.set(0, -0.01, 0.068)
    pupil.scale.set(0.088, 0.092, 0.055)
    const dot = new THREE.Mesh(sphere, light)
    dot.scale.setScalar(0.036)
    dot.position.set(0.04, 0.048, 0.112)
    eye.add(white, pupil, dot)
    ghost.add(eye)
  }
  const halo = new THREE.Mesh(ring, glow)
  halo.position.y = 0.72
  halo.rotation.x = 1.4
  ghost.add(halo)
  let elapsed = 0
  let previous = 0
  let pulse = 0
  let purple = false
  // 动画只更新场景，切后台回来时限制时间步长。
  function frame(now: number) {
    const dt = Math.min((now - previous) / 1000, 0.05)
    previous = now
    elapsed += dt
    pulse = Math.max(0, pulse - dt * 2)
    skin.uniforms.uTime.value = elapsed
    skin.uniforms.uFlash.value = Math.max(0, pulse - 0.76) * 2
    ghost.position.y = Math.sin(elapsed * 2) * 0.09
    ghost.rotation.y = Math.sin(elapsed * 1.3) * 0.52
    ghost.rotation.z = Math.sin(elapsed * 1.8) * 0.09
    ghost.scale.setScalar(1 + Math.sin(pulse * Math.PI * 2) * pulse * 0.19)
    renderer.render(scene, camera)
  }
  frame(0)
  renderer.setAnimationLoop(frame)
  return {
    // 每次点按切换色相并触发一次回弹。
    tap() {
      purple = !purple
      skin.uniforms.uColor.value.setHex(purple ? 0xe879f9 : 0x22d3ee)
      skin.uniforms.uRimColor.value.setHex(purple ? 0xffb4de : 0x67e8f9)
      pulse = 1
    },
    // 释放当前画布上的共享资源和渲染循环。
    dispose() {
      renderer.setAnimationLoop(null)
      sphere.dispose()
      ring.dispose()
      skin.dispose()
      light.dispose()
      dark.dispose()
      glow.dispose()
      renderer.dispose()
      THREE.dispose()
    },
  }
}
