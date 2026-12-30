// "The tee, up close": a pinned scroll section that plays like a film. Scrolling scrubs a
// timeline that turns the real 3D tee, pushes into the chest logo, then turns through all
// four back prints and the four colours. Designs swap only while the tee is edge-on.
import * as THREE from 'three';
import gsap from 'gsap';
import { addLights, createTee, shadowMesh } from './teeModel.js';
import { createScenes } from './filmScenes.js';
import { BASE_COLORS } from './store.js';
import { COLLECTIONS, COLORS, CONFIG, offer, offerOn } from './data.js';
import { NUMBER, priceRange } from './offer.js';

const PI = Math.PI;
// A colour switched off in the admin is played in one that was added there, or in the first on sale.
const added = COLORS.filter((c) => c.custom && c !== COLORS[0]).map((c) => c.id);
const shown = (id) => (COLORS.some((c) => c.id === id) ? id : added.shift() || COLORS[0].id);
const first = COLORS.some((c) => c.id === BASE_COLORS[0].id) ? BASE_COLORS[0].id : COLORS[0].id;
const LOOKS = [
  ...COLLECTIONS.filter((c) => !c.custom).map((c) => `${c.id}-${first}`),
  ...BASE_COLORS.slice(1).map((c) => `wanderer-${shown(c.id)}`),
];
const LOGO = new THREE.Vector3(0.3, 0.62, 0.32); // chest logo on the model's front surface

