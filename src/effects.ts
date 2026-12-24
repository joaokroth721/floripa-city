import * as THREE from 'three'
import { shared } from './surfaces.ts'

const QUAD = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'
const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ vertexShader: QUAD, fragmentShader, uniforms, depthTest: false, depthWrite: false })


/** Desenha o quadro, com reflexo do chão molhado e efeitos de tela quando a qualidade permite. */
export class Effects {
  screen = false
  /** Pisos e chuva, que não entram no reflexo; vazio = sem reflexo. */
  mirrored: THREE.Object3D[] = []
  /** Chão que serve de espelho: o plano do terreno onde está quem joga. */
  readonly floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.09)
  /** Sem texturas de ponto flutuante não há brilho nem reflexo: o jogo segue sem eles. */
  readonly able: boolean
  private hdr = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(4, 4) })
  private ao = new THREE.WebGLRenderTarget(4, 4)
  private glowA = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType })
  private glowB = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType })
  private mirror = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType })
  private eye = new THREE.PerspectiveCamera()
  private cut = new THREE.Plane()
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2))
  private size = new THREE.Vector2()
  private aoPass = pass(/* glsl */`
    uniform sampler2D tDepth; uniform mat4 uProj, uBack; varying vec2 vUv;
    vec3 at(vec2 uv) { vec4 p = uBack * vec4(vec3(uv, texture2D(tDepth, uv).x) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
    void main() {
      vec3 p = at(vUv);
      if (p.z < -90.0) { gl_FragColor = vec4(1.0); return; }
      vec3 n = normalize(cross(dFdx(p), dFdy(p)));
      float spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2832, dark = 0.0, reach = 0.75;
      for (int i = 0; i < 10; i++) {
        float a = spin + float(i) * 2.39996, r = reach * sqrt((float(i) + 0.5) / 10.0);
        vec4 q = uProj * vec4(p + vec3(cos(a), sin(a), 0.0) * r, 1.0);
        vec3 v = at(q.xy / q.w * 0.5 + 0.5) - p;
        float d = length(v);
        dark += max(dot(v / max(d, 1e-4), n) - 0.12, 0.0) * smoothstep(reach * 1.6, reach * 0.3, d);
      }
      gl_FragColor = vec4(vec3(mix(clamp(1.0 - dark * 0.28, 0.0, 1.0), 1.0, smoothstep(-50.0, -90.0, p.z))), 1.0);
    }`, { tDepth: { value: this.hdr.depthTexture }, uProj: { value: new THREE.Matrix4() }, uBack: { value: new THREE.Matrix4() } })
  private bright = pass(/* glsl */`
    uniform sampler2D tMap; varying vec2 vUv;
    void main() { vec3 c = min(texture2D(tMap, vUv).rgb, vec3(6.0)); float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(0.95, 2.2, l), 1.0); }`, { tMap: { value: this.hdr.texture } })
  private blur = pass(/* glsl */`
    uniform sampler2D tMap; uniform vec2 uStep; varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tMap, vUv).rgb * 0.227;
      c += (texture2D(tMap, vUv + uStep * 1.385).rgb + texture2D(tMap, vUv - uStep * 1.385).rgb) * 0.316;
      c += (texture2D(tMap, vUv + uStep * 3.231).rgb + texture2D(tMap, vUv - uStep * 3.231).rgb) * 0.0703;
      gl_FragColor = vec4(c, 1.0);
    }`, { tMap: { value: null }, uStep: { value: new THREE.Vector2() } })
  private final = pass(/* glsl */`
    uniform sampler2D tMap, tAo, tGlow; uniform vec2 uPixel; varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tMap, vUv).rgb;
      float ao = 0.0;
      for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) ao += texture2D(tAo, vUv + (vec2(i, j) - 1.5) * uPixel).r;
      c *= mix(vec3(0.16, 0.13, 0.20), vec3(1.0), ao / 16.0);
      c += texture2D(tGlow, vUv).rgb * 0.45;
      // Cor de cinema: sombras frias, luzes quentes e um pouco mais de saturação.
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, 1.12) * mix(vec3(0.93, 0.97, 1.10), vec3(1.05, 1.0, 0.94), smoothstep(0.02, 0.7, l));
      vec2 v = vUv - 0.5; c *= 1.0 - dot(v, v) * 0.45;
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`, { tMap: { value: this.hdr.texture }, tAo: { value: this.ao.texture }, tGlow: { value: this.glowA.texture }, uPixel: { value: new THREE.Vector2() } })

  constructor(private renderer: THREE.WebGLRenderer) {
    this.able = renderer.extensions.has('EXT_color_buffer_float')
    this.quad.frustumCulled = false
    shared.uMirror.value = this.mirror.texture
    // Soma todas as passadas do quadro, para as medidas dos testes.
    renderer.info.autoReset = false
  }

  /** Começa a preparar os materiais atuais sem travar o quadro em que forem usados. */
  warm(scene: THREE.Scene, camera: THREE.Camera) {
    this.renderer.setRenderTarget(this.screen ? this.hdr : null)
    void this.renderer.compileAsync(scene, camera)
    this.renderer.setRenderTarget(null)
  }

  private draw(material: THREE.Material, to: THREE.WebGLRenderTarget | null) {
    this.quad.material = material
    this.renderer.setRenderTarget(to)
    this.renderer.render(this.quad, this.eye)
  }

  /** Desenha a cena vista de baixo do chão, para os pisos molhados refletirem. */
  private reflect(scene: THREE.Scene, camera: THREE.PerspectiveCamera, hidden: THREE.Object3D[]) {
    const { eye, renderer, floor } = this, turn = (v: THREE.Vector3) => v.addScaledVector(floor.normal, -2 * floor.normal.dot(v))
    camera.updateMatrixWorld()
    const look = turn(new THREE.Vector3(0, 0, -1).transformDirection(camera.matrixWorld))
    eye.up.copy(turn(new THREE.Vector3(0, 1, 0).transformDirection(camera.matrixWorld)))
    eye.position.copy(camera.position).addScaledVector(floor.normal, -2 * floor.distanceToPoint(camera.position))
    eye.lookAt(look.add(eye.position))
    // Longe, a poça só mostra céu: a cidade distante não precisa ser desenhada duas vezes.
    Object.assign(eye, { fov: camera.fov, aspect: camera.aspect, view: camera.view, near: camera.near, far: Math.min(camera.far, 110) })
    eye.updateProjectionMatrix()
    eye.updateMatrixWorld()
    // O plano próximo passa a ser o próprio espelho: em ladeira há paredes abaixo dele, que não podem tapar o reflexo.
    const cut = this.cut.copy(floor)
    cut.constant += 0.03
    cut.applyMatrix4(eye.matrixWorldInverse)
    const m = eye.projectionMatrix.elements, { normal: n } = cut
    const corner = [(Math.sign(n.x) + m[8]) / m[0], (Math.sign(n.y) + m[9]) / m[5], -1, (1 + m[10]) / m[14]]
    const k = 2 / (n.x * corner[0] + n.y * corner[1] + n.z * corner[2] + cut.constant * corner[3])
    m[2] = n.x * k; m[6] = n.y * k; m[10] = n.z * k + 1; m[14] = cut.constant * k
    eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert()
    shared.uMirrorPlane.value.set(floor.normal.x, floor.normal.y, floor.normal.z, -floor.constant)
    shared.uMirrorAt.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse)
    for (const o of hidden) o.visible = false
    renderer.setRenderTarget(this.mirror)
    renderer.render(scene, eye)
    for (const o of hidden) o.visible = true
  }

  /** Devolve a memória de vídeo dos efeitos desligados. */
  release() {
    if (!this.screen) for (const t of [this.hdr, this.ao, this.glowA, this.glowB]) t.dispose()
    if (!this.mirrored.length) this.mirror.dispose()
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const { renderer, size } = this
    renderer.info.reset()
    renderer.getDrawingBufferSize(size)
    const part = (n: number) => [Math.ceil(size.x / n), Math.ceil(size.y / n)] as const, half = part(2), quarter = part(4)
    if (this.mirrored.length) {
      this.mirror.setSize(...half)
      this.reflect(scene, camera, this.mirrored)
    }
    if (!this.screen) {
      renderer.setRenderTarget(null)
      renderer.render(scene, camera)
      return
    }
    this.hdr.setSize(size.x, size.y)
    this.ao.setSize(...half)
    this.glowA.setSize(...quarter)
    this.glowB.setSize(...quarter)
    renderer.setRenderTarget(this.hdr)
    renderer.render(scene, camera)
    this.aoPass.uniforms.uProj.value.copy(camera.projectionMatrix)
    this.aoPass.uniforms.uBack.value.copy(camera.projectionMatrixInverse)
    this.draw(this.aoPass, this.ao)
    this.draw(this.bright, this.glowA)
    for (const spread of [1, 2]) {
      this.blur.uniforms.tMap.value = this.glowA.texture
      this.blur.uniforms.uStep.value.set(spread / quarter[0], 0)
      this.draw(this.blur, this.glowB)
      this.blur.uniforms.tMap.value = this.glowB.texture
      this.blur.uniforms.uStep.value.set(0, spread / quarter[1])
      this.draw(this.blur, this.glowA)
    }
    this.final.uniforms.uPixel.value.set(1 / half[0], 1 / half[1])
    this.draw(this.final, null)
  }
}
