import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import Lenis from 'lenis';
import { CONFIG, COLLECTIONS, COLORS, GENDERS, FEATURES, colorsIn, SIZE_CHART, LOW_STOCK, MAX_QTY, byId, collById, colorById, offer, offerOn, photoSrc, photoUrl, priceFor, rupees, soldOut, stockLeft } from './data.js';
import { logoSVG, mountainLineSVG, icon } from './logo.js';
import { initCart, addToBag, repriceBag, sendForm } from './cart.js';
import { NUMBER, paintOffer, priceHTML } from './offer.js';
import { watchPhotos } from './tint.js';

gsap.registerPlugin(ScrollTrigger, SplitText);
document.documentElement.classList.remove('no-js');

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const desktop = matchMedia('(min-width: 901px)');
const finePointer = matchMedia('(pointer: fine)').matches;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

if (COLORS.some((c) => c.custom)) watchPhotos();

// ---------- static brand bits ----------
$('.ld-mark').innerHTML = mountainLineSVG();
$('.nav-logo').innerHTML = logoSVG();
$('#hero-logo').insertAdjacentHTML('beforeend', logoSVG({ cls: 'hl' }));
$('.badge-mark').innerHTML = logoSVG({ mark: true, label: '' });
$('#foot-logo').innerHTML = logoSVG();

// ---------- scroll lock + smooth scroll ----------
let lenis = null;
if (!reduced) {
  // lerp (not a fixed duration): each wheel step catches up quickly instead of gliding for a second
  lenis = new Lenis({ lerp: 0.14, smoothWheel: true, syncTouch: false });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}
let locks = 0;
function lock(on) {
  locks = Math.max(0, locks + (on ? 1 : -1));
  const locked = locks > 0;
  document.body.classList.toggle('locked', locked);
  if (lenis) locked ? lenis.stop() : lenis.start();
}
function scrollToEl(target) {
  const el = typeof target === 'string' ? $(target) : target;
  if (!el) return;
  const off = -(parseInt(getComputedStyle(document.documentElement).getPropertyValue('--navh')) + 34);
  if (lenis) lenis.scrollTo(el, { offset: el.id === 'top' ? 0 : off, duration: 1.4 });
  else el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a) return;
  const id = a.getAttribute('href');
  if (id.length < 2 || !$(id)) return;
  e.preventDefault();
  closeMenu();
  if (a.closest('#drawer')) $('#drawer [data-close]')?.click();
  if (a.dataset.shop) setGender(a.dataset.shop);
  scrollToEl(id);
  history.replaceState(null, '', id === '#top' ? location.pathname : id);
});
$$('[data-goto]').forEach((b) => b.addEventListener('click', () => scrollToEl(b.dataset.goto)));

// ---------- nav ----------
const nav = $('#nav');
const burger = $('#burger');
function closeMenu() {
  $('#nav-links').classList.remove('open');
  burger.setAttribute('aria-expanded', 'false');
}
burger.addEventListener('click', () => {
  const open = !$('#nav-links').classList.contains('open');
  $('#nav-links').classList.toggle('open', open);
  burger.setAttribute('aria-expanded', String(open));
});
let lastY = 0;
function onScrollNav() {
  const y = window.scrollY;
  nav.classList.toggle('solid', y > 40);
  nav.classList.toggle('hide', y > 500 && y > lastY && !$('#nav-links').classList.contains('open'));
  lastY = y;
}
addEventListener('scroll', onScrollNav, { passive: true });
onScrollNav();

// ---------- countdown ----------
const end = offer.endsAt ? Date.parse(offer.endsAt) : 0;
let ticking = offerOn() && end > Date.now();
paintOffer(ticking);
const pad = (n) => String(n).padStart(2, '0');
function tick() {
  if (!ticking) return;
  const ms = Math.max(0, end - Date.now());
  const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60, s = Math.floor(ms / 1e3) % 60;
  $$('[data-countdown="short"]').forEach((el) => (el.textContent = ms ? `${d}d ${pad(h)}h ${pad(m)}m` : 'today'));
  $$('[data-countdown="full"]').forEach((el) => {
    const b = el.querySelectorAll('b');
    [d, h, m, s].forEach((v, i) => (b[i].textContent = pad(v)));
  });
  if (!ms) {
    // the offer just ended with the page open: show the new prices everywhere
    ticking = false;
    paintOffer(false);
    renderGrid();
    setStudio({});
    if (!quick.hidden) paintQuick();
    repriceBag();
  }
}
tick();
setInterval(tick, 1000);

