// Per-design backdrops for the scroll film, drawn as SVG and driven by the film's playhead:
// Essential = topographic contours, Wanderer = mountains under a rising sun, Grind = plate
// rings and an orange slash, Roadster = a winding road, Colours = the tee's own colour.
const PI = Math.PI;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (x) => 1 - Math.pow(1 - clamp(x), 3);
const lerp = (a, b, t) => a + (b - a) * t;
const f1 = (v) => v.toFixed(1);
const SAND = 'rgba(235,227,211,';
const FIRE = '#f26b1d';

function rng(seed) {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

const svg = (w, h, body) => `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">${body}</svg>`;
const draw = (d, stroke, width, extra = '') =>
  `<path d="${d}" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;

// ---- 0 · intro: a far ridge line and drifting dust ---------------------------------
function intro(w, h, T, r) {
  let d = '';
  for (let x = -20; x <= w + 20; x += 24) {
    const y = h * 0.84 - Math.abs(Math.sin(x * 0.004 + 1.3)) * h * 0.08 - Math.abs(Math.sin(x * 0.011)) * h * 0.03;
    d += (x < 0 ? 'M' : 'L') + f1(x) + ' ' + f1(y);
  }
  const dust = Array.from({ length: 26 }, () => ({ x: r() * w, y: r() * h, s: 6 + r() * 14, z: 0.6 + r() * 1.6, p: r() * 6.3 }));
  return {
    html: svg(w, h, `<path d="${d}" fill="none" stroke="${SAND}.12)" stroke-width="1.2"/>` + dust.map((p) => `<circle r="${f1(p.z)}" fill="${SAND}.22)"/>`).join('')),
    bind(el) {
      const dots = el.querySelectorAll('circle');
      return (e, l, t) => {
        dust.forEach((p, i) => {
          const y = (((p.y - t * p.s) % h) + h) % h;
          dots[i].setAttribute('cx', f1(p.x + Math.sin(t * 0.5 + p.p) * 10));
          dots[i].setAttribute('cy', f1(y));
        });
      };
    },
  };
}

// ---- 1 · the mark: the logo's mountain line drawn big behind the chest ---------------
function mark(w, h, T) {
  const S = T.h * 1.5, cx = T.x, cy = T.y - T.h * 0.06;
  const pts = [[-0.62, 0.2], [-0.3, -0.1], [-0.18, 0.01], [0.04, -0.3], [0.62, 0.2]];
  const d = pts.map(([x, y], i) => (i ? 'L' : 'M') + f1(cx + x * S) + ' ' + f1(cy + y * S)).join('');
  const d2 = pts.map(([x, y], i) => (i ? 'L' : 'M') + f1(cx + x * S * 1.12) + ' ' + f1(cy + 26 + y * S * 1.12)).join('');
  return {
    html: svg(w, h, draw(d, FIRE, 2.4, 'opacity=".75"') + draw(d2, `${SAND}.14)`, 1.2)),
    bind(el) {
      const [a, b] = el.querySelectorAll('path');
      return (e) => {
        a.setAttribute('stroke-dashoffset', f1(1 - ease(e * 1.2)));
        b.setAttribute('stroke-dashoffset', f1(1 - ease(e * 1.2 - 0.15)));
      };
    },
  };
}

// ---- 2 · Essential: topographic contours that bunch into a hill around the tee ---------
function topo(w, h, T, r) {
  const N = 17;
  const lines = [];
  for (let j = 0; j < N; j++) {
    const base = h * (0.04 + (j / (N - 1)) * 0.94);
    const a1 = 8 + r() * 14, k1 = ((1.2 + r() * 1.4) * 2 * PI) / w, p1 = r() * 6.3;
    const a2 = 4 + r() * 7, k2 = ((3.5 + r() * 3) * 2 * PI) / w, p2 = r() * 6.3;
    let d = '';
    for (let x = -20; x <= w + 20; x += 14) {
      const hill = Math.exp(-((x - T.x) ** 2) / (2 * (T.h * 0.6) ** 2));
      const y = base + a1 * Math.sin(x * k1 + p1) + a2 * Math.sin(x * k2 + p2) - hill * (base - T.y) * 0.32;
      d += (x < 0 ? 'M' : 'L') + f1(x) + ' ' + f1(y);
    }
    lines.push(j === 6 || j === 11 ? draw(d, FIRE, 1.8, 'opacity=".7"') : draw(d, `${SAND}.13)`, 1.2));
  }
  return {
    html: svg(w, h, `<g>${lines.join('')}</g>`),
    bind(el) {
      const g = el.querySelector('g');
      const ps = el.querySelectorAll('path');
      return (e, l) => {
        ps.forEach((p, j) => p.setAttribute('stroke-dashoffset', f1(1 - ease(e * 1.5 - j * 0.03))));
        g.setAttribute('transform', `translate(0 ${f1(20 - l * 50)})`);
      };
    },
  };
}

// ---- 3 · Wanderer: layered ranges, snow caps, pines and an orange sun --------------------
function ridge(w, h, r, baseY, amp, peaks, jag, tweak) {
  const pk = Array.from({ length: peaks }, (_, i) => ({
    x: ((i + 0.2 + r() * 0.6) / peaks) * (w + 200) - 100,
    hgt: 0.55 + r() * 0.45,
    wid: (w / peaks) * (0.55 + r() * 0.5),
  }));
  if (tweak) tweak(pk);
  const pts = [];
  for (let x = -60; x <= w + 60; x += 12) {
    let v = 0.18;
    for (const p of pk) v = Math.max(v, p.hgt * (1 - Math.abs(x - p.x) / p.wid));
    pts.push([x, baseY - amp * (v + (r() - 0.5) * jag)]);
  }
  return { pk, pts };
}
const poly = (pts, h) => `M${f1(pts[0][0])} ${f1(h + 20)}` + pts.map(([x, y]) => `L${f1(x)} ${f1(y)}`).join('') + `L${f1(pts[pts.length - 1][0])} ${f1(h + 20)}Z`;

function wander(w, h, T, r) {
  // narrow (portrait) screens get fewer, lower peaks so the ranges don't turn into spikes
  const tall = Math.min(1, w / (h * 1.1)), few = w < 700;
  const amp = h * 0.36 * tall;
  // the tallest far peak stands just behind the tee
  const far = ridge(w, h, r, h * 0.7, amp, few ? 2 : 4, 0.05, (pk) => Object.assign(pk[0], { x: T.x - T.h * 0.35, hgt: 1 }));
  const mid = ridge(w, h, r, h * 0.8, h * 0.18 * tall, few ? 3 : 6, 0.12);
  const near = ridge(w, h, r, h * 0.93, h * 0.07 * Math.max(tall, 0.6), few ? 5 : 9, 0.2);
  // cap only the peaks that form the skyline (a lower one inside a bigger mountain would float)
  const ridgeAt = (x) => far.pk.reduce((v, p) => Math.max(v, p.hgt * (1 - Math.abs(x - p.x) / p.wid)), 0.18);
  const snow = far.pk
    .filter((p) => p.hgt > 0.6 && p.hgt >= ridgeAt(p.x) - 1e-6)
    .map((p) => {
      const ty = h * 0.7 - amp * p.hgt;
      const dy = amp * p.hgt * 0.2, dx = (p.wid * dy) / (amp * p.hgt);
      return `M${f1(p.x)} ${f1(ty)}L${f1(p.x + dx)} ${f1(ty + dy)}L${f1(p.x + dx * 0.4)} ${f1(ty + dy * 0.75)}L${f1(p.x)} ${f1(ty + dy * 1.05)}L${f1(p.x - dx * 0.45)} ${f1(ty + dy * 0.7)}L${f1(p.x - dx)} ${f1(ty + dy)}Z`;
    })
    .join('');
  let pines = '';
  for (let i = 0; i < 34; i++) {
    const x = r() * w, s = (0.5 + r()) * h * 0.05;
    const base = near.pts[clamp(Math.round((x + 60) / 12), 0, near.pts.length - 1)][1] + 6;
    pines += `M${f1(x)} ${f1(base - s * 2.1)}L${f1(x + s * 0.32)} ${f1(base - s * 1.3)}L${f1(x + s * 0.2)} ${f1(base - s * 1.3)}L${f1(x + s * 0.5)} ${f1(base - s * 0.55)}L${f1(x + s * 0.3)} ${f1(base - s * 0.55)}L${f1(x + s * 0.62)} ${f1(base)}L${f1(x - s * 0.62)} ${f1(base)}L${f1(x - s * 0.3)} ${f1(base - s * 0.55)}L${f1(x - s * 0.5)} ${f1(base - s * 0.55)}L${f1(x - s * 0.2)} ${f1(base - s * 1.3)}L${f1(x - s * 0.32)} ${f1(base - s * 1.3)}Z`;
  }
  const R = T.h * 0.2;
  const sun = { x: T.x + T.h * 0.12, y0: h * 0.7 + R * 1.2, y1: T.y - T.h * 0.3 };
  return {
    html: svg(
      w,
      h,
      `<defs><radialGradient id="fs-halo"><stop offset="0" stop-color="${FIRE}" stop-opacity=".42"/><stop offset="1" stop-color="${FIRE}" stop-opacity="0"/></radialGradient>
       <linearGradient id="fs-sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff9a4d"/><stop offset="1" stop-color="#e2561a"/></linearGradient></defs>
       <g class="s"><circle r="${f1(R * 2.6)}" fill="url(#fs-halo)"/><circle r="${f1(R)}" fill="url(#fs-sun)"/></g>
       <g class="l0"><path d="${poly(far.pts, h)}" fill="#3a2b20"/><path d="${snow}" fill="${SAND}.42)"/></g>
       <g class="l1"><path d="${poly(mid.pts, h)}" fill="#241b15"/></g>
       <g class="l2"><path d="${poly(near.pts, h)}" fill="#100d0b"/><path d="${pines}" fill="#100d0b"/></g>`,
    ),
    bind(el) {
      const s = el.querySelector('.s'), L = [0, 1, 2].map((i) => el.querySelector('.l' + i));
      return (e, l) => {
        const k = ease(e * 1.1 - 0.1);
        s.setAttribute('transform', `translate(${f1(sun.x - l * 20)} ${f1(lerp(sun.y0, sun.y1, k))})`);
        [44, 90, 150].forEach((dy, i) => L[i].setAttribute('transform', `translate(${f1(-l * [12, 26, 48][i])} ${f1((1 - ease(e * 1.3 - i * 0.08)) * dy)})`));
      };
    },
  };
}

// ---- 4 · Grind: plate rings around the tee and an orange slash ---------------------------
function grind(w, h, T) {
  const radii = [0.38, 0.46, 0.55, 0.66, 0.8, 0.98].map((k) => k * T.h);
  const widths = [14, 2, 26, 1.5, 7, 1.2];
  const alphas = [0.07, 0.14, 0.05, 0.16, 0.08, 0.12];
  const rings = radii
    .map((rr, i) => `<circle cx="${f1(T.x)}" cy="${f1(T.y)}" r="${f1(rr)}" fill="none" stroke="${SAND}${alphas[i]})" stroke-width="${widths[i]}"${i === 3 || i === 5 ? ` stroke-dasharray="${i === 3 ? '3 14' : '40 18'}"` : ''}/>`)
    .join('');
  const arc = `<circle cx="${f1(T.x)}" cy="${f1(T.y)}" r="${f1(radii[4])}" fill="none" stroke="${FIRE}" stroke-width="7" stroke-opacity=".8" pathLength="1" stroke-dasharray=".16 .84" stroke-linecap="round"/>`;
  // a brushy slash: a fat tapered stroke plus a few thin grit strokes alongside
  const ax = -0.05 * w, ay = h * 0.86, bx = w * 1.05, by = h * 0.5;
  const nx = -(by - ay), ny = bx - ax, nl = Math.hypot(nx, ny);
  const off = (k) => [(nx / nl) * k, (ny / nl) * k];
  const thick = h * 0.05;
  const [ox, oy] = off(thick);
  const slash = `M${f1(ax)} ${f1(ay)}Q${f1((ax + bx) / 2 + ox)} ${f1((ay + by) / 2 + oy)} ${f1(bx)} ${f1(by)}Q${f1((ax + bx) / 2 - ox * 0.2)} ${f1((ay + by) / 2 - oy * 0.2)} ${f1(ax)} ${f1(ay)}Z`;
  let grit = '';
  for (const k of [-0.9, -0.5, 1.4, 1.9]) {
    const [gx, gy] = off(thick * k);
    grit += `M${f1(ax + (bx - ax) * 0.12 + gx)} ${f1(ay + (by - ay) * 0.12 + gy)}L${f1(ax + (bx - ax) * (0.7 + k * 0.05) + gx)} ${f1(ay + (by - ay) * (0.7 + k * 0.05) + gy)}`;
  }
  return {
    html: svg(
      w,
      h,
      `<defs><clipPath id="fs-cut"><rect x="0" y="0" width="0" height="${h}"/></clipPath></defs>
       <g class="rg">${rings}${arc}</g>
       <g clip-path="url(#fs-cut)"><path d="${slash}" fill="${FIRE}" opacity=".78"/><path d="${grit}" stroke="${FIRE}" stroke-width="2.4" opacity=".5" fill="none" stroke-linecap="round"/></g>`,
    ),
    bind(el) {
      const rg = el.querySelector('.rg'), cut = el.querySelector('#fs-cut rect');
      const cs = el.querySelectorAll('.rg circle');
      return (e, l, t) => {
        const k = ease(e * 1.2);
        rg.setAttribute('transform', `translate(${f1(T.x)} ${f1(T.y)}) scale(${(0.82 + 0.18 * k).toFixed(3)}) translate(${f1(-T.x)} ${f1(-T.y)})`);
        rg.setAttribute('opacity', k.toFixed(3));
        cs[3].setAttribute('transform', `rotate(${f1(t * 6 + l * 50)} ${f1(T.x)} ${f1(T.y)})`);
        cs[5].setAttribute('transform', `rotate(${f1(-t * 4 - l * 30)} ${f1(T.x)} ${f1(T.y)})`);
        cs[6].setAttribute('transform', `rotate(${f1(-90 + l * 140)} ${f1(T.x)} ${f1(T.y)})`);
        cut.setAttribute('width', f1(w * ease(e * 1.4 - 0.25)));
      };
    },
  };
}

// ---- 5 · Roadster: a winding road to the horizon, the centre dashes rushing past ----------
function road(w, h, T) {
  const yH = Math.min(h * 0.62, T.y + T.h * 0.16);
  const cxAt = (a) => T.x + w * (0.22 * a * (1 - a) - 0.12 * a * a); // a: 0 horizon → 1 bottom
  const hw = (a) => 2 + a * Math.max(w * 0.36, h * 0.3);
  const yAt = (a) => yH + a * (h - yH + 40);
  const L = [], Rr = [];
  for (let i = 0; i <= 28; i++) {
    const a = i / 28;
    L.push([cxAt(a) - hw(a), yAt(a)]);
    Rr.push([cxAt(a) + hw(a), yAt(a)]);
  }
  const edge = (pts) => pts.map(([x, y], i) => (i ? 'L' : 'M') + f1(x) + ' ' + f1(y)).join('');
  const surface = edge(L) + Rr.reverse().map(([x, y]) => `L${f1(x)} ${f1(y)}`).join('') + 'Z';
  Rr.reverse();
  let hills = '';
  for (let x = -20; x <= w + 20; x += 18) {
    const y = yH - Math.abs(Math.sin(x * 0.006 + 0.8)) * h * 0.07 - Math.abs(Math.sin(x * 0.017 + 2)) * h * 0.025;
    hills += (x < 0 ? 'M' : 'L') + f1(x) + ' ' + f1(y);
  }
  const N = 16;
  return {
    html: svg(
      w,
      h,
      `<defs><linearGradient id="fs-road" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#151416" stop-opacity=".2"/><stop offset="1" stop-color="#141316" stop-opacity=".95"/></linearGradient>
       <linearGradient id="fs-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${FIRE}" stop-opacity="0"/><stop offset="1" stop-color="${FIRE}" stop-opacity=".16"/></linearGradient></defs>
       <rect x="0" y="${f1(yH - h * 0.3)}" width="${w}" height="${f1(h * 0.3)}" fill="url(#fs-sky)"/>
       <path d="${hills}" fill="none" stroke="${SAND}.2)" stroke-width="1.2"/>
       <g class="rd"><path d="${surface}" fill="url(#fs-road)"/>
       <path d="${edge(L)}" fill="none" stroke="${FIRE}" stroke-opacity=".55" stroke-width="2"/>
       <path d="${edge(Rr)}" fill="none" stroke="${FIRE}" stroke-opacity=".55" stroke-width="2"/>
       ${Array.from({ length: N }, () => `<polygon fill="${SAND}.7)"/>`).join('')}</g>`,
    ),
    bind(el) {
      const rd = el.querySelector('.rd');
      const dashes = el.querySelectorAll('polygon');
      const at = (s) => (1 - s) / (1 + 5 * s); // depth s (0 near … 1 far) → screen a
      return (e, l, t) => {
        rd.setAttribute('transform', `translate(0 ${f1((1 - ease(e * 1.3)) * h * 0.4)})`);
        dashes.forEach((p, k) => {
          const s0 = (((k / N - t * 0.22 - l * 1.2) % 1) + 1) % 1;
          const a0 = at(s0), a1 = at(Math.min(1, s0 + 0.022));
          const w0 = 1 + a0 * w * 0.006, w1 = 1 + a1 * w * 0.006;
          const x0 = cxAt(a0), x1 = cxAt(a1), y0 = yAt(a0), y1 = yAt(a1);
          p.setAttribute('points', `${f1(x0 - w0)},${f1(y0)} ${f1(x0 + w0)},${f1(y0)} ${f1(x1 + w1)},${f1(y1)} ${f1(x1 - w1)},${f1(y1)}`);
        });
      };
    },
  };
}

// ---- 6 · Colours: the backdrop takes on each colour as the tee swaps into it --------------
function colours(w, h, T) {
  const tints = [
    ['#8c8c96', 0.12], // black
    ['#e4d9c3', 0.3], // off-white
    ['#6c7a3a', 0.6], // olive
    ['#33508f', 0.6], // navy
  ];
  return {
    html: svg(
      w,
      h,
      `<defs>${tints
        .map(([c, a], i) => `<radialGradient id="fs-c${i}"><stop offset="0" stop-color="${c}" stop-opacity="${a}"/><stop offset=".55" stop-color="${c}" stop-opacity="${a * 0.35}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`)
        .join('')}</defs>` + tints.map((_, i) => `<ellipse cx="${f1(T.x)}" cy="${f1(T.y)}" rx="${f1(Math.max(w, h) * 0.62)}" ry="${f1(Math.max(w, h) * 0.5)}" fill="url(#fs-c${i})" opacity="0"/>`).join(''),
    ),
    bind(el) {
      const es = el.querySelectorAll('ellipse');
      const SW = [11.4, 12.6, 13.8]; // the half-turns where the colour swaps (tee edge-on)
      return (e, l, t, now) => {
        const w8 = [1, 0, 0, 0];
        SW.forEach((at, i) => {
          const k = clamp((now - at + 0.3) / 0.6);
          w8[i] *= 1 - k;
          w8[i + 1] = k;
        });
        es.forEach((p, i) => p.setAttribute('opacity', w8[i].toFixed(3)));
      };
    },
  };
}

// ---- 7 · price: a warm glow and rising embers -------------------------------------------
function price(w, h, T, r) {
  const em = Array.from({ length: 34 }, () => ({ x: r() * w, y: r() * h, s: 20 + r() * 50, z: 0.8 + r() * 2.2, p: r() * 6.3, a: 0.3 + r() * 0.6 }));
  return {
    html: svg(
      w,
      h,
      `<defs><radialGradient id="fs-glow"><stop offset="0" stop-color="${FIRE}" stop-opacity=".34"/><stop offset="1" stop-color="${FIRE}" stop-opacity="0"/></radialGradient></defs>
       <ellipse class="gl" cx="${f1(T.x)}" cy="${f1(T.y + T.h * 0.1)}" rx="${f1(T.h * 1.1)}" ry="${f1(T.h * 0.85)}" fill="url(#fs-glow)"/>` +
        em.map((p) => `<circle r="${f1(p.z)}" fill="${p.a > 0.6 ? '#ffb070' : FIRE}" opacity="${p.a.toFixed(2)}"/>`).join(''),
    ),
    bind(el) {
      const dots = el.querySelectorAll('circle');
      const gl = el.querySelector('.gl');
      return (e, l, t) => {
        gl.setAttribute('opacity', (0.6 + 0.4 * ease(e)).toFixed(3));
        em.forEach((p, i) => {
          const y = (((p.y - t * p.s) % (h + 40)) + h + 40) % (h + 40);
          dots[i].setAttribute('cx', f1(p.x + Math.sin(t * 0.8 + p.p) * 16));
          dots[i].setAttribute('cy', f1(y - 20));
        });
      };
    },
  };
}

const BUILDERS = [intro, mark, topo, wander, grind, road, colours, price];

// root: the element to fill; AT: start time of each beat on the film timeline; END: its length.
export function createScenes(root, AT, END) {
  root.innerHTML = BUILDERS.map((_, i) => `<div class="film-scene" data-i="${i}"></div>`).join('');
  const els = [...root.children];
  const shownOp = els.map(() => '');
  let fns = [];
  return {
    // w, h: pin size in px; T: the tee on screen (x, y centre and height, px)
    layout(w, h, T) {
      fns = BUILDERS.map((b, i) => {
        const s = b(Math.round(w), Math.round(h), T, rng(1009 * (i + 1)));
        els[i].innerHTML = s.html;
        return s.bind(els[i]);
      });
    },
    update(now, t) {
      AT.forEach((at, i) => {
        const next = AT[i + 1] ?? END + 1;
        const fin = i === 0 ? 1 : clamp((now - at + 0.2) / 0.55);
        const fout = next > END ? 1 : 1 - clamp((now - next + 0.55) / 0.5);
        const o = fin * fout;
        const op = o.toFixed(3);
        if (op !== shownOp[i]) {
          // style writes only on change; hidden scenes leave the render tree entirely
          els[i].style.opacity = op;
          els[i].style.visibility = o > 0.001 ? '' : 'hidden';
          shownOp[i] = op;
        }
        if (o > 0.001 && fns[i]) fns[i](clamp((now - at + 0.2) / 1.2), clamp((now - at) / (next - at)), t, now);
      });
    },
  };
}