// Which atlas is on the tee for a given turn: a new back print every full turn (swapped at the
// edge-on angle 3π/2 + 2πk), then a new colour every half turn after 7.5π.
function lookFor(rotY) {
  if (rotY < 7.5 * PI) return Math.max(0, Math.min(3, Math.floor((rotY - 1.5 * PI) / (2 * PI)) + 1));
  return 4 + Math.max(0, Math.min(2, Math.floor((rotY - 7.5 * PI) / PI)));
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function beats() {
  const c = Object.fromEntries(COLLECTIONS.map((x) => [x.id, x]));
  const now = priceRange();
  return [
    { word: 'MONK', k: '01 · The tee', h: 'Built heavy. Cut oversized.', p: 'Premium 220–240 GSM cotton, drop shoulders and a boxy body that holds its shape wash after wash.' },
    { word: 'THE MARK', k: '02 · The mark', h: 'THE inside the mountain.', p: 'The final Monk Brothers logo sits on the chest of every tee.' },
    ...['essential', 'wanderer', 'grind', 'roadster'].map((id, i) => ({
      word: c[id].short.toUpperCase(),
      k: `0${i + 3} · ${c[id].name}`,
      h: c[id].tag,
      p: c[id].blurb,
    })),
    { word: 'COLOURS', k: `07 · ${NUMBER[COLORS.length]} colour${COLORS.length === 1 ? '' : 's'}`, h: COLORS.length > 6 ? `${COLORS.slice(0, 5).map((c) => c.name + '.').join(' ')} And more.` : COLORS.map((c) => c.name + '.').join(' '), p: COLLECTIONS.some((c) => c.custom) ? 'Pick your design, then your colour.' : 'Every design comes in every colour, for men and for women.' },
    {
      word: now.from,
      k: `${offerOn() ? offer.name : 'The price'} · ${now.price}`,
      h: 'Pick yours.',
      p: `${now.every}${now.was ? ` (was ${now.was})` : ''}, sizes ${CONFIG.sizes[0]} to ${CONFIG.sizes[CONFIG.sizes.length - 1]}.`,
      cta: true,
    },
  ];
}

export async function initFilm(section, { reduced = false } = {}) {
  const pin = section.querySelector('.film-pin');
  const list = beats();
  section.querySelector('.film-bg').innerHTML =
    '<div class="film-scenes"></div><div class="film-scrim"></div>' +
    list.map((b, i) => `<span class="film-word" data-i="${i}">${esc(b.word)}</span>`).join('');
  section.querySelector('.film-caps').innerHTML = list
    .map(
      (b, i) => `<article class="film-cap" data-i="${i}"${i ? ' aria-hidden="true"' : ''}>
        <p class="film-k">${esc(b.k)}</p><h2 class="film-h">${esc(b.h)}</h2><p class="film-p">${esc(b.p)}</p>
        ${b.cta ? '<div class="film-cta"><a class="btn btn-fire" href="#shop">Shop the drop</a><a class="btn btn-ghost" href="#studio">Spin it yourself</a></div>' : ''}
      </article>`,
    )
    .join('');

  // ---- renderer -----------------------------------------------------------
  const canvas = section.querySelector('.film-canvas');
  const mobile = matchMedia('(max-width: 760px)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  // resolution: capped, and lowered for good if this GPU can't keep up (see frame)
  let dpr = Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 1.5);
  renderer.setPixelRatio(dpr);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
  addLights(scene);
  const tee = createTee(renderer, { sharp: [LOOKS[0]] }); // the push-in to the chest logo
  scene.add(tee.group);
  const shadow = shadowMesh();
  tee.group.add(shadow);

  await Promise.all([tee.show(LOOKS[0]), tee.warm(scene, camera)]);
  tee.preload(LOOKS.slice(1)).catch((e) => console.warn(e));

  // ---- the film: one timeline, scrubbed by scroll ---------------------------
  const P = { rotY: -0.75, rotX: 0.1, y: -0.45, s: 0.8, zoom: 0 };
  const tl = gsap.timeline({ defaults: { ease: 'power2.inOut' }, paused: true });
  tl.to(P, { rotY: 0, rotX: 0.03, y: 0, s: 1, duration: 1.1 }, 0)
    .to(P, { zoom: 1, rotY: 0.1, duration: 1.1 }, 1.3) // push into the chest logo
    .to(P, { zoom: 0, rotY: 0, duration: 0.9 }, 2.8)
    .to(P, { rotY: PI, duration: 1.1 }, 3.4) // the Essential back
    .to(P, { rotY: 3 * PI, duration: 1.4, ease: 'power1.inOut' }, 5.0) // Wanderer
    .to(P, { rotY: 5 * PI, duration: 1.4, ease: 'power1.inOut' }, 7.0) // Grind
    .to(P, { rotY: 7 * PI, duration: 1.4, ease: 'power1.inOut' }, 9.0) // Roadster
    .to(P, { rotY: 8 * PI, duration: 0.8 }, 11.0) // off-white
    .to(P, { rotY: 9 * PI, duration: 0.8 }, 12.2) // olive
    .to(P, { rotY: 10 * PI, duration: 0.8 }, 13.4) // navy
    .to(P, { s: 1.05, rotX: 0.06, duration: 0.8 }, 14.6)
    .to({}, { duration: 0.6 }, 15.4);
  const AT = [0, 1.25, 3.3, 5.45, 7.45, 9.45, 11.35, 14.5]; // captions arrive as their design swaps in (edge-on)
  const scenes = createScenes(section.querySelector('.film-scenes'), AT, tl.duration());
  const caps = [...section.querySelectorAll('.film-cap')];
  const words = [...section.querySelectorAll('.film-word')];
  caps.forEach((el, i) => {
    const w = words[i];
    const tin = AT[i], tout = AT[i + 1];
    if (i > 0) {
      tl.fromTo(el, { autoAlpha: 0, y: 46 }, { autoAlpha: 1, y: 0, duration: 0.45, ease: 'power3.out' }, tin);
      tl.fromTo(w, { autoAlpha: 0, scale: 0.92 }, { autoAlpha: 1, scale: 1, duration: 0.6, ease: 'power2.out' }, tin);
    }
    if (tout !== undefined) {
      tl.to(el, { autoAlpha: 0, y: -46, duration: 0.4, ease: 'power2.in' }, tout - 0.42);
      tl.to(w, { autoAlpha: 0, scale: 1.06, duration: 0.5, ease: 'power2.in' }, tout - 0.5);
    }
  });
  gsap.set(caps.slice(1), { autoAlpha: 0 });
  gsap.set(words.slice(1), { autoAlpha: 0 });

  const bar = section.querySelector('.film-bar i');
  const hint = section.querySelector('.film-hint');
  // The playhead is the scroll position itself, read every frame. The smooth scroller already
  // eases the scroll; easing the playhead again on top would trail it (felt as lag).
  let secTop = 0, run = 1, progress = 0;
  const measure = () => {
    const r = section.getBoundingClientRect();
    secTop = r.top + scrollY;
    run = Math.max(1, r.height - innerHeight);
  };
  measure();
  new ResizeObserver(measure).observe(document.body); // anything above growing or shrinking
  addEventListener('load', measure);

  // ---- frame loop (on GSAP's ticker, right after the smooth scroller moves the page) ----
  let zBase = 6.6, xShift = 0, yShift = 0;
  let t = 0, mx = 0, my = 0, lastCap = -1, lastBar = -1;
  let frames = 0, slow = 0;
  if (!mobile)
    pin.addEventListener('pointermove', (e) => {
      const r = pin.getBoundingClientRect();
      mx = (e.clientX - r.left) / r.width - 0.5;
      my = (e.clientY - r.top) / r.height - 0.5;
    });
  function frame(dt = 0) {
    t += dt;
    // a GPU that keeps missing frames gets fewer pixels (after the first second, which is busy)
    if (++frames > 60 && dt > 0) {
      slow = dt > 0.024 ? slow + 1 : Math.max(0, slow - 0.5);
      if (slow > 24 && dpr > 1) {
        dpr = Math.max(1, dpr - 0.25);
        renderer.setPixelRatio(dpr);
        slow = 0;
      }
    }
    progress = Math.min(1, Math.max(0, (scrollY - secTop) / run));
    tl.progress(progress);
    if (progress !== lastBar) {
      bar.style.transform = `scaleX(${progress})`;
      hint.style.opacity = String(Math.max(0, 1 - progress * 30));
      lastBar = progress;
    }
    const now = tl.time();
    let cap = 0;
    AT.forEach((at, i) => now >= at && (cap = i));
    if (cap !== lastCap) {
      caps.forEach((el, i) => el.setAttribute('aria-hidden', String(i !== cap)));
      lastCap = cap;
    }

    scenes.update(now, t);
    tee.showNow(LOOKS[lookFor(P.rotY)]);
    const float = reduced ? 0 : Math.sin(t * 1.1) * 0.04;
    const g = tee.group;
    g.scale.setScalar(P.s);
    g.rotation.set(P.rotX + my * 0.08, P.rotY + mx * 0.25, 0);
    g.position.set(xShift * (1 - P.zoom), yShift * (1 - P.zoom) + P.y + float, 0);
    shadow.material.opacity = 0.5 - float * 2;
    // camera pushes toward the logo as zoom goes 0 → 1
    const logo = LOGO.clone().multiplyScalar(P.s).applyEuler(g.rotation).add(g.position);
    const z = THREE.MathUtils.lerp(zBase, 2.1, P.zoom);
    camera.position.set(logo.x * P.zoom, logo.y * P.zoom, logo.z * P.zoom + z);
    renderer.render(scene, camera);
  }

  function resize() {
    const w = pin.clientWidth, h = pin.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const k = 2 * Math.tan(THREE.MathUtils.degToRad(15)); // visible height per unit distance
    if (w > 900) {
      zBase = 3.5 / (k * 1.0); // tee ~70% of the height
      xShift = Math.min(1.25, (zBase * k * camera.aspect) / 2 - 1.55); // right half of the screen
      yShift = 0;
    } else {
      zBase = Math.max(3.6 / k, 3.0 / (k * camera.aspect)); // fit the width, leave room for text
      xShift = 0;
      yShift = 0.18 * zBase * k; // tee in the upper part, captions below
    }
    // where the tee sits on screen, for the backdrops (px)
    const ppu = h / (zBase * k);
    scenes.layout(w, h, { x: w / 2 + xShift * ppu, y: h / 2 - yShift * ppu, h: 2.45 * ppu });
    measure();
  }
  new ResizeObserver(resize).observe(pin);
  resize();

  let running = false, visible = false;
  const tick = (_, dtMs) => frame(Math.min(dtMs / 1000, 0.05));
  const sync = () => {
    const want = visible && !document.hidden;
    if (want !== running) {
      running = want;
      if (want) gsap.ticker.add(tick);
      else gsap.ticker.remove(tick);
    }
  };
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    sync();
  }).observe(section);
  document.addEventListener('visibilitychange', sync);
  frame();
  section.classList.add('ready');
  return { tl };
}