// ---------- collections ----------
const CW = Object.fromEntries(COLLECTIONS.map((c) => [c.id, esc(c.short)]));
const mark = (c) => icon(c.custom ? 'tee' : c.id);
const panelLine = (id) => (colorsIn(id, 'men').length ? 'men' : 'women'); // whose photos the panel shows
$('#coll-title').textContent = `${NUMBER[COLLECTIONS.length]} trails. Pick yours.`;
$('#coll-track').innerHTML = COLLECTIONS.map(
  (c) => `<article class="cpanel" data-coll="${c.id}" style="background:radial-gradient(900px 500px at 75% 50%, ${c.tint}, #0f0f10)">
    <div class="cp-copy">
      <span class="cp-icon">${mark(c)}</span>
      <h3 class="cp-name"><small>The</small>${CW[c.id]}</h3>
      <p class="cp-tag">${esc(c.tag)}</p>
      <p class="cp-blurb">${esc(c.blurb)}</p>
      <div class="swatches" role="radiogroup" aria-label="${esc(c.name)} colour">${colorsIn(c.id, panelLine(c.id)).map(
        (col, i) => `<button type="button" class="sw" role="radio" aria-checked="${i === 0}" aria-label="${esc(col.name)}" data-color="${col.id}"><i style="background:${col.hex}"></i></button>`,
      ).join('')}</div>
      <div class="cp-actions">
        <button class="btn btn-fire magnetic" type="button" data-shopcoll="${c.id}">Shop ${CW[c.id]}</button>
        ${c.custom ? '' : `<button class="btn btn-ghost" type="button" data-spin="${c.id}">Spin in 3D</button>`}
      </div>
    </div>
    <div class="cp-media" data-word="${CW[c.id]}"><img ${photoSrc(byId[`${panelLine(c.id)}-${c.id}-${colorsIn(c.id, panelLine(c.id))[0].id}`], true)} alt="The ${CW[c.id]} tee in ${esc(colorsIn(c.id, panelLine(c.id))[0].name.toLowerCase())}, front and back" width="780" height="530" loading="lazy" decoding="async"></div>
  </article>`,
).join('');
$('#coll-track').addEventListener('click', (e) => {
  const sw = e.target.closest('.sw');
  if (sw) {
    const panel = sw.closest('.cpanel');
    $$('.sw', panel).forEach((b) => b.setAttribute('aria-checked', String(b === sw)));
    const img = $('img', panel);
    img.classList.add('swap');
    const pre = new Image();
    pre.onload = () => {
      if (sw.getAttribute('aria-checked') !== 'true') return; // another colour was picked meanwhile
      delete img.dataset.dye;
      img.src = pre.src;
      img.alt = `${collById[panel.dataset.coll].name} tee in ${colorById[sw.dataset.color].name.toLowerCase()}, front and back`;
      img.classList.remove('swap');
    };
    photoUrl(byId[`${panelLine(panel.dataset.coll)}-${panel.dataset.coll}-${sw.dataset.color}`], true).then((src) => (pre.src = src));
  }
  const go = e.target.closest('[data-shopcoll]');
  if (go) {
    // jump to that design's card, in the colour picked on the panel, and flash it
    const id = go.dataset.shopcoll;
    const picked = $('.sw[aria-checked="true"]', go.closest('.cpanel'))?.dataset.color;
    if (!colorsIn(id, shop.gender).some((c) => c.id === picked)) setGender(panelLine(id));
    const card = $(`#grid .card[data-coll="${id}"]`);
    if (card && picked) setCardColor(card, picked);
    scrollToEl('#shop');
    if (card) {
      card.classList.remove('flash');
      requestAnimationFrame(() => card.classList.add('flash'));
    }
  }
  const spin = e.target.closest('[data-spin]');
  if (spin) {
    const panel = spin.closest('.cpanel');
    const color = $('.sw[aria-checked=true]', panel).dataset.color;
    setStudio({ collection: spin.dataset.spin, color });
    scrollToEl('#studio');
  }
});
const vp = $('#coll-viewport');
function collStep(dir) {
  if (collST && desktop.matches && !reduced) {
    const panels = $$('.cpanel');
    const idx = Math.round(collST.progress * (panels.length - 1));
    const next = Math.max(0, Math.min(panels.length - 1, idx + dir));
    const y = collST.start + (collST.end - collST.start) * (next / (panels.length - 1));
    lenis ? lenis.scrollTo(y, { duration: 1 }) : scrollTo({ top: y, behavior: 'smooth' });
  } else {
    const w = $('.cpanel').getBoundingClientRect().width + 22;
    vp.scrollBy({ left: dir * w, behavior: reduced ? 'auto' : 'smooth' });
  }
}
$('#coll-prev').addEventListener('click', () => collStep(-1));
$('#coll-next').addEventListener('click', () => collStep(1));
vp.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight') collStep(1);
  if (e.key === 'ArrowLeft') collStep(-1);
});
vp.tabIndex = 0;
vp.addEventListener('scroll', () => {
  if (collST && desktop.matches) return;
  const max = vp.scrollWidth - vp.clientWidth || 1;
  $('#coll-bar').style.transform = `scaleX(${0.25 + 0.75 * (vp.scrollLeft / max)})`;
}, { passive: true });

