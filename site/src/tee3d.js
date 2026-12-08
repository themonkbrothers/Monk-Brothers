// 3D Studio: the real product tee (from the product photos), drag to turn.
import * as THREE from 'three';
import { addLights, createTee, keyOf, shadowMesh } from './teeModel.js';

export async function initStudio(container, initial) {
  const canvas = document.createElement('canvas');
  canvas.className = 'studio-canvas';
  canvas.setAttribute('aria-label', 'Interactive 3D T-shirt. Drag to turn it.');
  canvas.setAttribute('role', 'img');
  container.prepend(canvas);
  const mobile = matchMedia('(max-width: 760px)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  camera.position.set(0, 0, 6.2);
  addLights(scene);

  const tee = createTee(renderer);
  scene.add(tee.group);
  const shadow = shadowMesh();
  scene.add(shadow);
  const warming = tee.warm(scene, camera);

  let state = { ...initial };
  let token = 0;
  async function apply(next) {
    state = { ...state, ...next };
    tee.group.scale.set(state.gender === 'women' ? 0.94 : 1, 1, 1);
    const my = ++token;
    const key = keyOf(state.collection, state.color);
    await tee.load(key);
    if (my !== token) return;
    await tee.show(key);
    await warming;
    if (my !== token) return;
    if (!running) frame();
  }

  // ---- drag to turn -------------------------------------------------------
  let rotY = -0.5, rotX = 0.04, tY = rotY, tX = rotX;
  let dragging = false, lastX = 0, lastY = 0, idle = 0, vel = 0;
  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
    container.classList.add('grabbing');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    vel = dx * 0.011;
    tY += vel;
    tX = Math.max(-0.3, Math.min(0.3, tX + dy * 0.005));
    idle = 0;
  });
  const release = () => {
    dragging = false;
    container.classList.remove('grabbing');
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') tY -= 0.4;
    if (e.key === 'ArrowRight') tY += 0.4;
    idle = 0;
  });
  canvas.tabIndex = 0;

  const timer = new THREE.Timer();
  let t = 0;
  function frame() {
    timer.update();
    const dt = Math.min(timer.getDelta(), 0.05);
    t += dt;
    idle += dt;
    if (!dragging) {
      tY += vel;
      vel *= 0.92;
      if (idle > 3.5) tY += dt * 0.45;
      tX += (0.04 - tX) * 0.02;
    }
    rotY += (tY - rotY) * 0.12;
    rotX += (tX - rotX) * 0.12;
    tee.group.rotation.set(rotX, rotY, 0);
    tee.group.position.y = Math.sin(t * 1.2) * 0.035;
    shadow.material.opacity = 0.5 - tee.group.position.y * 2;
    renderer.render(scene, camera);
  }

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.position.z = 6.2 / Math.min(1, camera.aspect * 1.05);
    camera.updateProjectionMatrix();
    if (!running) frame();
  }
  let running = false, visible = false;
  const sync = () => {
    const want = visible && !document.hidden;
    if (want !== running) {
      running = want;
      renderer.setAnimationLoop(want ? frame : null);
      if (want) timer.update();
    }
  };
  new ResizeObserver(resize).observe(container);
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    sync();
  }).observe(container);
  document.addEventListener('visibilitychange', sync);

  await apply(state);
  resize();
  frame();

  return {
    set: apply,
    showSide(side) {
      const base = Math.round(tY / (Math.PI * 2)) * Math.PI * 2;
      tY = side === 'back' ? base + Math.PI : base;
      vel = 0;
      idle = -4;
    },
    nudge() {
      vel = 0.18;
      idle = 0;
    },
  };
}
