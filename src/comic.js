import * as THREE from 'three';

// Nachbearbeitung "gedruckter Comic": Tusche-Linien, Rasterpunkte, Schraffur, Papier, Farbversatz
const vert = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const frag = /* glsl */ `
precision highp float;
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform vec2 res;
uniform float near, far, pr, time, impact;
varying vec2 vUv;

float linDepth(vec2 uv) {
  float z = texture2D(tDepth, uv).x * 2.0 - 1.0;
  return (2.0 * near * far) / (far + near - z * (far - near));
}
vec3 toSRGB(vec3 c) { return pow(max(c, 0.0), vec3(1.0 / 2.2)); }
vec3 srgbAt(vec2 uv) { return toSRGB(texture2D(tColor, uv).rgb); }
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

void main() {
  vec2 px = 1.0 / res;
  vec3 col = srgbAt(vUv);
  // leichter Farbversatz wie bei schlechtem Druck
  col.r = mix(col.r, srgbAt(vUv + vec2(px.x * 1.5 * pr, px.y * 0.8 * pr)).r, 0.6);

  // --- Tusche-Linien: Tiefensprünge + Farbkanten ---
  float d = linDepth(vUv);
  vec2 o = px * pr * 1.2;
  float dl = linDepth(vUv - vec2(o.x, 0.0)), dr = linDepth(vUv + vec2(o.x, 0.0));
  float du = linDepth(vUv + vec2(0.0, o.y)), dd = linDepth(vUv - vec2(0.0, o.y));
  float dEdge = (abs(dl + dr - 2.0 * d) + abs(du + dd - 2.0 * d)) / max(d, 0.1);
  float de = smoothstep(0.04, 0.12, dEdge);
  float cl = luma(srgbAt(vUv - vec2(o.x, 0.0))), cr = luma(srgbAt(vUv + vec2(o.x, 0.0)));
  float cu = luma(srgbAt(vUv + vec2(0.0, o.y))), cd = luma(srgbAt(vUv - vec2(0.0, o.y)));
  float ce = smoothstep(0.16, 0.34, abs(cl - cr) + abs(cu - cd));
  float far01 = smoothstep(45.0, 160.0, d);
  float ink = max(de, ce * 0.85) * (1.0 - far01 * 0.85);

  // --- Farben kräftiger + leicht poster-artig ---
  float L = luma(col);
  col = mix(vec3(L), col, 1.3);
  col = mix(col, floor(col * 5.0 + 0.5) / 5.0, 0.35);
  L = luma(col);

  // --- Rasterpunkte (Ben-Day) in Schatten ---
  vec2 p = gl_FragCoord.xy / pr;
  vec2 q = mat2(0.7071, -0.7071, 0.7071, 0.7071) * p;
  float cell = 5.5;
  float dist = length(fract(q / cell) - 0.5);
  float isSky = step(far * 0.97, d);
  float shade = clamp((0.66 - L) / 0.5, 0.0, 1.0) * (1.0 - far01 * 0.6) * (1.0 - isSky);
  float rad = sqrt(shade) * 0.62;
  float dotm = 1.0 - smoothstep(rad - 0.07, rad + 0.07, dist);
  col *= 1.0 - dotm * 0.5;
  // helle Rasterpunkte in Lichtern (Papier scheint durch)
  float hi = clamp((L - 0.78) / 0.22, 0.0, 1.0);
  float hdot = 1.0 - smoothstep(0.18, 0.26, length(fract(p / 7.0) - 0.5));
  col = mix(col, vec3(1.0, 0.98, 0.92), hdot * hi * 0.35);

  // --- Schraffur in sehr dunklen Bereichen ---
  float hatch = smoothstep(0.35, 0.5, abs(fract((p.x + p.y) / 6.0) - 0.5) * 2.0);
  col *= 1.0 - (1.0 - hatch) * clamp((0.22 - L) / 0.22, 0.0, 1.0) * 0.6;

  // --- Papier ---
  float n = hash(floor(p * 0.75)) * 0.5 + hash(floor(p * 0.12) + 7.0) * 0.5;
  col *= 0.95 + 0.06 * n;
  col = mix(col, col * vec3(1.0, 0.97, 0.9), 0.35);

  // --- Tusche drauf ---
  col = mix(col, vec3(0.06, 0.05, 0.08), clamp(ink, 0.0, 1.0));

  // --- Impact-Frame (Explosionen, K.O.) ---
  if (impact > 0.0) {
    vec3 inv = vec3(step(0.45, L) * 0.95 + 0.03);
    inv = mix(inv, vec3(0.05), clamp(ink, 0.0, 1.0));
    col = mix(col, vec3(1.0) - inv * vec3(1.0, 0.9, 0.85), impact);
  }
  gl_FragColor = vec4(col, 1.0);
}
`;

export class ComicRenderer {
  constructor(renderer) {
    this.renderer = renderer;
    this.impact = 0;
    this.enabled = true;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    this.rt = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType,
      samples: 4,
      depthTexture: new THREE.DepthTexture(size.x, size.y),
    });
    this.mat = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: {
        tColor: { value: this.rt.texture },
        tDepth: { value: this.rt.depthTexture },
        res: { value: new THREE.Vector2(size.x, size.y) },
        near: { value: 0.1 }, far: { value: 1000 },
        pr: { value: renderer.getPixelRatio() },
        time: { value: 0 }, impact: { value: 0 },
      },
      depthTest: false, depthWrite: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.quad.frustumCulled = false;
    this.qScene = new THREE.Scene();
    this.qScene.add(this.quad);
    this.qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  setSize() {
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.rt.setSize(size.x, size.y);
    this.mat.uniforms.res.value.set(size.x, size.y);
    this.mat.uniforms.pr.value = this.renderer.getPixelRatio();
  }

  render(scene, camera, dt = 0) {
    if (!this.enabled) { this.renderer.render(scene, camera); return; }
    const u = this.mat.uniforms;
    u.near.value = camera.near; u.far.value = camera.far;
    u.time.value += dt;
    u.impact.value = this.impact > 0 ? 1 : 0;
    this.renderer.setRenderTarget(this.rt);
    this.renderer.render(scene, camera);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.qScene, this.qCam);
  }
}

// Comic-Himmel: Verlauf + große Rasterpunkte + Wolkenbänder
export function makeSkyTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 512);
  grd.addColorStop(0, '#1fa9ff');
  grd.addColorStop(0.45, '#7fd8ff');
  grd.addColorStop(0.75, '#fff0b8');
  grd.addColorStop(1, '#ffd98a');
  g.fillStyle = grd; g.fillRect(0, 0, 512, 512);
  g.fillStyle = 'rgba(255,255,255,0.22)';
  for (let y = 0; y < 300; y += 12) {
    for (let x = (y / 12) % 2 ? 6 : 0; x < 512; x += 12) {
      const r = 4.2 * (1 - y / 300);
      if (r > 0.3) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
export const HORIZON = 0xfff0b8;