// ---------- studio ----------
const studio = { collection: 'essential', color: COLORS[0].id, gender: 'men', size: 'M', qty: 1 };
let tee = null;
// the 3D tee has prints for the built-in designs only
$('#st-coll').innerHTML = COLLECTIONS.filter((c) => !c.custom).map(
  (c) => `<button type="button" role="radio" data-v="${c.id}" aria-checked="${c.id === studio.collection}">${icon(c.id)}${CW[c.id]}</button>`,
).join('');
$('#st-color').innerHTML = COLORS.map(
  (c) => `<button type="button" class="sw" role="radio" data-v="${c.id}" aria-label="${esc(c.name)}" aria-checked="${c.id === studio.color}"><i style="background:${c.hex}"></i></button>`,
).join('');
$('#st-gender').innerHTML = GENDERS.map((g) => `<button type="button" role="radio" data-v="${g.id}" aria-checked="${g.id === studio.gender}">${g.name}</button>`).join('');
const sizeBtns = (id, sel) =>
  CONFIG.sizes
    .map((s) => {
      const out = stockLeft(id, s) === 0;
      return `<button type="button" class="sz" role="radio" data-v="${s}" aria-checked="${s === sel}"${out ? ` disabled aria-label="${s}, sold out"` : ''}>${s}</button>`;
    })
    .join('');
// keep the picked size if it's in stock, otherwise move to the first one that is
const pickSize = (id, size) => (stockLeft(id, size) ? size : CONFIG.sizes.find((s) => stockLeft(id, s)) || size);
const capQty = (id, size, qty) => Math.max(1, Math.min(qty, MAX_QTY, stockLeft(id, size)));
function paintBuy(btn, note, id, size) {
  const left = stockLeft(id, size);
  btn.disabled = left === 0;
  btn.textContent = left === 0 ? 'Sold out' : 'Add to bag';
  note.textContent = left > 0 && left <= LOW_STOCK ? `Only ${left} left` : '';
}

function setStudio(next) {
  Object.assign(studio, next);
  const id = `${studio.gender}-${studio.collection}-${studio.color}`;
  studio.size = pickSize(id, studio.size);
  studio.qty = capQty(id, studio.size, studio.qty);
  $('#st-size').innerHTML = sizeBtns(id, studio.size);
  $('#st-price').innerHTML = priceHTML(priceFor(studio.collection));
  paintBuy($('#st-add'), $('#st-left'), id, studio.size);
  for (const [id, key] of [['#st-coll', 'collection'], ['#st-color', 'color'], ['#st-gender', 'gender']])
    $$(`${id} [data-v]`).forEach((b) => b.setAttribute('aria-checked', String(b.dataset.v === studio[key])));
  $('#st-color-name').textContent = colorById[studio.color].name;
  $('#st-qty').textContent = studio.qty;
  $('#st-summary').textContent = `${collById[studio.collection].name} Tee · ${colorById[studio.color].name} · ${studio.gender === 'men' ? 'Men' : 'Women'} · ${studio.size}${studio.qty > 1 ? ' × ' + studio.qty : ''}`;
  tee?.set({ collection: studio.collection, color: studio.color, gender: studio.gender });
  if (next.collection || next.color) tee?.nudge();
}
for (const [id, key] of [['#st-coll', 'collection'], ['#st-color', 'color'], ['#st-gender', 'gender'], ['#st-size', 'size']])
  $(id).addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]');
    if (b) setStudio({ [key]: b.dataset.v });
  });
