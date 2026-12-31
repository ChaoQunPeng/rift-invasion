import type { ScopedThreejs, ThreeScene } from '@open-dy/threejs'

/** 星空固定在世界坐标中，全部位于战场之外，不加入射击和雷达的目标列表。 */
export function createStarfield(THREE: ScopedThreejs, scene: ThreeScene) {
  const sky = new THREE.Group()
  const time = { value: 0 }
  // 在球面顶点计算斜向星云带，片元只插值颜色，避免全屏逐像素计算噪声。
  const dome = new THREE.Mesh(new THREE.SphereGeometry(108, 80, 48), new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec3 tint;
      void main() {
        vec3 d = normalize(position);
        float h = d.y + 0.38*d.x - 0.16*d.z + 0.09*sin(6.0*d.x + d.z);
        float mist = 0.55 + 0.22*sin(12.0*d.z + 7.0*d.y) + 0.18*sin(17.0*d.x - 9.0*d.y);
        vec3 cloud = mix(vec3(0.09,0.35,0.52), vec3(0.44,0.13,0.62), 0.5+0.5*d.x);
        tint = mix(vec3(0.018,0.026,0.09), vec3(0.075,0.056,0.20), 0.5+0.5*d.y);
        tint += cloud * mist * (0.45*exp(-6.0*h*h) + 0.23*exp(-65.0*h*h));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
      }`,
    fragmentShader: `
      varying vec3 tint;
      void main() { gl_FragColor = vec4(tint,1.0); }`,
  }))
  // 均匀铺满球面，所有星点共用一张平面和一次实例绘制，闪烁由顶点着色器驱动。
  const stars = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    uniforms: { clock: time },
    vertexShader: `
      uniform float clock;
      varying vec2 offset;
      varying vec3 tint;
      void main() {
        vec3 center = instanceMatrix[3].xyz;
        float phase = dot(center, vec3(1.7,3.9,2.1));
        tint = mix(vec3(0.48,0.83,1.0),vec3(1.0,0.75,0.96),0.5+0.5*cos(phase));
        tint *= 0.82 + 0.18*sin(clock*1.65+phase);
        offset = uv - 0.5;
        vec4 eye = modelViewMatrix * vec4(center,1.0);
        eye.xy += position.xy * instanceMatrix[0].x;
        gl_Position = projectionMatrix * eye;
      }`,
    fragmentShader: `
      varying vec2 offset;
      varying vec3 tint;
      void main() {
        if (dot(offset,offset)>0.25) discard;
        gl_FragColor = vec4(tint,1.0);
      }`,
  }), 1600)
  const point = new THREE.Object3D()
  for (let i = 0; i < stars.count; i++) {
    const y = 2 * Math.random() - 1
    const r = Math.sqrt(1 - y * y)
    const angle = Math.random() * Math.PI * 2
    point.position.set(r * Math.cos(angle), y, r * Math.sin(angle)).multiplyScalar(94)
    point.scale.setScalar(0.12 + 0.26 * Math.pow(Math.random(), 4))
    point.updateMatrix()
    stars.setMatrixAt(i, point.matrix)
  }
  stars.frustumCulled = false

  // 用局部法线模拟侧逆光与大气边缘，避免开火闪光照亮整颗行星。
  const planet = new THREE.Mesh(new THREE.SphereGeometry(7, 40, 24), new THREE.ShaderMaterial({
    vertexShader: `
      varying vec3 n;
      void main() {
        n = normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
      }`,
    fragmentShader: `
      varying vec3 n;
      void main() {
        vec3 v = normalize(n);
        float light = smoothstep(-0.18,0.98,dot(v,vec3(-0.82,0.54,-0.18)));
        float bands = 0.9 + 0.06*sin(28.0*v.y + 4.0*v.x) + 0.04*sin(63.0*v.y);
        vec3 color = mix(vec3(0.065,0.05,0.17),vec3(0.45,0.33,0.77)*bands,light);
        color += vec3(0.21,0.53,0.69)*pow(1.0-abs(v.z),3.0);
        gl_FragColor = vec4(color,1.0);
      }`,
  }))
  planet.position.set(10, 16, -66)
  planet.lookAt(0, 0, 0)
  const ring = new THREE.Mesh(new THREE.RingGeometry(9, 12, 72), new THREE.MeshBasicMaterial({
    color: 0xb3a4ff, side: THREE.DoubleSide, transparent: true, opacity: 0.42, depthWrite: false,
  }))
  ring.rotation.set(1.31, 0, 0.34, 'ZXY')
  planet.add(ring)

  // 一条渐隐光尾循环使用，每次穿越后换到新的方位。
  const meteor = new THREE.Mesh(new THREE.PlaneGeometry(9, 0.22), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { fade: { value: 0 } },
    vertexShader: `
      varying vec2 coord;
      void main() {
        coord = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
      }`,
    fragmentShader: `
      uniform float fade;
      varying vec2 coord;
      void main() {
        gl_FragColor = vec4(0.68,0.89,1.0,fade*coord.x*coord.x*(1.0-abs(coord.y*2.0-1.0)));
      }`,
  }))
  const orbit = new THREE.Group()
  meteor.rotation.z = -0.45
  orbit.add(meteor)
  sky.add(dome, stars, planet, orbit)
  scene.add(sky)

  return {
    // 复用战斗时钟，切后台或暂停时星空也停在原位。
    update(dt: number) {
      time.value += dt
      const t = time.value
      planet.position.y = 16 + 0.55 * Math.sin(t * 0.31)
      const progress = ((t + 5) % 9) / 1.6
      meteor.visible = progress < 1
      if (meteor.visible) {
        orbit.rotation.y = Math.floor((t + 5) / 9) * 2.4
        meteor.position.set(-24 + 46 * progress, 30 - 22 * progress, -53)
        meteor.material.uniforms.fade.value = Math.sin(progress * Math.PI)
      }
    },
    // 退出全屏页时一并释放实例缓冲、几何体和材质。
    dispose() {
      scene.remove(sky)
      stars.dispose()
      for (const mesh of [dome, stars, planet, ring, meteor]) {
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
    },
  }
}
