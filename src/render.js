import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export const FOG_COLOR = 0x020805;

// Nachbearbeitung: grüne Farbgebung, Scanlines, Vignette, Zeitlupe (Farbsaum + radiale Unschärfe), Glitch bei Treffern
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, bt: { value: 0 }, hurt: { value: 0 } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float time, bt, hurt;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    void main() {
      vec2 uv = vUv;
      if (hurt > 0.0) {
        float n = hash(vec2(floor(uv.y * 36.0), floor(time * 40.0)));
        if (n > 0.72) uv.x += (n - 0.86) * 0.08 * hurt;
      }
      vec2 c = uv - 0.5;
      vec3 col = texture2D(tDiffuse, uv).rgb;
      if (bt > 0.01) {
        float ca = bt * 0.012;
        col.r = texture2D(tDiffuse, uv + c * ca).r;
        col.b = texture2D(tDiffuse, uv - c * ca).b;
        vec3 acc = col;
        for (int i = 1; i < 4; i++) acc += texture2D(tDiffuse, 0.5 + c * (1.0 - float(i) * 0.02 * bt)).rgb;
        col = mix(col, acc / 4.0, smoothstep(0.12, 0.55, length(c)) * bt);
      }
      float L = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 tint = col * vec3(0.8, 1.06, 0.84);
      vec3 mono = vec3(L * 0.4, L * 1.15, L * 0.55);
      col = mix(tint, mono, 0.22 + bt * 0.6);
      col *= 0.965 + 0.035 * sin(gl_FragCoord.y * 3.14159);
      col *= 1.0 - dot(c, c) * (1.1 + bt * 1.8);
      col = mix(col, col * vec3(1.8, 0.35, 0.35) + vec3(0.06, 0.0, 0.0), hurt * smoothstep(0.15, 0.7, length(c)));
      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }`,
};

// Himmel: fallender grüner Code
const skyVert = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position.z = gl_Position.w * 0.99999; // ganz hinten: verdeckte Pixel werden übersprungen
  }`;
const skyFrag = /* glsl */ `
  uniform float time;
  varying vec3 vDir;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main() {
    vec3 d = normalize(vDir);
    float fade = smoothstep(-0.35, 0.1, d.y) * (1.0 - smoothstep(0.82, 0.97, d.y));
    vec3 base = vec3(0.0, 0.02, 0.01) * (1.0 - abs(d.y));
    if (fade <= 0.0) { gl_FragColor = vec4(base, 1.0); return; }
    float u = atan(d.x, d.z) / 6.2831853 + 0.5;
    float cols = 150.0, rows = 64.0;
    float cx = floor(u * cols);
    float yy = (0.5 - d.y * 0.5) * rows;
    float row = floor(yy);
    float hc = hash(vec2(cx, 1.7));
    float sp = 0.5 + hc * 1.4;
    float len = 6.0 + fract(hc * 13.7) * 16.0;
    float head = mod(time * sp * 5.0 + fract(hc * 71.3) * 200.0, rows + len);
    float dd = head - row;
    float b = (dd >= 0.0 && dd < len) ? 1.0 - dd / len : 0.0;
    float head2 = mod(time * sp * 3.3 + fract(hc * 37.9) * 200.0, rows + len);
    float dd2 = head2 - row;
    b = max(b, (dd2 >= 0.0 && dd2 < len * 0.6) ? (1.0 - dd2 / (len * 0.6)) * 0.55 : 0.0);
    if (b <= 0.0) { gl_FragColor = vec4(base, 1.0); return; }
    vec2 f = fract(vec2(u * cols, yy));
    vec2 gcell = floor(f * vec2(3.0, 5.0));
    float change = floor(time * (1.5 + hash(vec2(cx, row)) * 5.0));
    float bit = step(0.42, hash(vec2(cx * 7.0 + gcell.x, row * 13.0 + gcell.y + change * 17.0)));
    vec2 inner = abs(fract(f * vec2(3.0, 5.0)) - 0.5);
    float px = step(inner.x, 0.4) * step(inner.y, 0.4);
    float edge = step(0.1, f.x) * step(f.x, 0.9) * step(0.06, f.y) * step(f.y, 0.94);
    float glyph = bit * px * edge;
    vec3 col = vec3(0.02, 0.75, 0.25) * b * glyph;
    col += vec3(0.7, 1.0, 0.78) * glyph * step(0.0, dd) * step(dd, 1.0) * 1.6;
    gl_FragColor = vec4(col * fade + base, 1.0);
  }`;

export function makeSky() {
  const mat = new THREE.ShaderMaterial({
    vertexShader: skyVert, fragmentShader: skyFrag, uniforms: { time: { value: 0 } },
    side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 48, 24), mat);
  sky.renderOrder = 1000; // nach allen undurchsichtigen Objekten zeichnen
  sky.frustumCulled = false;
  return sky;
}

export function setupScene(scene, env) {
  scene.background = new THREE.Color(FOG_COLOR);
  scene.fog = new THREE.Fog(FOG_COLOR, 45, 320);
  if (env) scene.environment = env;
  scene.add(new THREE.HemisphereLight(0xb8ffd0, 0x06120b, 1.3));
  const key = new THREE.DirectionalLight(0xe0ffe9, 2.0);
  key.position.set(30, 60, 20);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x3dff8a, 0.6);
  rim.position.set(-40, 20, -30);
  scene.add(rim);
  const sky = makeSky();
  scene.add(sky);
  scene.userData.sky = sky;
}

export class MatrixRenderer {
  constructor(renderer) {
    this.renderer = renderer;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    // Ohne MSAA: auf integrierten Grafikchips der größte Kostenfaktor. Kanten glättet die automatische Auflösung.
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 0 });
    this.composer = new EffectComposer(renderer, rt);
    this.renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.9, 0.5, 0.55);
    // Bloom in halber Auflösung rechnen (spart viel auf schwächeren Grafikchips)
    const bloomSet = this.bloom.setSize.bind(this.bloom);
    this.bloom.setSize = (w, h) => bloomSet(Math.max(64, Math.round(w / 2)), Math.max(64, Math.round(h / 2)));
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
    this.envMap = null; // Phong-Materialien brauchen keine Umgebungs-Map
    this.bt = 0; this.hurt = 0; this.time = 0;
    this.setSize();
  }

  setSize() {
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(innerWidth, innerHeight);
  }

  render(scene, camera, dt = 0) {
    this.time += dt;
    const sky = scene.userData.sky;
    if (sky) { sky.position.copy(camera.position); sky.material.uniforms.time.value = this.time; }
    this.renderPass.scene = scene;
    this.renderPass.camera = camera;
    const u = this.grade.uniforms;
    u.time.value = this.time; u.bt.value = this.bt; u.hurt.value = this.hurt;
    this.composer.render(dt);
  }
}