$('#st-minus').addEventListener('click', () => setStudio({ qty: Math.max(1, studio.qty - 1) }));
$('#st-plus').addEventListener('click', () => setStudio({ qty: studio.qty + 1 }));
$('#st-add').addEventListener('click', () => addToBag(`${studio.gender}-${studio.collection}-${studio.color}`, studio.size, studio.qty));
$$('.side-toggle button').forEach((b) =>
  b.addEventListener('click', () => {
    $$('.side-toggle button').forEach((x) => x.classList.toggle('on', x === b));
    tee?.showSide(b.dataset.side);
  }),
);
setStudio({});

function bootStudio() {
  if (bootStudio.done) return;
  bootStudio.done = true;
  import('./tee3d.js')
    .then(({ initStudio }) => initStudio($('#studio-stage'), studio))
    .then((api) => {
      tee = api;
      $('#stage-fallback').classList.add('gone');
    })
    .catch((err) => {
      console.error('3D studio failed to start', err);
      $('#stage-fallback').innerHTML = `<img ${photoSrc(byId[`men-${studio.collection}-${studio.color}`])} alt="" style="width:88%;border-radius:16px">`;
    });
}
new IntersectionObserver(
  (es, ob) => {
    if (es.some((e) => e.isIntersecting)) {
      bootStudio();
      ob.disconnect();
    }
  },
  { rootMargin: '600px 0px' },
).observe($('#studio'));

// ---------- shop: one card per design, colour swatches on each card ----------
const shop = { gender: 'men', color: Object.fromEntries(COLLECTIONS.map((c) => [c.id, COLORS[0].id])) };
const lineName = (g) => (g === 'men' ? 'Men' : 'Women');
const cardFlag = (p) => {
  const { price, mrp, save } = priceFor(p.collection);
  if (soldOut(p.id)) return '<span class="card-off out">Sold out</span>';
  return save ? `<span class="card-off">−${Math.round((1 - price / mrp) * 100)}%</span>` : '';
};
const cardSizes = (p) =>
  CONFIG.sizes
    .map((s) => {
      const out = stockLeft(p.id, s) === 0;
      return `<button type="button" data-add="${p.id}" data-size="${s}" aria-label="${out ? `Size ${s}, sold out` : `Add size ${s}`}"${out ? ' disabled' : ''}>${s}</button>`;
    })
    .join('');
function cardHTML(c) {
  const list = colorsIn(c.id, shop.gender);
  if (!list.some((x) => x.id === shop.color[c.id])) shop.color[c.id] = list[0].id;
  const p = byId[`${shop.gender}-${c.id}-${shop.color[c.id]}`];
  const col = colorById[p.color];
  return `<article class="card" data-coll="${c.id}">
        <span class="card-flag">${cardFlag(p)}</span>
        <button class="card-media" type="button" data-quick="${p.id}" aria-label="Quick view: ${esc(p.name)}, ${esc(col.name)}"><img ${photoSrc(p)} alt="${esc(p.name)} in ${esc(col.name.toLowerCase())}, front and back" width="780" height="530" loading="lazy" decoding="async"></button>
        <div class="card-body">
          <h3 class="card-name">${esc(p.name)}</h3>
          <p class="card-var">${esc(col.name)} · ${lineName(p.gender)}</p>
          <div class="card-swatches" role="radiogroup" aria-label="Colour">${list.map((x) => `<button type="button" class="sw" role="radio" data-color="${x.id}" aria-label="${esc(x.name)}" aria-checked="${x.id === col.id}"><i style="background:${x.hex}"></i></button>`).join('')}</div>
          <div class="card-price">${priceHTML(priceFor(c.id), false)}</div>
          <div class="card-sizes" role="group" aria-label="Add size to bag">${cardSizes(p)}</div>
          <p class="card-hint">Tap the photo to pick a size</p>
        </div>
      </article>`;
}
function renderGrid() {
  $('#grid').innerHTML = COLLECTIONS.filter((c) => colorsIn(c.id, shop.gender).length).map(cardHTML).join('');
  if (!reduced) gsap.from('#grid .card', { y: 30, opacity: 0, duration: 0.6, stagger: 0.06, ease: 'power3.out', clearProps: 'all' });
}
function setCardColor(card, color) {
  const coll = card.dataset.coll;
  shop.color[coll] = color;
  const p = byId[`${shop.gender}-${coll}-${color}`];
  const col = colorById[color];
  const img = card.querySelector('.card-media img');
  const next = new Image();
  photoUrl(p)
    .then((src) => ((next.src = src), next.decode?.())) // swap once decoded, so the card never flashes empty
    .catch(() => {})
    .then(() => {
      if (shop.color[coll] !== color || !next.src) return; // another colour was picked meanwhile
      delete img.dataset.dye;
      img.src = next.src;
      img.alt = `${p.name} in ${col.name.toLowerCase()}, front and back`;
    });
  const media = card.querySelector('.card-media');
  media.dataset.quick = p.id;
  media.setAttribute('aria-label', `Quick view: ${p.name}, ${col.name}`);
  card.querySelector('.card-var').textContent = `${col.name} · ${lineName(p.gender)}`;
  card.querySelectorAll('.card-swatches [data-color]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.color === color)));
  card.querySelector('.card-sizes').innerHTML = cardSizes(p);
  card.querySelector('.card-flag').innerHTML = cardFlag(p);
}
function setGender(g) {
  shop.gender = g;
  $$('.tabs [data-gender]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.gender === g)));
  renderGrid();
}
$('.tabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-gender]');
  if (b) setGender(b.dataset.gender);
});
$('#grid').addEventListener('click', (e) => {
  const sw = e.target.closest('.card-swatches [data-color]');
  if (sw) return setCardColor(sw.closest('.card'), sw.dataset.color);
  const a = e.target.closest('[data-add]');
  if (a) addToBag(a.dataset.add, a.dataset.size, 1);
  const q = e.target.closest('[data-quick]');
  if (q) openQuick(q.dataset.quick);
});
renderGrid();

