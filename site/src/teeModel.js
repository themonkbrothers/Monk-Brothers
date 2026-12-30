// The 3D tee: a garment modelled to the product photos' cut (tools/build_tee_mesh.py writes
// public/model/tee.bin): boxy body, drop shoulders, short sleeves, ribbed crew collar, open hem
// and cuffs, soft drape folds and baked ambient occlusion.
//
// It wears its own product photos (tools/build_tee_prints.py: front | back, with the photo's broad
// lighting divided out so the 3D light can replace it). Each photo is projected straight onto the
// surface the camera saw in that shot: when the model loads, its front and back depth are baked
// once, so a fragment takes the front photo only if nothing of the tee was in front of it (a sleeve
// over the side, the front panel over the inside of the back). The sides, which no photo saw, are
// plain jersey of the same colour, with seams and stitching.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { colorById } from './data.js';
import { baseOf, dyed } from './tint.js';

export const SIZE = 2.6; // model units across one product photo
const small = matchMedia('(max-width: 760px)').matches;

// phones get the 1200 px atlases (GPU memory), except where the camera gets close (sharp)
export const atlasUrl = (key, sharp = false) => `img/tee3d/${key}${small && !sharp ? '-sm' : ''}.webp`;
export const keyOf = (collection, color) => `${collection}-${color}`;
const MODEL_URL = 'model/tee.bin';
const MODEL_RAW = 'model/tee-raw.bin';
const FABRIC_URL = 'img/tee3d/fabric.json';
const Z0 = 0.55; // baked depth covers model z in [-Z0, Z0]

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('tee prints failed: ' + url));
    im.src = url;
  });
}
const fetchOk = (url) =>
  fetch(url).then((r) => {
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return r;
  });

// ---- the garment mesh (shared by every renderer) -------------------------------------------
// tee.bin is gzip (unpacked here, as static hosts send .bin as is); tee-raw.bin is the same mesh
// uncompressed, for browsers without DecompressionStream.
async function meshBytes() {
  if (typeof DecompressionStream === 'undefined') return (await fetchOk(MODEL_RAW)).arrayBuffer();
  const bytes = new Uint8Array(await (await fetchOk(MODEL_URL)).arrayBuffer());
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes.buffer; // already unpacked on the way
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
let garment = null;
function loadGarment() {
  garment ??= meshBytes().then((buf) => {
    const head = new DataView(buf).getUint32(0, true);
    const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, head)));
    const n = meta.vertices;
    let o = 4 + head;
    // positions: 16-bit steps of the bounding box, each component delta-coded
    const dq = new Uint16Array(buf, o, n * 3);
    o += n * 6;
    const pos = new Float32Array(n * 3);
    const { lo, hi } = meta;
    const s0 = (hi[0] - lo[0]) / 65535,
      s1 = (hi[1] - lo[1]) / 65535,
      s2 = (hi[2] - lo[2]) / 65535;
    for (let i = 0, a = 0, b = 0, c = 0; i < n; i++) {
      a = (a + dq[3 * i]) & 65535;
      b = (b + dq[3 * i + 1]) & 65535;
      c = (c + dq[3 * i + 2]) & 65535;
      pos[3 * i] = lo[0] + a * s0;
      pos[3 * i + 1] = lo[1] + b * s1;
      pos[3 * i + 2] = lo[2] + c * s2;
    }
    const nrm = new Int8Array(buf, o, n * 4);
    o += n * 4;
    const ext = new Uint8Array(buf, o, n * 4);
    o += n * 4;
    o += (4 - (o % 4)) % 4;
    // indices, delta-coded
    const m = meta.indices;
    const wide = n >= 65536;
    const d = wide ? new Uint32Array(buf, o, m) : new Uint16Array(buf, o, m);
    const idx = wide ? new Uint32Array(m) : new Uint16Array(m);
    for (let i = 0, v = 0; i < m; i++) {
      v = wide ? (v + d[i]) >>> 0 : (v + d[i]) & 65535;
      idx[i] = v;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(nrm, 4), 3, 0, true));
    geo.setAttribute('aExtra', new THREE.BufferAttribute(ext, 4, true));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    return { geo, meta };
  });
  return garment;
}
let fabrics = null;
const loadFabrics = () => (fabrics ??= fetchOk(FABRIC_URL).then((r) => r.json()));

