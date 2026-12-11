// 360° view of an equirectangular panorama, drawn by one shader on a full-screen quad.
// Each screen ray starts from a camera placed d behind the sphere's centre and is intersected with the sphere:
//   d = 0  ordinary perspective (look around)      d = 1  stereographic "tiny planet" (with pitch -90°)
// so animating d, pitch and fov morphs a tiny planet into the world you then stand in.
// The poles fade into their average colour, hiding the pinch every equirectangular picture has there.
import { Mesh, MeshGeometry, Shader, UniformGroup } from '../vendor/pixi.min.mjs';

const VERT = `in vec2 aPosition;
in vec2 aUV;
out vec2 vUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vUV = aUV;
}`;

const FRAG = `precision highp float;
in vec2 vUV;
out vec4 finalColor;
uniform sampler2D uPano;
uniform vec2 uSize;
uniform float uYaw;
uniform float uPitch;
uniform float uRoll;
uniform float uFov;
uniform float uD;
uniform vec3 uTop;
uniform vec3 uBottom;
uniform float uPole;
const float PI = 3.14159265359;
void main() {
  vec2 p = (vUV - 0.5) * 2.0 * vec2(uSize.x / uSize.y, 1.0);
  p.y = -p.y;
  float cr = cos(uRoll), sr = sin(uRoll);
  p = vec2(p.x * cr - p.y * sr, p.x * sr + p.y * cr);
  float f = 1.0 / tan(uFov * 0.5);
  vec3 v = normalize(vec3(p.x, p.y, f));
  vec3 o = vec3(0.0, 0.0, -uD);
  float b = dot(o, v), c = dot(o, o) - 1.0;
  vec3 s = o + (-b + sqrt(max(0.0, b * b - c))) * v;
  float cp = cos(uPitch), sp = sin(uPitch);
  s = vec3(s.x, s.y * cp + s.z * sp, -s.y * sp + s.z * cp);
  float cy = cos(uYaw), sy = sin(uYaw);
  s = vec3(s.x * cy + s.z * sy, s.y, -s.x * sy + s.z * cy);
  float lon = atan(s.x, s.z);
  float lat = asin(clamp(s.y, -1.0, 1.0));
  vec2 uv = vec2(fract(lon / (2.0 * PI) + 0.5), clamp(0.5 - lat / PI, 0.001, 0.999));
  vec3 col = texture(uPano, uv).rgb;
  float a = abs(lat) / (PI * 0.5);
  float k = smoothstep(1.0 - uPole, 1.0, a);
  col = mix(col, lat > 0.0 ? uTop : uBottom, k);
  finalColor = vec4(col, 1.0);
}`;

export class World360 extends Mesh {
  // texture: the panorama (2:1); W, H: the size to cover; opts.pole: how much of the poles to fade (0..0.2)
  constructor(texture, W, H, opts = {}) {
    const geometry = new MeshGeometry({ positions: new Float32Array([0, 0, W, 0, W, H, 0, H]), uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), indices: new Uint32Array([0, 1, 2, 0, 2, 3]) });
    texture.source.style.addressModeU = 'repeat';
    texture.source.style.update?.();
    const [top, bottom] = World360.poleColours(texture);
    const u = {
      uSize: { value: [W, H], type: 'vec2<f32>' }, uYaw: { value: 0, type: 'f32' }, uPitch: { value: 0, type: 'f32' }, uRoll: { value: 0, type: 'f32' },
      uFov: { value: 1.3, type: 'f32' }, uD: { value: 0, type: 'f32' }, uTop: { value: top, type: 'vec3<f32>' }, uBottom: { value: bottom, type: 'vec3<f32>' }, uPole: { value: opts.pole ?? 0.05, type: 'f32' },
    };
    const group = new UniformGroup(u);
    const shader = Shader.from({ gl: { vertex: VERT, fragment: FRAG, name: 'world-360' }, resources: { uPano: texture.source, world: group } });
    super({ geometry, shader });
    this.u = group.uniforms; // writes here reach the GPU
  }
  // average colour of the top and bottom rows (what the poles fade into)
  static poleColours(texture) {
    try {
      const img = texture.source.resource, c = document.createElement('canvas'); c.width = 256; c.height = 128;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0, 256, 128);
      const row = y => { const d = g.getImageData(0, y, 256, 3).data; let r = 0, gg = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; } const n = d.length / 4; return [r / n / 255, gg / n / 255, b / n / 255]; };
      return [row(0), row(125)];
    } catch { return [[0, 0, 0], [0, 0, 0]]; }
  }
  // degrees for yaw / pitch / roll / fov; d in 0..1
  view({ yaw = 0, pitch = 0, roll = 0, fov = 75, d = 0 } = {}) {
    const R = Math.PI / 180;
    this.u.uYaw = yaw * R; this.u.uPitch = pitch * R; this.u.uRoll = roll * R; this.u.uFov = Math.min(179, fov) * R; this.u.uD = d;
  }
  resize(W, H) { this.geometry.positions = new Float32Array([0, 0, W, 0, W, H, 0, H]); this.u.uSize = new Float32Array([W, H]); }
}

// a tiny-planet → inside shot, as a function of progress k (0 planet, 1 inside); spin adds yaw over time
export function planetToInside(k, { yaw0 = 0, spin = 40, fovIn = 80, fovPlanet = 118, pitchIn = 0 } = {}) {
  const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  return { yaw: yaw0 + spin * k, pitch: -90 + (90 + pitchIn) * e, fov: fovPlanet + (fovIn - fovPlanet) * e, d: 1 - e };
}