// ---------- quick view ----------
const qv = { id: null, size: 'M', qty: 1 };
const quick = $('#quick');
function paintQuick() {
  const p = byId[qv.id];
  const c = collById[p.collection];
  const col = colorById[p.color];
  if (qv.shown !== p.id) {
    qv.shown = p.id;
    photoUrl(p, true).then((src) => qv.shown === p.id && ($('#qv-img').src = src));
  }
  $('#qv-img').alt = `${p.name} in ${col.name.toLowerCase()}, front and back`;
  $('#qv-kicker').textContent = `${p.gender === 'men' ? 'Men' : 'Women'} · ${col.name}`;
  $('#qv-title').textContent = p.name;
  $('#qv-tag').textContent = c.tag + ' ' + c.blurb;
  $('#qv-color-name').textContent = col.name;
  $('#qv-3d').hidden = !!c.custom;
  $('#qv-colors').innerHTML = colorsIn(p.collection, p.gender).map(
    (x) => `<button type="button" class="sw" role="radio" aria-label="${esc(x.name)}" aria-checked="${x.id === p.color}" data-v="${x.id}"><i style="background:${x.hex}"></i></button>`,
  ).join('');
  qv.size = pickSize(p.id, qv.size);
  qv.qty = capQty(p.id, qv.size, qv.qty);
  $('#qv-sizes').innerHTML = sizeBtns(p.id, qv.size);
  $('#qv-price').innerHTML = priceHTML(priceFor(p.collection));
  paintBuy($('#qv-add'), $('#qv-left'), p.id, qv.size);
  $('#qv-qty').textContent = qv.qty;
}
function openQuick(id) {
  Object.assign(qv, { id, qty: 1 });
  paintQuick();
  quick.hidden = false;
  lock(true);
  setTimeout(() => $('#qv-add').focus(), 30);
}
function closeQuick() {
  if (quick.hidden) return;
  quick.hidden = true;
  $('#qv-media').classList.remove('zoom');
  lock(false);
}
quick.addEventListener('click', (e) => {
  if (e.target === quick || e.target.closest('[data-close]')) closeQuick();
  const sw = e.target.closest('#qv-colors [data-v]');
  if (sw) {
    const p = byId[qv.id];
    qv.id = `${p.gender}-${p.collection}-${sw.dataset.v}`;
    paintQuick();
  }
  const sz = e.target.closest('#qv-sizes [data-v]');
  if (sz) {
    qv.size = sz.dataset.v;
    paintQuick();
  }
});
$('#qv-minus').addEventListener('click', () => ((qv.qty = Math.max(1, qv.qty - 1)), paintQuick()));
$('#qv-plus').addEventListener('click', () => ((qv.qty += 1), paintQuick()));
$('#qv-add').addEventListener('click', () => {
  addToBag(qv.id, qv.size, qv.qty);
  closeQuick();
});
$('#qv-3d').addEventListener('click', () => {
  const p = byId[qv.id];
  closeQuick();
  setStudio({ collection: p.collection, color: p.color, gender: p.gender });
  scrollToEl('#studio');
});
const media = $('#qv-media');
media.addEventListener('click', () => media.classList.toggle('zoom'));
media.addEventListener('pointermove', (e) => {
  const r = media.getBoundingClientRect();
  media.style.setProperty('--zx', ((e.clientX - r.left) / r.width) * 100 + '%');
  media.style.setProperty('--zy', ((e.clientY - r.top) / r.height) * 100 + '%');
});

