import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export const FOG_COLOR = 0xb9c3c6;

// Dezente Filmfarbe: leicht kühl-grüner Stich, etwas Kontrast, Vignette.
// Zeitlupe: entsättigt + radiale Unschärfe. Treffer: rote Ränder.
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, bt: { value: 0 }, hurt: { value: 0 } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float bt, hurt;
    varying vec2 vUv;
    void main() {
      vec2 uv = vUv, c = uv - 0.5;
      vec3 col = texture2D(tDiffuse, uv).rgb;
      if (bt > 0.01) {
        vec3 acc = col;
        for (int i = 1; i < 4; i++) acc += texture2D(tDiffuse, 0.5 + c * (1.0 - float(i) * 0.018 * bt)).rgb;
        col = mix(col, acc / 4.0, smoothstep(0.15, 0.6, length(c)) * bt);
      }
      float L = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(col, vec3(L), 0.08 + bt * 0.45);
      col *= vec3(0.97, 1.015, 0.985) * mix(vec3(1.0), vec3(0.92, 1.03, 0.98), bt);
      col = (col - 0.5) * 1.06 + 0.5;
      col *= 1.0 - dot(c, c) * (0.45 + bt * 0.9);
      col = mix(col, col * vec3(1.5, 0.45, 0.45), hurt * smoothstep(0.2, 0.75, length(c)));
      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }`,
};

// Himmel: bedeckter Tageshimmel mit hellem Horizont
const skyVert = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position.z = gl_Position.w * 0.99999;
  }`;
const skyFrag = /* glsl */ `
  uniform vec3 horizon, zenith, ground, sunDir;
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    vec3 col = d.y > 0.0 ? mix(horizon, zenith, pow(d.y, 0.6)) : mix(horizon, ground, pow(-d.y, 0.4));
    float s = max(dot(d, sunDir), 0.0);
    col += vec3(1.0, 0.95, 0.85) * (pow(s, 64.0) * 0.5 + pow(s, 6.0) * 0.12);
    gl_FragColor = vec4(col, 1.0);
  }`;

export function makeSky() {
  const mat = new THREE.ShaderMaterial({
    vertexShader: skyVert, fragmentShader: skyFrag,
    uniforms: {
      horizon: { value: new THREE.Color(FOG_COLOR) }, zenith: { value: new THREE.Color(0x6f8ea3) },
      ground: { value: new THREE.Color(0x8a9092) }, sunDir: { value: new THREE.Vector3(0.5, 0.45, 0.35).normalize() },
    },
    side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), mat);
  sky.renderOrder = 1000;
  sky.frustumCulled = false;
  return sky;
}

export function setupScene(scene, env) {
  scene.background = new THREE.Color(FOG_COLOR);
  scene.fog = new THREE.Fog(FOG_COLOR, 70, 520);
  if (env) scene.environment = env;
  scene.add(new THREE.HemisphereLight(0xf4f6f6, 0x6e655c, 1.55));
  const key = new THREE.DirectionalLight(0xfff2e0, 1.35);
  key.position.set(30, 60, 20);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xdfe9f2, 0.45);
  fill.position.set(-40, 25, -30);
  scene.add(fill);
  const sky = makeSky();
  scene.add(sky);
  scene.userData.sky = sky;
}

export class GameRenderer {
  constructor(renderer) {
    this.renderer = renderer;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    // Ohne MSAA: auf integrierten Grafikchips der größte Kostenfaktor.
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 0 });
    this.composer = new EffectComposer(renderer, rt);
    this.renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
    // Schwaches Glühen nur für sehr helle Dinge (Mündungsfeuer, Lampen, Explosionen)
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.3, 0.4, 0.92);
    const bloomSet = this.bloom.setSize.bind(this.bloom);
    this.bloom.setSize = (w, h) => bloomSet(Math.max(64, Math.round(w / 2)), Math.max(64, Math.round(h / 2)));
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
    this.envMap = null;
    this.bt = 0; this.hurt = 0;
    this.setSize();
  }

  setSize() {
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(innerWidth, innerHeight);
  }

  render(scene, camera, dt = 0) {
    const sky = scene.userData.sky;
    if (sky) sky.position.copy(camera.position);
    this.renderPass.scene = scene;
    this.renderPass.camera = camera;
    const u = this.grade.uniforms;
    u.bt.value = this.bt; u.hurt.value = this.hurt;
    this.composer.render(dt);
  }
}
export { GameRenderer as MatrixRenderer };