// ---- what each product photo saw: the model's front and back depth -------------------------
// One render target, front | back like the photo atlas. Left half: the largest z under each
// point (the surface a camera in front sees). Right half: the smallest z (seen from behind),
// rendered with z mirrored so the same depth test finds it; x is not mirrored, matching the
// pre-mirrored back photo. Both halves store (z' + Z0) / 2Z0, z' = the possibly mirrored z.
function bakeDepth(renderer, geo) {
  const rt = new THREE.WebGLRenderTarget(1024, 512, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: false,
    depthBuffer: true,
  });
  const mat = new THREE.ShaderMaterial({
    uniforms: { uFlip: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform float uFlip;
      varying float vZ;
      void main() {
        vec3 p = position;
        p.z *= uFlip;
        vZ = p.z;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying float vZ;
      void main() { gl_FragColor = vec4((vZ + ${Z0.toFixed(2)}) / ${(2 * Z0).toFixed(2)}, 0.0, 0.0, 1.0); }`,
    side: THREE.DoubleSide,
  });
  const scene = new THREE.Scene();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const h = SIZE / 2;
  const cam = new THREE.OrthographicCamera(-h, h, h, -h, 0.1, 10);
  cam.position.z = 5;
  const prevTarget = renderer.getRenderTarget();
  const prevAuto = renderer.autoClear;
  const prevColor = renderer.getClearColor(new THREE.Color());
  const prevAlpha = renderer.getClearAlpha();
  renderer.autoClear = false;
  renderer.setClearColor(0x000000, 0); // 0 = "nothing there": never hides a fragment
  renderer.setRenderTarget(rt);
  renderer.clear();
  for (const [x, flip] of [
    [0, 1],
    [512, -1],
  ]) {
    rt.viewport.set(x, 0, 512, 512);
    renderer.setRenderTarget(rt);
    mat.uniforms.uFlip.value = flip;
    renderer.render(scene, cam);
  }
  renderer.setRenderTarget(prevTarget);
  renderer.setClearColor(prevColor, prevAlpha);
  renderer.autoClear = prevAuto;
  mat.dispose();
  return rt.texture;
}

// ---- lights ------------------------------------------------------------------------------------
// A soft product-photo studio: one big warm-white key from the upper front, the room's own light
// (image-based, through each tee's material) as fill, and the brand's warm rim from behind.
export function addLights(scene) {
  scene.add(new THREE.HemisphereLight('#fff6ee', '#2a2018', 0.3));
  for (const [c, i, x, y, z] of [
    ['#fff3e6', 1.9, 2.4, 3.0, 3.8],
    ['#ff7a2e', 0.9, -3.4, 1.4, -3.0],
  ]) {
    const l = new THREE.DirectionalLight(c, i);
    l.position.set(x, y, z);
    scene.add(l);
  }
}

export function shadowMesh() {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 64;
  const g = cv.getContext('2d');
  const grd = g.createRadialGradient(128, 32, 4, 128, 32, 128);
  grd.addColorStop(0, 'rgba(0,0,0,.8)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.setTransform(1, 0, 0, 0.25, 0, 24);
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 0.8),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(cv),
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = -1.42;
  return m;
}

// ---- the material ----------------------------------------------------------------------------
const VERT_PARS = /* glsl */ `
attribute vec4 aExtra;
varying vec4 vExtra;
varying vec3 vObj;
varying vec3 vObjN;
`;
const FRAG_PARS = /* glsl */ `
uniform sampler2D uPhoto;
uniform sampler2D uDepth;
uniform vec3 uFabric;
uniform vec3 uLift;
uniform vec3 uSheen;
uniform float uHasPhoto;
uniform float uHem;
uniform vec4 uCuff;
uniform vec4 uNeck;
varying vec4 vExtra;
varying vec3 vObj;
varying vec3 vObjN;

float teeHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float teeNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(teeHash(i), teeHash(i + vec3(1, 0, 0)), f.x), mix(teeHash(i + vec3(0, 1, 0)), teeHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(teeHash(i + vec3(0, 0, 1)), teeHash(i + vec3(1, 0, 1)), f.x), mix(teeHash(i + vec3(0, 1, 1)), teeHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
// a thin line at distance d (model units), antialiased; w = half width
float teeLine(float d, float w) {
  float aa = max(fwidth(d), 1e-5);
  return 1.0 - smoothstep(w - aa, w + aa, abs(d));
}
// stitches: a dashed line
float teeStitch(float d, float along, float w) {
  float q = along / 0.011;
  float dash = smoothstep(0.15, 0.3, fract(q)) * (1.0 - smoothstep(0.75, 0.9, fract(q)));
  dash = mix(dash, 0.55, clamp(fwidth(q) * 2.0 - 0.5, 0.0, 1.0));
  return teeLine(d, w) * dash;
}
vec3 teePerturb(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDirection) {
  vec3 vSigmaX = normalize(dFdx(surf_pos.xyz));
  vec3 vSigmaY = normalize(dFdy(surf_pos.xyz));
  vec3 vN = surf_norm;
  vec3 R1 = cross(vSigmaY, vN);
  vec3 R2 = cross(vN, vSigmaX);
  float fDet = dot(vSigmaX, R1) * faceDirection;
  vec3 vGrad = sign(fDet) * (dHdxy.x * R1 + dHdxy.y * R2);
  return normalize(abs(fDet) * surf_norm - vGrad);
}
`;
// Construction detail for the plain parts (where no photo reaches): seams as shallow valleys,
// stitches raised, collar ribs. Everything is evaluated for every fragment (no branches), so the
// screen-space derivatives stay valid. Returns height in .x and an albedo multiplier in .y.
const FRAG_DETAIL = /* glsl */ `
vec2 teeDetail(vec3 p, float part) {
  float ax = abs(p.x);
  float body = 1.0 - step(0.5, part);
  float collar = step(1.5, part);
  // cotton slub: a soft, uneven tone
  float tint = 1.0 + (teeNoise(p * vec3(70.0, 16.0, 70.0)) - 0.5) * 0.06 + (teeNoise(p * 8.0) - 0.5) * 0.05;
  // collar ribs, across the band
  float rq = atan(p.x, p.z - uNeck.z) * 0.2 / 0.0105;
  float rfade = 1.0 - smoothstep(0.3, 0.8, fwidth(rq));
  float rib = (0.5 + 0.5 * cos(6.2831853 * rq)) * rfade;
  float seam = 0.0, stitch = 0.0;
  // hem: a double-needle row above the turned-up hem
  float hy = p.y - uHem;
  stitch += teeStitch(hy - 0.052, p.x + p.z, 0.0011) + teeStitch(hy - 0.072, p.x + p.z, 0.0011);
  seam += teeLine(hy - 0.08, 0.0018) * 0.5;
  // cuffs: the same, measured along the sleeve
  vec2 q = vec2(ax - uCuff.x, p.y - uCuff.y);
  float along = dot(q, uCuff.zw);
  float sl = smoothstep(0.55, 0.62, ax) * step(-0.25, p.y);
  float around = dot(q, vec2(-uCuff.w, uCuff.z)) + p.z;
  stitch += sl * (teeStitch(along + 0.05, around, 0.0011) + teeStitch(along + 0.068, around, 0.0011));
  seam += sl * teeLine(along + 0.076, 0.0018) * 0.5;
  // drop-shoulder armhole seam: a closed curve around where the sleeve is set in
  float xs = 0.655 + 0.085 * smoothstep(0.0, 0.92, p.y);
  float arm = step(-0.06, p.y) * step(p.y, 0.98);
  seam += arm * teeLine(ax - xs, 0.0022);
  stitch += arm * teeStitch(ax - xs + 0.006, p.y + p.z, 0.001);
  // shoulder seam along the top, a little toward the back
  seam += smoothstep(0.86, 0.95, p.y) * step(ax, xs) * smoothstep(0.18, 0.26, ax) * teeLine(p.z + 0.03, 0.0022);
  // side seams from the armpit to the hem
  seam += step(p.y, -0.02) * smoothstep(0.5, 0.58, ax) * teeLine(p.z + 0.005, 0.002);
  seam *= body;
  stitch *= body;
  float h = -seam * 1.4 + stitch * 0.7 + collar * (rib - 0.5) * 0.9;
  tint *= (1.0 - seam * 0.22 - stitch * 0.08) * (1.0 - collar * 0.12 * (rfade - rib));
  return vec2(h, tint);
}
`;
// The photo projection (see the top of this file). teeW = how much of the photo shows.
const FRAG_PHOTO = /* glsl */ `
vec3 teeN = normalize(vObjN);
float teeOut = gl_FrontFacing ? 1.0 : 0.0;
vec3 teeNV = teeN * (teeOut * 2.0 - 1.0); // the side of the cloth this fragment shows
float teePart = floor(vExtra.b * 255.0 + 0.5);
vec2 teeD = teeDetail(vObj, teePart);
vec2 teeUV = vObj.xy / ${SIZE.toFixed(2)} + 0.5;
vec2 teeUF = vec2(teeUV.x * 0.5, teeUV.y);
vec2 teeUB = teeUF + vec2(0.5, 0.0);
float teeDF = texture2D(uDepth, teeUF).r * ${(2 * Z0).toFixed(2)} - ${Z0.toFixed(2)};
float teeDB = ${Z0.toFixed(2)} - texture2D(uDepth, teeUB).r * ${(2 * Z0).toFixed(2)};
float teeVF = smoothstep(0.045, 0.02, teeDF - vObj.z);
float teeVB = smoothstep(0.045, 0.02, vObj.z - teeDB);
float teeWF = smoothstep(-0.15, 0.15, teeNV.z);
vec4 teePF = texture2D(uPhoto, teeUF);
vec4 teePB = texture2D(uPhoto, teeUB);
float teeAF = teePF.a * teeVF * teeWF;
float teeAB = teePB.a * teeVB * (1.0 - teeWF);
// inside the shirt only the neck is in the photos (the label, the inside of the back);
// the hem and cuff rims are too thin to project onto
float teeIn = max(teeOut, step(0.85, vObj.y));
float teeRim = step(0.5, teePart) * (1.0 - step(1.5, teePart));
float teeW = clamp(teeAF + teeAB, 0.0, 1.0) * smoothstep(0.26, 0.6, abs(teeNV.z)) * teeIn * (1.0 - teeRim) * uHasPhoto;
vec3 teePhoto = (teePF.rgb * teeAF + teePB.rgb * teeAB) / max(teeAF + teeAB, 1e-4);
teePhoto += uLift * (1.0 - teePhoto);
vec3 teePlain = uFabric * teeD.y * mix(0.8, 1.0, teeOut);
diffuseColor.rgb = mix(teePlain, teePhoto, teeW);
`;

function makeMaterial(env) {
  const uniforms = {
    uPhoto: { value: null },
    uDepth: { value: null },
    uFabric: { value: new THREE.Color('#222') },
    uLift: { value: new THREE.Color(0, 0, 0) },
    uSheen: { value: new THREE.Color(0, 0, 0) },
    uHasPhoto: { value: 0 },
    uHem: { value: -1.218 },
    uCuff: { value: new THREE.Vector4(0.885, 0.045, 0.506, -0.863) },
    uNeck: { value: new THREE.Vector4(0.345, 0.25, -0.02, 0) },
  };
  const material = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.92,
    metalness: 0,
    side: THREE.DoubleSide,
    envMap: env,
    envMapIntensity: 0.6,
  });
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;\nvObjN = objectNormal;\nvExtra = aExtra;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_PARS + FRAG_DETAIL)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + FRAG_PHOTO)
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
        {
          float teeH = teeD.x * 0.0011 * (1.0 - teeW);
          normal = teePerturb(-vViewPosition, normal, vec2(dFdx(teeH), dFdy(teeH)), faceDirection);
        }`,
      )
      .replace(
        '#include <aomap_fragment>',
        /* glsl */ `#include <aomap_fragment>
        {
          // baked occlusion outside; inside, the light that gets in through the openings. The photo
          // already carries its own fine shading, so it takes only part of it.
          float teeAo = mix(vExtra.g, vExtra.r, teeOut);
          teeAo = mix(teeAo, 1.0, 0.45 * teeW);
          reflectedLight.indirectDiffuse *= teeAo;
          reflectedLight.indirectSpecular *= teeAo;
          reflectedLight.directDiffuse *= mix(vExtra.g * 0.6, mix(1.0, teeAo, 0.55), teeOut);
          reflectedLight.directSpecular *= teeAo * teeOut;
          // the fuzz of cotton: a pale veil toward the silhouette
          float teeFv = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
          reflectedLight.indirectSpecular += uSheen * (teeFv * teeFv * teeFv) * teeAo * teeOut;
        }`,
      );
  };
  material.customProgramCacheKey = () => 'monk-tee-2';
  return { material, uniforms };
}

// One tee that can switch between designs. Loads are cached per renderer. sharp: designs that
// are seen up close, which always load the full-size photos.
export function createTee(renderer, { sharp = [] } = {}) {
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room, 0.04).texture;
  room.dispose?.();
  pmrem.dispose();
  const { material, uniforms } = makeMaterial(env);
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
  const group = new THREE.Group();
  group.add(mesh);
  const cache = new Map();
  let shown = null;

  const ready = loadGarment().then(({ geo, meta }) => {
    mesh.geometry = geo;
    uniforms.uDepth.value = bakeDepth(renderer, geo);
    uniforms.uHem.value = meta.hemY;
    uniforms.uCuff.value.set(...meta.cuff);
    uniforms.uNeck.value.set(meta.neck.rx, meta.neck.rz, meta.neck.zc, 0);
  });

  // a colour added in the admin wears the prints of a built-in one, dyed
  const picture = (key, added) =>
    added
      ? dyed(atlasUrl(`${key.split('-')[0]}-${baseOf(added.print)}`, sharp.includes(key)), added.hex, added.print)
      : loadImage(atlasUrl(key, sharp.includes(key)));
  function load(key) {
    const color = colorById[key.slice(key.indexOf('-') + 1)];
    const added = color?.custom ? color : null;
    if (!cache.has(key))
      cache.set(
        key,
        Promise.all([picture(key, added), loadFabrics(), ready]).then(([img, fab]) => {
          const tex = new THREE.Texture(img);
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = aniso;
          tex.needsUpdate = true;
          renderer.initTexture(tex); // upload now, so a later swap never stalls a frame
          const fabric = added ? new THREE.Color(added.hex) : new THREE.Color().setRGB(...(fab[key] || [40, 40, 40]).map((v) => v / 255), THREE.SRGBColorSpace);
          // the product photos are exposed dark: real black and navy cotton reflect a little more
          const lum = fabric.r * 0.2126 + fabric.g * 0.7152 + fabric.b * 0.0722;
          const photo = fabric.clone();
          if (lum < 0.028) fabric.multiplyScalar(0.028 / Math.max(lum, 1e-4));
          // the photo is lifted by the same amount where it shows the fabric (less on light prints)
          const lift = fabric.clone().sub(photo);
          return { tex, fabric, lift };
        }),
      );
    return cache.get(key);
  }
  // Swap in a loaded design right away (false if it is still loading).
  function showNow(key) {
    if (key === shown) return true;
    const p = cache.get(key);
    if (!p || !p.done) return false;
    const r = p.done;
    uniforms.uPhoto.value = r.tex;
    uniforms.uHasPhoto.value = 1;
    uniforms.uFabric.value.copy(r.fabric);
    uniforms.uLift.value.copy(r.lift);
    // cotton fuzz: a pale veil, which shows most on dark colours
    const lum = r.fabric.r * 0.2126 + r.fabric.g * 0.7152 + r.fabric.b * 0.0722;
    uniforms.uSheen.value
      .copy(r.fabric)
      .lerp(new THREE.Color(1, 1, 1), 0.5)
      .multiplyScalar(0.3 - 0.18 * Math.min(1, lum * 2));
    shown = key;
    return true;
  }
  async function show(key) {
    const p = load(key);
    p.done = await p;
    showNow(key);
  }
  function preload(keys) {
    return Promise.all(keys.map((k) => load(k).then((r) => ((cache.get(k).done = r), r))));
  }
  const fabricOf = (key) => cache.get(key)?.done?.fabric;
  // Build the shaders off the main thread where the browser can, before the first frame needs them.
  const warm = (scene, camera) =>
    renderer.extensions.has('KHR_parallel_shader_compile')
      ? renderer.compileAsync(scene, camera).catch(() => {})
      : Promise.resolve();
  return {
    group,
    mesh,
    material,
    load,
    show,
    showNow,
    preload,
    fabricOf,
    warm,
    shown: () => shown,
  };
}