// ---------- lookbook ----------
$$('.sheet img').forEach((img) => (img.src = img.dataset.src));
const lb = $('#lightbox');
$$('.sheet').forEach((b) =>
  b.addEventListener('click', () => {
    $('#lb-img').src = `img/sheets/${b.dataset.sheet}-hd.webp`;
    $('#lb-img').classList.remove('big');
    $('#lb-img').alt = b.querySelector('img').alt;
    lb.hidden = false;
    lock(true);
    const sc = $('.lb-scroll');
    requestAnimationFrame(() => (sc.scrollLeft = (sc.scrollWidth - sc.clientWidth) / 2));
  }),
);
// click the sheet to zoom to full size (3600 px) and back, keeping the clicked point under the cursor
$('#lb-img').addEventListener('click', (e) => {
  const img = e.currentTarget;
  const sc = $('.lb-scroll');
  const fx = e.offsetX / img.clientWidth;
  const fy = e.offsetY / img.clientHeight;
  img.classList.toggle('big');
  requestAnimationFrame(() => {
    sc.scrollLeft = fx * img.clientWidth - (e.clientX - sc.getBoundingClientRect().left);
    sc.scrollTop = fy * img.clientHeight + img.offsetTop - (e.clientY - sc.getBoundingClientRect().top);
  });
});
function closeLb() {
  if (lb.hidden) return;
  lb.hidden = true;
  lock(false);
}
lb.addEventListener('click', (e) => {
  if (e.target.closest('[data-close]') || e.target === lb) closeLb();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeQuick();
    closeLb();
    closeMenu();
  }
});

// ---------- features + size table ----------
const WIDE = [0, 3, 4, 7];
const WIDE_IMG = { 0: 'men-essential-off-white', 3: 'women-wanderer-olive', 4: 'men-grind-navy', 7: 'women-roadster-black' };
$('#bento').innerHTML = FEATURES.map(
  (f, i) => `<div class="bx${WIDE.includes(i) ? ' wide' : ''}">${WIDE.includes(i) ? `<img src="img/products/${WIDE_IMG[i]}.webp" alt="" loading="lazy" decoding="async">` : ''}${icon(f.icon)}<h3>${f.title}</h3><p>${f.text}</p></div>`,
).join('');
$('#size-body').innerHTML = SIZE_CHART.map(
  (r) => `<tr><td>${r.size}</td><td>${r.chest}″</td><td>${r.length}″</td><td>${r.shoulder}″</td><td>${r.sleeve}″</td></tr>`,
).join('');

// ---------- inquiry form ----------
$('#inquiry').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const st = $('#iq-status');
  if (f._honey.value) return;
  const name = $('#iq-name').value.trim(), email = $('#iq-email').value.trim(), msg = $('#iq-msg').value.trim();
  const bad = !name ? '#iq-name' : !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? '#iq-email' : !msg ? '#iq-msg' : null;
  $$('#inquiry input, #inquiry textarea').forEach((el) => el.classList.remove('bad'));
  if (bad) {
    $(bad).classList.add('bad');
    $(bad).focus();
    st.className = 'form-status err';
    st.textContent = 'Please fill in your name, a valid email and a message.';
    return;
  }
  const btn = f.querySelector('button[type=submit]');
  btn.disabled = true;
  btn.textContent = 'Sending…';
  st.className = 'form-status';
  st.textContent = '';
  try {
    await sendForm(`New inquiry · ${$('#iq-topic').value} · ${name}`, {
      Name: name,
      email,
      Phone: $('#iq-phone').value.trim() || 'not given',
      Topic: $('#iq-topic').value,
      Message: msg,
      _replyto: email,
    });
    f.reset();
    st.className = 'form-status ok';
    st.textContent = 'Message sent. We’ll get back to you soon.';
  } catch {
    st.className = 'form-status err';
    st.textContent = `We couldn’t send that from here. Email ${CONFIG.email} or call ${CONFIG.phone} instead.`;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Send message';
  }
});

