// Hero: a live WebGL mountain range at dusk. Slow drone drift, falling snow, mist, stars.
import * as THREE from 'three';
import { simplex2, smoothstep } from './noise.js';

export function initHero(canvas, { reduced = false } = {}) {
  const mobile = matchMedia('(max-width: 760px)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !mobile, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const fogColor = new THREE.Color('#5d3f40');
  scene.fog = new THREE.FogExp2(fogColor, 0.0031);

  const camera = new THREE.PerspectiveCamera(48, 1, 0.5, 2000);
  const sunDir = new THREE.Vector3(0.24, 0.17, -1).normalize();

  // ---- sky dome ---------------------------------------------------------
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(1000, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        sunDir: { value: sunDir },
        cTop: { value: new THREE.Color('#06070c') },
        cMid: { value: new THREE.Color('#2b1c26') },
        cHor: { value: new THREE.Color('#d8642c') },
        cSun: { value: new THREE.Color('#ff8a3d') },
        uTime: { value: 0 },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        uniform vec3 sunDir, cTop, cMid, cHor, cSun; uniform float uTime; varying vec3 vDir;
        void main(){
          vec3 d = normalize(vDir);
          float h = d.y;
          float s = max(dot(d, sunDir), 0.0);
          float side = 0.55 + 0.45 * max(dot(normalize(vec2(d.x, d.z)), normalize(vec2(sunDir.x, sunDir.z))), 0.0);
          vec3 col = mix(cHor * side, cMid, smoothstep(-0.03, 0.2, h));
          col = mix(col, cTop, smoothstep(0.16, 0.62, h));
          col += cSun * pow(s, 5.0) * 0.45;
          col += cSun * pow(s, 48.0) * (0.9 + 0.08 * sin(uTime * 0.7));
          col = mix(col, vec3(1.0, 0.66, 0.36) * 1.6, smoothstep(0.9972, 0.9978, s));
          col *= mix(0.35, 1.0, smoothstep(-0.3, 0.0, h));
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  scene.add(sky);

  // ---- stars --------------------------------------------------------------
  {
    const n = mobile ? 500 : 1100;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const th = Math.random() * Math.PI * 2;
      const y = 0.22 + Math.random() * 0.78;
      const r = Math.sqrt(1 - y * y);
      pos.set([Math.cos(th) * r * 900, y * 900, Math.sin(th) * r * 900], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const stars = new THREE.Points(
      g,
      new THREE.PointsMaterial({ color: '#f7efe2', size: mobile ? 1.6 : 1.4, sizeAttenuation: false, transparent: true, opacity: 0.75, fog: false, depthWrite: false }),
    );
    sky.add(stars);
  }

  // ---- terrain -------------------------------------------------------------
  const noise = simplex2(1337);
  const noise2 = simplex2(4242);
  const ridged = (x, z) => {
    let sum = 0, amp = 0.5, f = 1, w = 1;
    for (let o = 0; o < 6; o++) {
      let n = 1 - Math.abs(noise(x * f, z * f));
      n *= n;
      n *= w;
      w = Math.min(1, Math.max(0, n * 2));
      sum += n * amp;
      f *= 2.03;
      amp *= 0.5;
    }
    return sum;
  };
  const gauss = (x, z, cx, cz, rx, rz) => Math.exp(-(((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2));
  const heightAt = (x, z) => {
    const d = -z; // distance ahead of the camera
    const ax = Math.abs(x);
    const near = smoothstep(-20, 110, d); // valley floor → foothills
    const far = smoothstep(110, 250, d); // high range
    const side = smoothstep(50, 200, ax);
    const r = ridged(x * 0.0062, z * 0.0062);
    let h = 5 * noise2(x * 0.012, z * 0.012) * (0.3 + near);
    h += r * 24 * Math.max(near, side * 0.8);
    h += r * 62 * Math.max(far, side * 0.55);
    const detail = 0.72 + 0.56 * r;
    h += 135 * gauss(x, z, -6, -265, 70, 55) * detail; // hero peak behind the logo
    h += 85 * gauss(x, z, -125, -230, 65, 50) * detail;
    h += 78 * gauss(x, z, 130, -215, 60, 50) * detail;
    h += 50 * gauss(x, z, 215, -160, 70, 60) * detail;
    h += 46 * gauss(x, z, -220, -150, 70, 60) * detail;
    return h - 6;
  };

  const SX = mobile ? 150 : 260, SZ = mobile ? 120 : 200;
  const geo = new THREE.PlaneGeometry(620, 460, SX, SZ);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, -150);
  const P = geo.attributes.position;
  for (let i = 0; i < P.count; i++) P.setY(i, heightAt(P.getX(i), P.getZ(i)));
  geo.computeVertexNormals();
  const N = geo.attributes.normal;
  const col = new Float32Array(P.count * 3);
  const rockA = new THREE.Color('#231d1a'), rockB = new THREE.Color('#4a3d35'), snow = new THREE.Color('#ebe5dc');
  const c = new THREE.Color();
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    const ny = N.getY(i);
    const n = noise2(x * 0.05, z * 0.05);
    c.copy(rockA).lerp(rockB, 0.5 + 0.5 * n);
    const snowLine = 52 + n * 14 - smoothstep(-60, -260, z) * 10;
    const sAmt = smoothstep(snowLine - 10, snowLine + 12, y) * smoothstep(0.42, 0.78, ny);
    c.lerp(snow, sAmt);
    c.multiplyScalar(0.45 + 0.55 * smoothstep(-6, 30, y));
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 }));
  scene.add(terrain);

  // ---- light --------------------------------------------------------------
  const sun = new THREE.DirectionalLight('#ff9550', 3.2);
  sun.position.copy(sunDir).multiplyScalar(400);
  scene.add(sun);
  const moon = new THREE.DirectionalLight('#8ea2d6', 0.75);
  moon.position.set(-200, 160, 260);
  scene.add(moon);
  scene.add(new THREE.HemisphereLight('#41507a', '#140d0b', 0.65));

  // ---- mist layers --------------------------------------------------------------
  const mistTex = (() => {
    const cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 256;
    const g = cv.getContext('2d');
    const img = g.createImageData(512, 256);
    const nz = simplex2(99);
    for (let y = 0; y < 256; y++)
      for (let x = 0; x < 512; x++) {
        let v = 0, a = 0.5, f = 1 / 90;
        for (let o = 0; o < 4; o++) {
          v += a * nz(x * f, y * f * 1.6);
          a *= 0.5;
          f *= 2;
        }
        const edge = Math.sin((Math.PI * y) / 256) ** 1.6 * Math.min(1, Math.min(x, 512 - x) / 120);
        const al = Math.max(0, v * 0.9 + 0.25) * edge;
        const k = (y * 512 + x) * 4;
        img.data[k] = 255;
        img.data[k + 1] = 214;
        img.data[k + 2] = 190;
        img.data[k + 3] = Math.min(255, al * 255);
      }
    g.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const mists = [];
  [[-140, 22, 0.32, 560], [-200, 40, 0.24, 700], [-90, 12, 0.22, 420]].forEach(([z, y, o, w], i) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, w * 0.22),
      new THREE.MeshBasicMaterial({ map: mistTex, transparent: true, opacity: o, depthWrite: false, fog: true, color: i === 1 ? '#ffb38a' : '#c9a4a0' }),
    );
    m.position.set((i - 1) * 40, y, z);
    m.userData.speed = 1.2 + i * 0.6;
    scene.add(m);
    mists.push(m);
  });

  // ---- snow (animated in the vertex shader) -------------------------------------
  const flakes = mobile ? 600 : 1500;
  const sp = new Float32Array(flakes * 3);
  const sd = new Float32Array(flakes);
  for (let i = 0; i < flakes; i++) {
    sp.set([(Math.random() - 0.5) * 160, Math.random() * 90, (Math.random() - 0.5) * 160], i * 3);
    sd[i] = Math.random();
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  sg.setAttribute('seed', new THREE.BufferAttribute(sd, 1));
  const snowMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uPx: { value: renderer.getPixelRatio() } },
    vertexShader: `
      attribute float seed; uniform float uTime, uPx; uniform vec3 uCam; varying float vA;
      void main(){
        vec3 p = position;
        p.y = mod(p.y - uTime * (2.0 + seed * 3.0), 90.0);
        p.x += sin(uTime * 0.5 + seed * 20.0) * 3.0 + uTime * 1.5;
        p.x = mod(p.x + 80.0, 160.0) - 80.0;
        vec3 w = p + vec3(uCam.x, uCam.y - 30.0, uCam.z - 60.0);
        vec4 mv = modelViewMatrix * vec4(w, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (0.9 + seed * 1.6) * uPx * (90.0 / -mv.z);
        vA = smoothstep(150.0, 20.0, -mv.z) * (0.35 + seed * 0.5);
      }`,
    fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(1.0, 0.95, 0.9, vA * smoothstep(0.5, 0.0, d)); }`,
  });
  const snowPts = new THREE.Points(sg, snowMat);
  snowPts.frustumCulled = false;
  scene.add(snowPts);

  // ---- motion -------------------------------------------------------------
  let progress = 0;
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  const onMove = (e) => {
    mouse.tx = (e.clientX / innerWidth) * 2 - 1;
    mouse.ty = (e.clientY / innerHeight) * 2 - 1;
  };
  window.addEventListener('pointermove', onMove, { passive: true });

  const look = new THREE.Vector3();
  const timer = new THREE.Timer();
  let t = 8;
  function frame() {
    timer.update();
    const dt = Math.min(timer.getDelta(), 0.05);
    if (!reduced) t += dt;
    mouse.x += (mouse.tx - mouse.x) * 0.04;
    mouse.y += (mouse.ty - mouse.y) * 0.04;
    const drift = 0.5 - 0.5 * Math.cos(t * 0.035);
    camera.position.set(
      Math.sin(t * 0.045) * 7 + mouse.x * 5,
      15 + Math.sin(t * 0.08) * 1.2 - mouse.y * 2 + progress * 34,
      70 - drift * 18 - progress * 46,
    );
    look.set(mouse.x * 8, 30 - progress * 6, -220);
    camera.lookAt(look);
    sky.position.copy(camera.position);
    sky.material.uniforms.uTime.value = t;
    snowMat.uniforms.uTime.value = t;
    snowMat.uniforms.uCam.value.copy(camera.position);
    for (const m of mists) {
      m.position.x = ((m.userData.base ??= m.position.x) + t * m.userData.speed + 300) % 600 - 300;
      m.lookAt(camera.position.x, m.position.y, camera.position.z);
    }
    renderer.render(scene, camera);
  }

  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w / h < 0.8 ? 62 : 48;
    camera.updateProjectionMatrix();
    if (reduced || !running) frame();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);

  let running = false;
  let visible = true;
  const sync = () => {
    const want = visible && !document.hidden && !reduced;
    if (want !== running) {
      running = want;
      renderer.setAnimationLoop(want ? frame : null);
      if (want) timer.update();
    }
  };
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    sync();
  });
  io.observe(canvas);
  document.addEventListener('visibilitychange', sync);
  resize();
  frame();
  sync();

  return {
    setProgress(p) {
      progress = p;
      if (!running) frame();
    },
    dispose() {
      renderer.setAnimationLoop(null);
      io.disconnect();
      ro.disconnect();
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('visibilitychange', sync);
      renderer.dispose();
    },
  };
}