initCart({ lock });

// ---------- cursor + magnetic buttons ----------
if (finePointer && !reduced) {
  const cur = $('#cursor');
  const label = $('span', cur);
  const xTo = gsap.quickTo(cur, 'x', { duration: 0.35, ease: 'power3' });
  const yTo = gsap.quickTo(cur, 'y', { duration: 0.35, ease: 'power3' });
  addEventListener('pointermove', (e) => {
    xTo(e.clientX);
    yTo(e.clientY);
  }, { passive: true });
  document.addEventListener('pointerover', (e) => {
    const big = e.target.closest('.studio-stage, .card-media, .sheet, .cp-media');
    cur.classList.toggle('big', !!big);
    label.textContent = big ? (big.classList.contains('studio-stage') ? 'Drag' : 'View') : '';
  });
  $$('.magnetic').forEach((el) => {
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      gsap.to(el, { x: (e.clientX - r.left - r.width / 2) * 0.25, y: (e.clientY - r.top - r.height / 2) * 0.35, duration: 0.4, ease: 'power3' });
    });
    el.addEventListener('pointerleave', () => gsap.to(el, { x: 0, y: 0, duration: 0.6, ease: 'elastic.out(1, .4)' }));
  });
}

// ---------- hero 3D ----------
let hero = null;
const heroReady = import('./hero3d.js')
  .then(({ initHero }) => {
    hero = initHero($('#hero-canvas'), { reduced });
  })
  .catch(() => {});

// ---------- film: the 3D tee, scrubbed by scroll (boots once the hero has started) ----------
const filmEl = $('#film');
function bootFilm() {
  if (bootFilm.done) return;
  bootFilm.done = true;
  import('./film3d.js')
    .then(({ initFilm }) => initFilm(filmEl, { reduced }))
    .then(() => ScrollTrigger.refresh())
    .catch((err) => {
      console.error('3D film failed to start', err);
      filmEl.classList.add('failed');
    });
}
heroReady.then(() => {
  new IntersectionObserver(
    (es, ob) => {
      if (es.some((e) => e.isIntersecting)) {
        bootFilm();
        ob.disconnect();
      }
    },
    { rootMargin: '150% 0px' },
  ).observe(filmEl);
});

// ---------- loader + motion ----------
let collST = null;
const loaderStart = performance.now();
function runLoader() {
  const num = $('#ld-num');
  const path = $('.ld-mark path');
  const prog = { v: 0 };
  let target = 0;
  const bump = (v) => (target = Math.max(target, v));
  document.fonts.ready.then(() => bump(55));
  heroReady.then(() => bump(100));
  setTimeout(() => bump(100), 3500);
  return new Promise((done) => {
    const step = () => {
      prog.v += (target - prog.v) * 0.12 + 0.4;
      prog.v = Math.min(prog.v, target);
      num.textContent = Math.round(prog.v);
      path.style.strokeDashoffset = String(1 - prog.v / 100);
      if (prog.v >= 99.5 && performance.now() - loaderStart > 900) return done();
      requestAnimationFrame(step);
    };
    step();
  });
}

async function intro() {
  if (reduced) {
    document.documentElement.classList.add('loaded');
    return;
  }
  await runLoader();
  const tl = gsap.timeline();
  tl.to('#loader', { yPercent: -100, duration: 0.9, ease: 'power4.inOut' })
    .add(() => document.documentElement.classList.add('loaded'))
    .from('.hero-logo .lg-mtn, .hero-logo .lg-snow', { yPercent: 60, opacity: 0, duration: 1, ease: 'power3.out' }, '-=.35')
    .from('.hero-logo .lg-the', { opacity: 0, scale: 0.6, transformOrigin: '50% 50%', duration: 0.6, ease: 'back.out(2)' }, '-=.5')
    .from('.hero-logo .lg-monk, .hero-logo .lg-bro', { y: 40, opacity: 0, duration: 0.9, stagger: 0.12, ease: 'power3.out' }, '-=.55')
    .from('.hero-pillars, .hero-tag, .hero-sub, .hero-cta', { y: 24, opacity: 0, duration: 0.8, stagger: 0.08, ease: 'power3.out' }, '-=.6')
    .from('.hero-foot > *', { y: 20, opacity: 0, duration: 0.7, stagger: 0.08 }, '-=.5');
}

function motion() {
  if (reduced) return;
  // hero climb
  gsap.timeline({
    scrollTrigger: {
      trigger: '.hero',
      start: 'top top',
      end: 'bottom top',
      scrub: true,
      onUpdate: (st) => hero?.setProgress(st.progress),
    },
  })
    .to('.hero-inner', { yPercent: -18, opacity: 0, ease: 'none' }, 0)
    .to('.hero-foot', { opacity: 0, ease: 'none' }, 0);

  // marquee skews with scroll speed
  const skew = gsap.quickTo('.mq-track', 'skewX', { duration: 0.4, ease: 'power3' });
  ScrollTrigger.create({ onUpdate: (st) => skew(gsap.utils.clamp(-12, 12, st.getVelocity() / -250)) });

  // manifesto: words light up as you read
  const split = SplitText.create('#story-text', { type: 'words', wordsClass: 'w' });
  gsap.fromTo(split.words, { opacity: 0.18 }, { opacity: 1, stagger: 0.08, ease: 'none', scrollTrigger: { trigger: '#story-text', start: 'top 80%', end: 'bottom 45%', scrub: true } });
  $$('[data-count]').forEach((el) => {
    const n = +el.dataset.count;
    const o = { v: 0 };
    gsap.to(o, { v: n, duration: 1.4, ease: 'power2.out', scrollTrigger: { trigger: el, start: 'top 90%' }, onUpdate: () => (el.textContent = Math.round(o.v)) });
  });

  // headings rise in by line
  $$('.split').forEach((el) => {
    const s = SplitText.create(el, { type: 'lines,words', mask: 'lines' });
    gsap.from(s.words, { yPercent: 110, duration: 0.9, stagger: 0.035, ease: 'power4.out', scrollTrigger: { trigger: el, start: 'top 88%' } });
  });

  // reveal blocks
  gsap.utils.toArray('.bx, .sheet, .faq-list details, .stat, .contact-list li').forEach((el) =>
    gsap.from(el, { y: 40, opacity: 0, duration: 0.8, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 92%' } }),
  );
  gsap.from('.offer-price', { scale: 0.85, opacity: 0, duration: 1, ease: 'power4.out', scrollTrigger: { trigger: '.offer', start: 'top 75%' } });
  gsap.from('.foot-logo svg > *', { y: 60, opacity: 0, stagger: 0.08, duration: 1, ease: 'power3.out', scrollTrigger: { trigger: '.foot', start: 'top 85%' } });

  // collections: pinned horizontal travel on wide screens, native swipe on phones
  const mm = gsap.matchMedia();
  mm.add('(min-width: 901px)', () => {
    const track = $('#coll-track');
    vp.style.overflow = 'hidden';
    const dist = () => track.scrollWidth - vp.clientWidth;
    const tw = gsap.to(track, {
      x: () => -dist(),
      ease: 'none',
      scrollTrigger: {
        trigger: '#collections',
        start: 'top top+=' + (34 + 10),
        end: () => '+=' + dist(),
        pin: true,
        scrub: 0.6,
        invalidateOnRefresh: true,
        onUpdate: (st) => ($('#coll-bar').style.transform = `scaleX(${0.25 + 0.75 * st.progress})`),
      },
    });
    collST = tw.scrollTrigger;
    $$('.cp-media img').forEach((img) =>
      gsap.fromTo(img, { xPercent: 8, rotate: 2 }, { xPercent: -8, rotate: -2, ease: 'none', scrollTrigger: { containerAnimation: tw, trigger: img.closest('.cpanel'), start: 'left right', end: 'right left', scrub: true } }),
    );
    return () => {
      vp.style.overflow = '';
      collST = null;
    };
  });

  // studio stage tilts in
  gsap.from('.studio-stage', { y: 60, opacity: 0, rotateX: 8, duration: 1.1, ease: 'power3.out', scrollTrigger: { trigger: '#studio', start: 'top 75%' } });
}

Promise.all([document.fonts.ready, intro()]).then(() => {
  motion();
  ScrollTrigger.refresh();
  if (location.hash && $(location.hash)) setTimeout(() => scrollToEl(location.hash), 200);
});
addEventListener('load', () => ScrollTrigger.refresh());
