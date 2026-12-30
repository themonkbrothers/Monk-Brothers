import './admin.css';
import { SIZES, BASE_COLLECTIONS, BASE_COLORS, MAX_COLORS, MAX_DESIGNS, colorsOf, designsOf, sells, photoFile, BUILT, normalize, offerLive, offerChange, PAST_MAX, priceOf } from '../store.js';
import { BLANK, baseOf, dyed, imgSrc, printFor, watchPhotos } from '../tint.js';
import { icon, logoSVG } from '../logo.js';
import * as github from './github.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const rupees = (n) => '₹' + Number(n).toLocaleString('en-IN');
const KEY = 'mb-admin-token';

let token = '';
let sha; // version of store.json being edited
let saved = null; // settings as last loaded or saved
let draft = null; // settings with the edits on this page
let line = 'men'; // the tee shown in Stock and in the preview
let design = BASE_COLLECTIONS[0].id;
let color = BASE_COLORS[0].id;
let busy = false;
let retry = false; // stored, but the live site still needs the update

// ---------- light and dark ----------
// follows the device until the switch is used, then remembers that choice in this browser
const THEME = 'mb-admin-theme';
const deviceLight = matchMedia('(prefers-color-scheme: light)');
const SUN = '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3 7 7M17 17l1.7 1.7M5.3 18.7 7 17M17 7l1.7-1.7"/>';
const MOON = '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>';
function paintTheme() {
  const theme = localStorage.getItem(THEME) || (deviceLight.matches ? 'light' : 'dark');
  const next = theme === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
  $('meta[name=theme-color]').content = theme === 'light' ? '#f4f1ec' : '#0b0b0c';
  $$('.theme').forEach((b) => {
    b.dataset.next = next;
    b.setAttribute('aria-label', `Switch to ${next} mode`);
    b.innerHTML = [['light', SUN, 'Light'], ['dark', MOON, 'Dark']]
      .map(([id, art, name]) => `<span class="${id === theme ? 'on' : ''}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${art}</svg>${name}</span>`)
      .join('');
  });
}
$$('.theme').forEach((b) =>
  b.addEventListener('click', () => {
    localStorage.setItem(THEME, b.dataset.next);
    paintTheme();
  }),
);
deviceLight.addEventListener('change', paintTheme);
paintTheme();

// ---------- confirm window ----------
$$('.ask-sky').forEach((el) => el.prepend($('.mast .ridges').cloneNode(true)));
/** Asks first. Resolves to true only when the right-hand button is pressed. rows = changes to list. */
function ask({ title, text, yes, no = 'Keep editing', danger = false, rows = [] }) {
  const box = $('#ask');
  if (box.open) return Promise.resolve(false);
  $('#ask-title').textContent = title;
  $('#ask-text').textContent = text;
  $('#ask-list').innerHTML = rows.map(([l, a, b]) => `<li><b>${esc(l)}</b><s>${esc(a)}</s><i aria-hidden="true">→</i><span>${esc(b)}</span></li>`).join('');
  $('#ask-list').hidden = !rows.length;
  $('#ask-yes').textContent = yes;
  $('#ask-yes').className = danger ? 'danger' : 'primary';
  $('#ask-no').textContent = no;
  return new Promise((done) => {
    let answer = false;
    $('#ask-yes').onclick = () => { answer = true; box.close(); };
    $('#ask-no').onclick = () => box.close();
    box.onclick = (e) => e.target === box && box.close(); // a click outside the window
    box.onclose = () => done(answer); // Esc ends here too
    box.showModal();
    $('#ask-no').focus();
  });
}
const askLost = (title, yes) => {
  const rows = changes();
  const n = rows.length;
  return ask({ title, yes, rows, danger: true, text: `${n ? plural(n, 'unsaved change') : 'Your unsaved changes'} will be lost. You can’t get this work back.` });
};

// ---------- sign in ----------
const forget = () => [sessionStorage, localStorage].forEach((s) => s.removeItem(KEY));
function showLogin(msg = '') {
  $('#login').hidden = false;
  $('#app').hidden = $('#savebar').hidden = $('#signout').hidden = true;
  $('#login-msg').textContent = msg;
}
async function signIn(value, keep) {
  const btn = $('#login-btn');
  btn.disabled = true;
  btn.textContent = 'Signing in…';
  try {
    const file = await github.open(value);
    token = value;
    sha = file.sha;
    // first ever visit: start from the settings the site was built with
    saved = normalize(file.data ?? BUILT);
    draft = structuredClone(saved);
    if (!draft.designs[design]) design = BASE_COLLECTIONS[0].id;
    forget();
    (keep ? localStorage : sessionStorage).setItem(KEY, value);
    $('#login').hidden = true;
    $('#app').hidden = $('#signout').hidden = false;
    $('#token').value = '';
    paint();
    status('');
  } catch (e) {
    if (e.status === 401 || e.status === 403) forget();
    showLogin(e instanceof github.ApiError ? e.message : 'The saved settings could not be read: ' + e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Sign in';
  }
}
$('#login-form').addEventListener('submit', (e) => {
  e.preventDefault();
  signIn($('#token').value.trim(), $('#remember').checked);
});
$('#signout').addEventListener('click', async () => {
  if (dirty() && !(await askLost('Sign out without saving?', 'Sign out'))) return;
  forget();
  token = '';
  saved = draft = null;
  showLogin();
});

// Admin link: /admin/#token=… The part after # never leaves the browser, and is cleared from the address bar.
function start() {
  const linked = new URLSearchParams(location.hash.slice(1)).get('token');
  if (linked) history.replaceState(null, '', location.pathname);
  const kept = localStorage.getItem(KEY);
  const value = linked || sessionStorage.getItem(KEY) || kept;
  showLogin();
  if (value) signIn(value.trim(), !linked && value === kept);
}
addEventListener('hashchange', async () => {
  if (!location.hash.startsWith('#token=')) return show(location.hash.slice(1));
  if (!dirty() || (await askLost('Sign in again without saving?', 'Sign in again'))) start();
});

// ---------- fields: every input names the setting it edits ----------
const at = (o, path) => path.split('.').reduce((v, k) => v?.[k], o);
function put(o, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  const box = keys.reduce((v, k) => (v[k] ??= {}), o);
  if (value === undefined) delete box[last];
  else box[last] = value;
}
const pad = (n) => String(n).padStart(2, '0');
function toField(v, kind) {
  if (kind === 'date') {
    if (!v) return '';
    const d = new Date(Date.parse(v) + 330 * 6e4); // shown in India time on any device
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  }
  return v ?? '';
}
function fill(root = document) {
  root.querySelectorAll('[data-path]').forEach((el) => {
    const v = at(draft, el.dataset.path);
    if (el.type === 'checkbox') el.checked = v;
    else el.value = toField(v, el.dataset.kind);
    el.classList.remove('bad');
  });
}
addEventListener('input', (e) => {
  const el = e.target;
  const path = el.dataset?.path;
  if (!path || !draft) return;
  let v = el.type === 'checkbox' ? el.checked : el.value;
  if (el.dataset.kind === 'num') {
    el.value = el.value.replace(/\D/g, '').slice(0, 5);
    v = el.value === '' ? (path.startsWith('stock.') ? undefined : null) : +el.value;
  }
  // a design's price that equals the shop price is not its own: it keeps following the shop price
  if (path.startsWith('designs.') && el.dataset.kind === 'num' && v === draft[path.split('.')[2]]) v = null;
  if (el.dataset.kind === 'date') {
    // an untouched minute keeps its original seconds; an end date lasts until the end of its minute
    const was = at(saved, path);
    v = v ? (v === toField(was, 'date') ? was : `${v}:${path === 'offer.endsAt' ? 59 : '00'}+05:30`) : null;
  }
  put(draft, path, v);
  el.classList.remove('bad');
  refresh();
});

// ---------- sections ----------
const PANES = { overview: 'Overview', offer: 'Offer', prices: 'Prices', stock: 'Stock', colours: 'Colours', texts: 'Texts' };
const NAV_ICONS = {
  overview: '<path d="M4 11.5 12 5l8 6.500V19a1 1 0 0 1-1 1h-4.500v-5.500h-5V20H5a1 1 0 0 1-1-1z"/>',
  offer: '<path d="M5 13v7h14v-7M3.5 8.500h17V13h-17zM12 8.500V20M12 8.500S10.8 4 8.3 4a2.2 2.2 0 0 0 0 4.500zM12 8.500S13.2 4 15.7 4a2.2 2.2 0 0 1 0 4.500z"/>',
  prices: '<path d="M4 4h8l8.5 8.5-8 8L4 12z"/><circle cx="8.3" cy="8.3" r="1.3"/>',
  stock: '<path d="m12 3.5 8 4.300v8.400l-8 4.3-8-4.300V7.800zM4 7.800l8 4.3 8-4.300M12 12.100v8.4"/>',
  colours: '<path d="M12 3.500s6.5 6.6 6.5 11a6.5 6.5 0 0 1-13 0c0-4.4 6.5-11 6.5-11zM9 15a3 3 0 0 0 3 3"/>',
  texts: '<path d="M4 6h16M4 11h16M4 16h10"/>',
};
$$('.brand').forEach((el) => (el.innerHTML = logoSVG()));
$('#nav').innerHTML = Object.entries(PANES).map(([id, name]) => `<a href="#${id}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${NAV_ICONS[id]}</svg>${name}<small></small></a>`).join('');
function show(id) {
  if (!PANES[id]) id = 'overview';
  $$('[data-pane]').forEach((p) => (p.hidden = p.id !== id));
  $$('#nav a').forEach((a) => {
    const on = a.hash === '#' + id;
    if (on) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
    if (on) $('#nav').scrollLeft = a.offsetLeft - 60;
  });
  scrollTo(0, 0);
  if (!draft) return;
  if (id === 'stock') {
    paintStock(); // colours may have been renamed, added or removed
    stockNotes();
  }
  bar();
}
show(location.hash.slice(1));

// ---------- lists ----------
watchPhotos();
const colorIn = (id) => id.split('-').slice(2).join('-'); // the colour in men-essential-off-white
/** Where a tee's photo comes from: [file, colour, print] for an added colour, [file] for the others. */
function photoOf(id) {
  const [l, d] = id.split('-');
  const c = draft.colors[colorIn(id)];
  if (draft.designs[d].custom) {
    const path = draft.designs[d].photos[`${l}-${colorIn(id)}`];
    return [path ? shots.get(path)?.url || photoFile(path, '../') : BLANK];
  }
  return c?.custom ? [`../img/products/${l}-${d}-${baseOf(c.print)}.webp`, c.hex, c.print] : [`../img/products/${id}.webp`];
}
const shots = new Map(); // photos added on this page: path -> { url, content, type, stored }
const lineName = (l) => (l === 'men' ? 'Men' : 'Women');
/** The tee that stands for a design: black if it has it, of this line if it can be. */
function cover(d, l = 'men') {
  const all = [l, l === 'men' ? 'women' : 'men'].flatMap((x) => Object.keys(draft.colors).map((c) => [x, c]));
  const [x, c] = all.find(([x, c]) => sells(draft, x, d, c)) || [l, 'black'];
  return `${x}-${d}-${c}`;
}
const markOf = (d) => icon(d.custom ? 'tee' : d.id);
const photo = (id) => `<img ${imgSrc(photoOf(id)[0], draft.designs[id.split('-')[1]].custom ? {} : draft.colors[colorIn(id)])} alt="" width="780" height="530" loading="lazy">`;
const num = (path, label, holder = '') => `<input inputmode="numeric" data-kind="num" data-path="${path}" aria-label="${esc(label)}" placeholder="${holder}">`;
function paint() {
  const designs = designsOf(draft).map((c) => ({ ...c, name: esc(c.name) }));
  $('#design-prices').innerHTML = designs.map(
    (c) => `<div class="dp" data-design="${c.id}">${photo(cover(c.id))}<b>${c.name}<small></small></b>
      <label class="f"><span>Offer price</span><span class="rs">${num(`designs.${c.id}.price`, `${c.name} offer price`)}</span></label>
      <label class="f"><span>Regular price</span><span class="rs">${num(`designs.${c.id}.mrp`, `${c.name} regular price`)}</span></label></div>`,
  ).join('');
  paintColors();
  $('#text-list').innerHTML = designs.map(
    (c) => `<div class="tcard" data-design="${c.id}"><div class="tpic">${photo(cover(c.id))}<em></em>${c.custom ? `<div class="cedit"><button type="button" data-piece-edit="${c.id}" aria-label="Edit ${c.name}" title="Edit name and photos">${PEN}</button><button type="button" data-piece-remove="${c.id}" aria-label="Remove ${c.name}" title="Remove">${BIN}</button></div>` : ''}</div>
      <div class="tset"><h2>${markOf(c)}${c.name}</h2>
        <label class="f"><span>Tagline<small></small></span><textarea data-path="designs.${c.id}.tag" data-one maxlength="80"></textarea></label>
        <label class="f"><span>Description<small></small></span><textarea data-path="designs.${c.id}.blurb" maxlength="240"></textarea></label></div></div>`,
  ).join('');
  paintStock();
  fill();
  refresh();
}
const PEN = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/></svg>';
const BIN = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/></svg>';
const TIPS = [['Maroon', '#6b1f2a'], ['Rust', '#8c3b1c'], ['Bottle green', '#1f4d3a'], ['Royal blue', '#2456a6'], ['Purple', '#4a3a7a'], ['Charcoal', '#3d4249'], ['Mustard', '#d9a441'], ['Beige', '#cdb592'], ['Sage', '#9aa38a'], ['Sky blue', '#a9c4de'], ['Lavender', '#c9a9c4'], ['White', '#ffffff']];
function paintColors() {
  const list = colorsOf(draft);
  const full = list.length >= MAX_COLORS;
  $('#color-list').innerHTML = list.map((c) => `<div class="ccard" data-color="${c.id}">
      <div class="cpic">${photo(`men-wanderer-${c.id}`)}<em></em>${c.custom ? `<div class="cedit"><button type="button" data-dye-remove="${c.id}" aria-label="Remove ${esc(c.name)}" title="Remove">${BIN}</button></div>` : ''}</div>
      <div class="cname"><i class="cdot" style="background:${c.hex}"></i><input data-path="colors.${c.id}.name" maxlength="24" aria-label="${esc(c.name)} name">
        <label class="switch"><input type="checkbox" data-path="colors.${c.id}.on" aria-label="Show ${esc(c.name)} in the shop"><i></i></label></div></div>`).join('');
  $('#color-add').disabled = full;
  $('#color-hint').textContent = `Switch a colour off to hide its tees from the shop. Your offer and prices stay the same.${full ? ` ${MAX_COLORS} colours is the most, so remove one you added to make room.` : ''}`;
  fill($('#color-list'));
}
function colorNotes() {
  $$('.ccard').forEach((el) => {
    const id = el.dataset.color, c = draft.colors[id];
    const all = ['men', 'women'].flatMap((l) => designsOf(draft).filter((d) => sells(draft, l, d.id, id)).map((d) => `${l}-${d.id}-${id}`));
    const gone = all.filter((x) => stockOf(x).gone).length;
    const [text, tone] = !c.on ? ['Hidden', ''] : !saved.colors[id] ? ['New, not saved yet', 'new'] : gone ? [`${gone} of ${all.length} sold out`, 'out'] : ['', ''];
    const tag = el.querySelector('em');
    tag.textContent = text;
    tag.className = tone;
    el.classList.toggle('off', !c.on);
    el.querySelector('.switch').dataset.hint = c.on ? 'Shown in the shop. Click to hide' : 'Hidden from the shop. Click to show';
  });
}

// ---------- add a colour (its shade can't be changed afterwards) ----------
const look = { print: 'light', own: false, tip: '' }; // own = the print was chosen by hand
let drawing = 0;
async function drawLook() {
  const mine = ++drawing;
  const hex = $('#dye-pick').value;
  const pics = await Promise.all(['men-wanderer', 'women-grind'].map((id) => dyed(`../img/products/${id}-${baseOf(look.print)}.webp`, hex, look.print))).catch(() => null);
  if (!pics || mine !== drawing) return;
  $$('.dye-pics canvas').forEach((c, i) => {
    c.height = Math.round((c.width * pics[i].height) / pics[i].width);
    c.getContext('2d').drawImage(pics[i], 0, 0, c.width, c.height);
  });
}
function setLook(hex) {
  $('#dye-pick').value = hex;
  if (document.activeElement !== $('#dye-hex')) $('#dye-hex').value = hex;
  if (!look.own) look.print = printFor(hex);
  $$('[data-print]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.print === look.print)));
  $$('[data-tip]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tip === hex)));
  drawLook();
}
$('#dye-tips').innerHTML = TIPS.map(([name, hex]) => `<button type="button" data-tip="${hex}" aria-label="${name}" title="${name}"><i style="background:${hex}"></i></button>`).join('');
function openLook() {
  // a new one starts from the first suggestion that isn't in the shop yet
  const taken = colorsOf(draft).map((x) => x.name.toLowerCase());
  const [name, hex] = TIPS.find(([n]) => !taken.includes(n.toLowerCase())) || ['', '#6b1f2a'];
  Object.assign(look, { tip: name, own: false });
  $('#dye-name').value = name;
  $('#dye-name').classList.remove('bad');
  $('#dye-hex').classList.remove('bad');
  $('#dye-msg').textContent = '';
  $('#dye-hex').value = hex;
  setLook(hex);
  $('#dye').showModal();
  $('#dye-name').select();
}
$('#dye').addEventListener('click', (e) => {
  const tip = e.target.closest('[data-tip]');
  const print = e.target.closest('[data-print]');
  if (e.target.id === 'dye' || e.target.id === 'dye-no') return $('#dye').close();
  if (print) {
    Object.assign(look, { own: true, print: print.dataset.print });
    setLook($('#dye-pick').value);
  }
  if (tip) {
    const name = tip.getAttribute('aria-label');
    // a name typed by hand stays
    if (!$('#dye-name').value.trim() || $('#dye-name').value === look.tip) $('#dye-name').value = look.tip = name;
    $('#dye-hex').classList.remove('bad');
    $('#dye-msg').textContent = '';
    setLook(tip.dataset.tip);
  }
});
$('#dye-pick').addEventListener('input', (e) => {
  $('#dye-hex').classList.remove('bad');
  setLook(e.target.value);
});
$('#dye-hex').addEventListener('input', (e) => {
  const v = '#' + e.target.value.replace(/[^0-9a-f]/gi, '').slice(0, 6).toLowerCase();
  e.target.classList.remove('bad');
  if (v.length === 7) setLook(v);
});
$('#dye-name').addEventListener('input', (e) => e.target.classList.remove('bad'));
$('#dye-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('#dye-name').value.trim();
  const code = $('#dye-hex').value.trim().replace(/^#?/, '#').toLowerCase();
  const stop = (el, msg) => {
    el.classList.add('bad');
    el.focus();
    $('#dye-msg').textContent = msg;
  };
  if (!name) return stop($('#dye-name'), 'Give the colour a name.');
  if (colorsOf(draft).some((c) => c.name.trim().toLowerCase() === name.toLowerCase())) return stop($('#dye-name'), `You already have a colour called ${name}.`);
  if (!/^#[0-9a-f]{6}$/.test(code)) return stop($('#dye-hex'), 'A colour code is # and 6 letters or digits, like #6b1f2a.');
  const id = 'c' + Date.now().toString(36);
  draft.colors[id] = { on: true, name, hex: code, print: look.print, custom: true };
  color = id;
  $('#dye').close();
  paintColors();
  paintStock();
  refresh();
  $(`.ccard[data-color="${id}"]`).scrollIntoView({ block: 'nearest', behavior: 'smooth' });
});
let byMouse = false;
$('#color-add').addEventListener('click', (e) => {
  byMouse = e.detail > 0;
  openLook();
});
// the button gets the focus back; after a mouse click that would only leave an outline on it
$('#dye').addEventListener('close', () => byMouse && $('#color-add').blur());
// the save bar appears with the first change: move the page up if it lands on the card being edited
$('#panes').addEventListener('input', (e) =>
  requestAnimationFrame(() => {
    const card = e.target.closest('.ccard, .tcard');
    if (!card) return;
    const over = card.getBoundingClientRect().bottom + 16 - $('#savebar').getBoundingClientRect().top;
    if (!$('#savebar').hidden && over > 0) scrollBy({ top: over, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }),
);
$('#color-list').addEventListener('click', async (e) => {
  const id = e.target.closest('[data-dye-remove]')?.dataset.dyeRemove;
  if (!id) return;
  const { name } = draft.colors[id];
  if (!(await ask({ title: `Remove ${name}?`, yes: 'Remove', no: 'Keep it', danger: true, text: saved.colors[id] ? 'It leaves every design, and its stock numbers are deleted when you save. To hide it for a while, use the switch instead.' : 'This colour isn’t saved yet, so it can’t be brought back.' }))) return;
  delete draft.colors[id];
  for (const key of Object.keys(draft.stock)) if (colorIn(key) === id) delete draft.stock[key];
  paintColors();
  paintStock();
  refresh();
});

// a tagline is one sentence: no line breaks
$('#text-list').addEventListener('keydown', (e) => e.key === 'Enter' && e.target.matches('[data-one]') && e.preventDefault());
function textNotes() {
  $$('.tcard').forEach((el) => {
    const id = el.dataset.design, d = draft.designs[id], was = saved.designs[id];
    el.querySelector('em').textContent = !was || d.tag.trim() !== was.tag || d.blurb.trim() !== was.blurb || d.name !== was.name || JSON.stringify(d.photos) !== JSON.stringify(was.photos) ? 'Not saved yet' : '';
    el.querySelectorAll('textarea').forEach((t) => (t.parentElement.querySelector('small').textContent = `${t.value.length} / ${t.maxLength}`));
  });
}

// ---------- add or edit a design ----------
const piece = { id: null, line: 'men', slot: '', photos: {}, ask: 0 };
let pieceMouse = false;
const slotCount = (l) => Object.keys(piece.photos).filter((k) => k.startsWith(l + '-') && draft.colors[k.slice(l.length + 1)]).length;
function paintSlots() {
  $$('[data-side]').forEach((b) => {
    b.textContent = `${lineName(b.dataset.side)} (${slotCount(b.dataset.side)})`;
    b.setAttribute('aria-pressed', String(b.dataset.side === piece.line));
  });
  $('#slots').innerHTML = colorsOf(draft).map((c) => {
    const key = `${piece.line}-${c.id}`, path = piece.photos[key];
    return `<div class="slot${path ? ' has' : ''}"><button type="button" data-slot="${key}" aria-label="${path ? 'Replace' : 'Add'} the photo for ${esc(c.name)}, ${lineName(piece.line)}">${path ? `<img src="${shots.get(path)?.url || photoFile(path, '../')}" alt="">` : '<i aria-hidden="true"></i>'}</button>${path ? `<button type="button" class="slot-x" data-unslot="${key}" aria-label="Remove the photo for ${esc(c.name)}" title="Remove">×</button>` : ''}
      <span><i class="cdot" style="background:${c.hex}"></i>${esc(c.name)}</span></div>`;
  }).join('');
}
function openPiece(id = null, l = line) {
  const d = id && draft.designs[id];
  Object.assign(piece, { id, line: l, photos: { ...d?.photos } });
  $('#piece-title').textContent = d ? `Edit The ${d.name}` : 'Add a design';
  $('#piece-yes').textContent = d ? 'Update design' : 'Add design';
  $('#piece-name').value = d ? d.name : '';
  $('#piece-tag').value = d ? d.tag : '';
  $('#piece-blurb').value = d ? d.blurb : '';
  $('#piece-msg').textContent = '';
  $$('#piece .bad').forEach((el) => el.classList.remove('bad'));
  paintSlots();
  $('#piece').showModal();
  $('#piece-name').focus();
}
/** Makes any picture web-sized. Drawing it again also drops hidden data, such as where it was taken. */
async function takePhoto(file, key) {
  const say = (msg) => ($('#piece-msg').textContent = msg);
  say('');
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return say('Use a JPG, PNG or WebP picture.');
  if (file.size > 25e6) return say('This picture is over 25 MB. Use a smaller one.');
  const pic = await createImageBitmap(file).catch(() => null);
  if (!pic) return say('This picture could not be opened. Try another one.');
  if (pic.width < 600) return say(`This picture is only ${pic.width} pixels wide. Use one of at least 600.`);
  if (pic.width < pic.height) return say('This picture is upright. Use a wide one, with front and back side by side.');
  const c = document.createElement('canvas');
  const k = Math.min(1, 1400 / pic.width);
  c.width = Math.round(pic.width * k);
  c.height = Math.round(pic.height * k);
  const x = c.getContext('2d');
  x.fillStyle = '#050505'; // behind a cut-out picture
  x.fillRect(0, 0, c.width, c.height);
  x.drawImage(pic, 0, 0, c.width, c.height);
  const make = (type) => new Promise((done) => c.toBlob(done, type, 0.85));
  let blob = await make('image/webp');
  if (blob?.type !== 'image/webp') blob = await make('image/jpeg'); // Safari can't write WebP
  if (!blob) return say('This picture could not be prepared. Try another one.');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let raw = '';
  for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
  const path = `img/designs/${key}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.${blob.type === 'image/webp' ? 'webp' : 'jpg'}`;
  shots.set(path, { url: URL.createObjectURL(blob), content: btoa(raw), type: blob.type, stored: false });
  piece.photos[key] = path;
  paintSlots();
}
$('#design-add').addEventListener('click', (e) => {
  pieceMouse = e.detail > 0;
  openPiece();
});
$('#piece').addEventListener('close', () => pieceMouse && $('#design-add').blur());
$('#piece').addEventListener('click', (e) => {
  if (e.target.id === 'piece' || e.target.id === 'piece-no') return $('#piece').close();
  const side = e.target.closest('[data-side]');
  const slot = e.target.closest('[data-slot]');
  const off = e.target.closest('[data-unslot]');
  if (side) {
    piece.line = side.dataset.side;
    paintSlots();
  }
  if (off) {
    delete piece.photos[off.dataset.unslot];
    paintSlots();
  }
  if (slot) {
    piece.slot = slot.dataset.slot;
    $('#piece-file').value = '';
    $('#piece-file').click();
  }
});
$('#piece-file').addEventListener('change', (e) => e.target.files[0] && takePhoto(e.target.files[0], piece.slot));
// pictures can be dropped on a colour too; a miss must not make the browser leave the page
for (const kind of ['dragover', 'drop'])
  $('#piece').addEventListener(kind, (e) => {
    e.preventDefault();
    const slot = e.target.closest('.slot')?.querySelector('[data-slot]');
    if (kind === 'drop' && slot && e.dataTransfer.files[0]) takePhoto(e.dataTransfer.files[0], slot.dataset.slot);
  });
$('#piece').addEventListener('input', (e) => e.target.classList.remove('bad'));
$('#piece-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('#piece-name').value.trim().replace(/^the\s+/i, ''); // the shop adds "The" itself
  const stop = (el, msg) => {
    el?.classList.add('bad');
    el?.focus();
    $('#piece-msg').textContent = msg;
  };
  if (!name) return stop($('#piece-name'), 'Give the design a name.');
  if (designsOf(draft).some((d) => d.id !== piece.id && d.short.toLowerCase() === name.toLowerCase())) return stop($('#piece-name'), `You already have a design called ${name}.`);
  if (!$('#piece-tag').value.trim()) return stop($('#piece-tag'), 'Add a tagline.');
  if (!$('#piece-blurb').value.trim()) return stop($('#piece-blurb'), 'Add a description.');
  if (!slotCount('men') && !slotCount('women')) return stop(null, 'Add at least one photo.');
  const id = piece.id || 'd' + Date.now().toString(36);
  const was = draft.designs[id];
  draft.designs[id] = { price: was?.price ?? null, mrp: was?.mrp ?? null, tag: $('#piece-tag').value.trim(), blurb: $('#piece-blurb').value.trim(), name, photos: piece.photos, custom: true };
  design = id;
  line = slotCount(piece.line) ? piece.line : slotCount('men') ? 'men' : 'women';
  $('#piece').close();
  paint();
});
$('#stock-list').addEventListener('click', (e) => {
  const need = e.target.closest('[data-need]');
  if (!need) return;
  pieceMouse = false;
  openPiece(design);
  $(`[data-slot="${line}-${need.dataset.need}"]`).focus();
});
$('#text-list').addEventListener('click', async (e) => {
  const edit = e.target.closest('[data-piece-edit]')?.dataset.pieceEdit;
  if (edit) return openPiece(edit, 'men');
  const id = e.target.closest('[data-piece-remove]')?.dataset.pieceRemove;
  if (!id) return;
  const { name } = draft.designs[id];
  if (!(await ask({ title: `Remove The ${name}?`, yes: 'Remove', no: 'Keep it', danger: true, text: saved.designs[id] ? 'It leaves the shop, and its price and stock numbers are deleted when you save.' : 'This design isn’t saved yet, so it can’t be brought back.' }))) return;
  delete draft.designs[id];
  for (const key of Object.keys(draft.stock)) if (key.split('-')[1] === id) delete draft.stock[key];
  if (design === id) design = BASE_COLLECTIONS[0].id;
  paint();
});

function paintStock() {
  const list = designsOf(draft);
  const c = list.find((x) => x.id === design);
  $('#design-add').disabled = list.length >= MAX_DESIGNS;
  $('#design-add').title = list.length >= MAX_DESIGNS ? `${MAX_DESIGNS} designs is the most the shop can hold` : '';
  $$('[data-line]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.line === line)));
  $('#picker').innerHTML = list.map((x) => `<button type="button" data-pick="${x.id}" aria-pressed="${x.id === design}">${photo(cover(x.id, line))}<span><b>${esc(x.short)}</b><small></small></span></button>`).join('');
  $('#stock-list').innerHTML = colorsOf(draft).map((col) => {
    const id = `${line}-${design}-${col.id}`;
    const { name } = col;
    if (!sells(draft, line, design, col.id))
      return `<div class="srow none"><div class="swho"><i class="cdot" style="background:${col.hex}"></i><div><b>${esc(name)}</b><small>No photo yet</small></div></div><p>Not sold in this design. Add a photo to start selling it.</p><button type="button" class="ghost" data-need="${col.id}" aria-label="Add a photo of ${esc(c.name)} in ${esc(name)}">Add photo</button></div>`;
    return `<div class="srow" data-id="${id}" data-color="${col.id}"><div class="swho">${photo(id)}<div><b>${esc(name)}</b><small></small></div></div>
      <div class="scells">${SIZES.map((s) => `<label><span>${s}</span>${num(`stock.${id}.${s}`, `${c.name}, ${name}, ${line}, size ${s}`, '∞')}</label>`).join('')}
        <label class="sall"><span>All</span><input inputmode="numeric" data-all maxlength="5" placeholder="Set" aria-label="${esc(name)}: set every size to"></label></div>
      <div class="sbulk"><button type="button" class="ghost" data-fill="0" aria-label="${esc(name)}: mark every size sold out">Sold out</button><button type="button" class="ghost" data-fill="" aria-label="${esc(name)}: no limit on any size">No limit</button></div></div>`;
  }).join('');
  fill($('#stock-list'));
}
function fillRow(row, n) {
  for (const s of SIZES) put(draft, `stock.${row.dataset.id}.${s}`, n);
  fill(row);
  refresh();
}
$('#stock-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-fill]');
  if (!b) return;
  const row = b.closest('.srow');
  row.querySelector('[data-all]').value = '';
  fillRow(row, b.dataset.fill === '0' ? 0 : undefined);
});
$('#stock-list').addEventListener('input', (e) => {
  if (!e.target.matches('[data-all]')) return;
  e.target.value = e.target.value.replace(/\D/g, '');
  if (e.target.value) fillRow(e.target.closest('.srow'), +e.target.value);
});
$('#stock').addEventListener('click', (e) => {
  const l = e.target.closest('[data-line]');
  const d = e.target.closest('[data-pick]');
  if (!l && !d) return;
  if (l) line = l.dataset.line;
  if (d) design = d.dataset.pick;
  paintStock();
  refresh();
  // the buttons were redrawn: give the focus back to keyboard users only, so a click leaves no outline
  if (!e.detail) $(l ? `[data-line="${line}"]` : `[data-pick="${design}"]`).focus();
});
$('#stock-list').addEventListener('focusout', (e) => e.target.matches('[data-all]') && (e.target.value = ''));
// the preview follows whichever design or colour is being edited
$('#panes').addEventListener('focusin', (e) => {
  const d = e.target.closest('[data-design]')?.dataset.design;
  const c = e.target.closest('[data-color]')?.dataset.color;
  if (!d && !c) return;
  design = d || design;
  color = c || color;
  if (d) paintStock();
  refresh(true);
});

// ---------- shortcuts ----------
$('#offer').addEventListener('click', (e) => {
  const b = e.target.closest('[data-days]');
  if (!b) return;
  const day = new Date(Date.now() + 330 * 6e4 + b.dataset.days * 864e5).toISOString().slice(0, 10);
  draft.offer.endsAt = b.dataset.days ? `${day}T23:59:59+05:30` : null;
  fill($('#offer'));
  refresh();
});
$('#design-prices').addEventListener('focusout', () => setTimeout(() => draft && designPrices())); // a cleared price shows the shop price again
$('#prices').addEventListener('click', (e) => {
  const b = e.target.closest('[data-off]');
  if (!b || !draft.mrp) return;
  draft.price = Math.max(1, Math.round(draft.mrp * (1 - b.dataset.off / 100)));
  fill($('#prices'));
  refresh();
});

// ---------- stock numbers ----------
const LOW = 5; // same limit as "Only 3 left" in the shop
function stockOf(id) {
  const n = SIZES.map((s) => draft.stock[id]?.[s]);
  const off = !draft.colors[colorIn(id)].on;
  const counted = n.filter((x) => x !== undefined);
  return { off, counted: counted.length, total: counted.reduce((a, b) => a + b, 0), gone: n.every((x) => x === 0), out: counted.filter((x) => x === 0).length, low: counted.filter((x) => x > 0 && x <= LOW).length };
}
const idsOf = (d, lines = ['men', 'women']) => lines.flatMap((l) => Object.keys(draft.colors).filter((c) => sells(draft, l, d, c)).map((c) => `${l}-${d}-${c}`));
/** Tees left per size, over the colours on sale. */
function stockTotal() {
  const rows = idsOf(design, [line]).filter((id) => !stockOf(id).off);
  const col = (s) => rows.map((id) => draft.stock[id]?.[s]);
  const every = SIZES.flatMap(col);
  const counted = every.filter((x) => x !== undefined);
  const box = (cells, cls = '') => {
    const n = cells.filter((x) => x !== undefined);
    const total = n.reduce((x, y) => x + y, 0);
    const open = n.length < cells.length; // some colours have no limit in this size
    const tone = !n.length || open ? '' : total === 0 ? 'zero' : total <= LOW ? 'low' : '';
    return `<span class="${cls} ${tone}"><b>${n.length ? total.toLocaleString('en-IN') : '∞'}</b>${n.length && open ? '<small>+ ∞</small>' : ''}</span>`;
  };
  const gone = counted.filter((x) => x === 0).length;
  const low = counted.filter((x) => x > 0 && x <= LOW).length;
  const note = gone ? `<p class="zero"><b>${gone}</b> sold out</p>` : low ? `<p class="low"><b>${low}</b> running low</p>` : '<p class="fine">In stock</p>';
  $('#stock-total').innerHTML = `<div><b>Total left</b><small>${line === 'men' ? 'Men’s' : 'Women’s'} ${esc(designsOf(draft).find((x) => x.id === design).short)}</small></div>${
    counted.length
      ? SIZES.map((s) => box(col(s))).join('') + box(every, 'all') + note
      : '<p class="none">Nothing is counted yet. Type a number above to see your totals.</p>'
  }`;
}
function stockNotes() {
  $$('.srow[data-id]').forEach((row) => {
    const s = stockOf(row.dataset.id);
    row.querySelector('small').textContent = s.off ? 'Colour is off' : s.gone ? 'Sold out' : !s.counted ? 'No limit' : s.counted < SIZES.length ? `${s.total} left + ∞` : `${s.total} left`;
    row.classList.toggle('out', s.gone || s.off);
    row.querySelectorAll('[data-path]').forEach((i) => {
      i.classList.toggle('zero', i.value === '0');
      i.classList.toggle('low', i.value !== '' && +i.value > 0 && +i.value <= LOW);
    });
  });
  stockTotal();
  $$('[data-pick]').forEach((b) => {
    const all = idsOf(b.dataset.pick, [line]).map(stockOf).filter((s) => !s.off);
    const gone = all.filter((s) => s.gone).length;
    const low = all.filter((s) => !s.gone && (s.low || s.out)).length;
    b.querySelector('small').textContent = !saved.designs[b.dataset.pick] ? 'Not saved yet' : !all.length ? `Not in ${lineName(line).toLowerCase()}’s` : gone ? `${gone} sold out` : low ? `${low} running low` : 'In stock';
    b.classList.toggle('warn', !!(gone || low));
  });
}

// ---------- overview ----------
const longDate = (iso) => new Date(iso).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long' });
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
function overview(st, live, ended) {
  const base = { mrp: st.mrp, price: live ? st.price : st.mrp };
  const state = !live ? 'No offer running' : ended ? `Ended on ${longDate(st.offer.endsAt)}, price kept` : st.offer.endsAt ? `Ends on ${longDate(st.offer.endsAt)}` : 'No end date';
  $('#ov-price').innerHTML = `<b>${rupees(base.price)}</b>${base.price < base.mrp ? `<s>${rupees(base.mrp)}</s>` : ''}<p>${live ? `<em>${esc(st.offer.name)}</em> ` : ''}${state}</p>`;
  const all = designsOf(st).flatMap((c) => idsOf(c.id)).map(stockOf).filter((s) => !s.off);
  const gone = all.filter((s) => s.gone).length;
  const low = all.filter((s) => !s.gone && (s.low || s.out)).length;
  const counted = all.some((s) => s.counted);
  const on = colorsOf(st).filter((c) => c.on);
  $('#ov-tiles').innerHTML = `
    <a href="#stock"><span>Tees in stock</span><b>${counted ? all.reduce((a, s) => a + s.total, 0).toLocaleString('en-IN') : 'Not counted'}</b><small>${counted ? 'In the sizes you count' : 'Every size shows as available'}</small></a>
    <a href="#stock"><span>Sold out</span><b>${gone}</b><small>of ${all.length} tees on sale</small></a>
    <a href="#colours"><span>Colours on sale</span><b class="dots">${on.map((c) => `<i style="background:${st.colors[c.id].hex}"></i>`).join('')}</b><small>${on.length} of ${colorsOf(st).length}</small></a>`;
  const todo = [];
  if (live && ended) todo.push(['offer', `${st.offer.name} ended on ${longDate(st.offer.endsAt)}, but its name and price are still showing.`, 'Update offer']);
  if (gone) todo.push(['stock', `${plural(gone, 'tee is', 'tees are')} sold out in every size.`, 'Open stock']);
  if (low) todo.push(['stock', `${plural(low, 'tee has', 'tees have')} sizes that are sold out or have ${LOW} or fewer left.`, 'Open stock']);
  if (st.shippingFee === null) todo.push(['prices', 'No shipping fee is set, so customers see “Confirmed with order”.', 'Set shipping']);
  $('#ov-todo').innerHTML = todo.length ? todo.map(([to, msg, act]) => `<li><span>${esc(msg)}</span><a href="#${to}">${act}</a></li>`).join('') : '<li><span>Nothing right now. Your shop is up to date.</span></li>';
  const note = { offer: live ? (ended ? 'Ended' : 'On') : 'Off', prices: rupees(base.price), stock: gone ? `${gone} sold out` : low ? `${low} low` : '', colours: `${on.length} on` };
  const tone = { offer: live ? (ended ? 'low' : 'ok') : '', stock: gone ? 'bad' : low ? 'low' : '' };
  $$('#nav a').forEach((a) => {
    const el = a.querySelector('small');
    el.textContent = note[a.hash.slice(1)] || '';
    el.className = tone[a.hash.slice(1)] || '';
  });
}

// ---------- offer history ----------
const fullDate = (iso) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
let editing = null; // whose dates are being edited: 'offer', or a position in the closed list
const span = (a, b) => {
  const h = Math.floor((Date.parse(b) - Date.parse(a)) / 36e5);
  return h < 1 ? 'Under an hour' : h < 48 ? plural(h, 'hour') : `${Math.floor(h / 24)} days`;
};
/** key = where its dates can be edited, or undefined. closedText = shown while there is no closing date. */
function offerCard(o, { label, tone = '', key, started, closedText = 'Not recorded' }) {
  const own = Object.entries(o.designs).filter(([, d]) => d.price || d.mrp).map(([id, d]) => ({ id, short: BASE_COLLECTIONS.find((c) => c.id === id)?.short || esc(d.name) })).map((c) => {
    const mrp = o.designs[c.id].mrp ?? o.mrp;
    const price = Math.min(o.designs[c.id].price ?? o.price, mrp);
    return `${c.short} ${rupees(price)}${price < mrp ? ` <s>${rupees(mrp)}</s>` : ''}`;
  });
  const past = typeof key === 'number';
  const edit = key !== undefined && editing === key;
  const day = (name, title, iso, none, canEdit) => {
    const path = `${past ? `pastOffers.${key}` : 'offer'}.${name}`;
    if (edit && canEdit) return `<label class="f"><span>${title}</span><input type="datetime-local" data-kind="date" data-path="${path}"></label>`;
    return `<dt>${title}</dt><dd>${iso ? fullDate(iso) : canEdit ? `<button type="button" class="add" data-edit="${key}">Add date</button>` : none}</dd>`;
  };
  const end = o.closedAt || (closedText === 'Still running' ? new Date().toISOString() : null);
  const btns = key === undefined ? '' : `<div class="oc-btns"><button type="button" class="ghost" data-edit="${edit ? '' : key}">${edit ? 'Done' : 'Edit dates'}</button>${past ? `<button type="button" class="ghost" data-forget="${key}" aria-label="Remove ${esc(o.name)} from the list">Remove</button>` : ''}</div>`;
  return `<li class="${tone}">
    <div class="oc-top"><div><h3>${esc(o.name)}</h3><em>${label}</em></div>
      <p><b>${rupees(o.price)}</b>${o.price < o.mrp ? `<s>${rupees(o.mrp)}</s><small>${Math.round((1 - o.price / o.mrp) * 100)}% off</small>` : ''}</p></div>
    <dl class="oc-days">
      <div>${day('startedAt', 'Started', o.startedAt, started, !started)}</div>
      <div>${day('endsAt', 'End date set', o.endsAt, 'No end date', false)}</div>
      <div>${day('closedAt', 'Closed', o.closedAt, closedText, past)}</div>
      <div>${o.startedAt && end && !edit ? `<dt>${o.closedAt ? 'Ran for' : 'Running for'}</dt><dd>${span(o.startedAt, end)}</dd>` : ''}</div>
    </dl>
    <div class="oc-foot"><p><span>Shop heading: <b>${esc(o.headline)}</b></span><span>After the end date: <b>${o.afterEnd === 'keep' ? 'Offer price stays' : 'Regular price'}</b></span>${own.length ? `<span>Own prices: <b>${own.join(', ')}</b></span>` : ''}</p>${btns}</div></li>`;
}
function offerHistory(st, ended) {
  if (document.activeElement?.matches('#offer-list input')) return; // don't replace a date while it is being typed
  const { closed, isNew } = offerChange(saved, st);
  const cards = [];
  if (st.offer.on) {
    const now = { ...st.offer, price: st.price, mrp: st.mrp, designs: st.designs, startedAt: isNew ? null : st.offer.startedAt };
    const kept = st.offer.afterEnd === 'keep';
    if (isNew) cards.push(offerCard(now, { label: 'Starts when you save', tone: 'wait', started: 'When you save', closedText: 'Not started' }));
    else if (!ended) cards.push(offerCard(now, { label: 'Running now', tone: 'running', key: 'offer', closedText: 'Still running' }));
    else cards.push(offerCard(kept ? now : { ...now, closedAt: st.offer.endsAt }, { label: kept ? 'Ended, price still on' : 'Ended', tone: 'wait', key: 'offer', closedText: 'Not closed yet' }));
  }
  if (closed) cards.push(offerCard(closed.closedAt === closed.endsAt ? closed : { ...closed, closedAt: null }, { label: 'Closes when you save', tone: 'wait', started: 'Not recorded', closedText: 'When you save' }));
  st.pastOffers.forEach((o, i) => cards.push(offerCard(o, { label: 'Closed', key: i })));
  $('#offer-list').innerHTML = cards.join('') || '<li>No offers yet. Fill in the details above and press Start offer.</li>';
  fill($('#offer-list'));
}
$('#offer-list').addEventListener('click', (e) => {
  const edit = e.target.closest('[data-edit]');
  const forget = e.target.closest('[data-forget]');
  if (!edit && !forget) return;
  const was = editing;
  if (forget) draft.pastOffers.splice(+forget.dataset.forget, 1);
  const to = edit?.dataset.edit;
  editing = !to ? null : to === 'offer' ? to : +to;
  refresh();
  (forget ? $('#offer-history') : to ? $('#offer-list input') : $(`[data-edit="${was}"]`))?.focus();
});

// ---------- start and close ----------
function offerState() {
  const o = saved.offer;
  const over = !!o.endsAt && Date.parse(o.endsAt) <= Date.now();
  $('#offer-state').textContent = !o.on ? 'No offer running' : over ? `${o.name} has ended` : `${o.name} is running`;
  $('#offer-when').textContent = !o.on
    ? 'Tees sell at the regular price. Fill in the details, then start the offer.'
    : over
      ? `Its end date was ${fullDate(o.endsAt)}.${o.afterEnd === 'keep' ? ' The offer price stays until you close it.' : ' Tees are back at the regular price.'}`
      : `${o.startedAt ? `Started ${fullDate(o.startedAt)}. ` : ''}${o.endsAt ? `Ends ${fullDate(o.endsAt)}.` : 'No end date, so it runs until you close it.'}`;
  $('#offer-go').textContent = o.on ? 'Close offer' : 'Start offer';
  $('#offer-go').className = o.on ? 'ghost' : 'primary';
}
// both save at once, so the date recorded is the moment the shop changes
$('#offer-go').addEventListener('click', async () => {
  const start = !saved.offer.on;
  const past = !!draft.offer.endsAt && Date.parse(draft.offer.endsAt) <= Date.now();
  if (blocked(problem() || (start && past ? { path: 'offer.endsAt', msg: 'This end date has passed. Choose a new one, or “No end date”.' } : null))) return;
  const now = normalize(draft);
  const rows = changes().filter(([l]) => l !== 'Offer');
  const more = rows.length ? ` ${rows.length === 1 ? 'This unsaved change is' : 'These unsaved changes are'} saved too:` : '';
  const yes = await ask(start
    ? { title: `Start ${now.offer.name}?`, yes: 'Start offer', no: 'Not yet', rows, text: `Tees sell at ${rupees(now.price)} ${now.offer.endsAt ? `until ${fullDate(now.offer.endsAt)}` : 'until you close the offer'}. Today is recorded as the start date.${more}` }
    : { title: `Close ${saved.offer.name}?`, yes: 'Close offer', no: 'Not now', rows, text: `Tees go back to the regular price of ${rupees(now.mrp)} and the offer banner disappears. The closing date is recorded.${more}` });
  if (!yes) return;
  draft.offer.on = start;
  refresh();
  save();
});

// ---------- shop preview ----------
function preview(st, live, ended) {
  // a design may have no photos for this line, or none at all in the colours on sale
  const inLine = (l) => colorsOf(st).filter((c) => c.on && sells(st, l, design, c.id));
  const l = inLine(line).length ? line : line === 'men' ? 'women' : 'men';
  const on = inLine(l);
  const d = designsOf(st).find((c) => c.id === design);
  if (!on.length) {
    $('#pv').innerHTML = `<p class="pv-bar">The Monk Brothers</p><h3>${esc(d.name)}</h3><p class="pv-ship">Not in the shop: it has no photo in a colour that is switched on.</p>`;
    return;
  }
  const col = on.find((c) => c.id === color) || on[0];
  const id = `${l}-${design}-${col.id}`;
  const p = priceOf(st, design);
  const s = stockOf(id);
  const running = live && st.offer.endsAt && !ended;
  $('#pv').innerHTML = `<p class="pv-bar">${live ? `<b>${esc(st.offer.name)}</b>` : 'The Monk Brothers'}${running ? ' · Ends in <span id="pv-left"></span>' : ''}</p>
    <h3>${esc(live ? st.offer.headline : 'The drop')}</h3>
    <div class="pv-card"><div class="pv-img">${photo(id)}${s.gone ? '<em class="gone">Sold out</em>' : p.save ? `<em>−${Math.round((1 - p.price / p.mrp) * 100)}%</em>` : ''}</div>
      <div class="pv-body"><b>${esc(d.name)} Tee</b><small>${esc(st.colors[col.id].name)} · ${lineName(l)}</small>
      <div class="pv-sw">${on.map((c) => `<button type="button" data-pv="${c.id}" aria-label="Preview ${esc(st.colors[c.id].name)}" aria-pressed="${c.id === col.id}"><i style="background:${st.colors[c.id].hex}"></i></button>`).join('')}</div>
      <p class="pv-price"><b>${rupees(p.price)}</b>${p.save ? `<s>${rupees(p.mrp)}</s>` : ''}</p>
      <div class="pv-sizes">${SIZES.map((z) => `<span class="${st.stock[id]?.[z] === 0 ? 'none' : ''}">${z}</span>`).join('')}</div>
      <p class="pv-tag">${esc(st.designs[design].tag)}</p></div></div>
    <p class="pv-ship">Shipping: ${st.shippingFee === null ? 'Confirmed with order' : st.shippingFee ? rupees(st.shippingFee) : 'Free'}</p>`;
  $('#pv-note').textContent = dirty() ? 'Includes your unsaved changes.' : 'Matches your saved settings.';
  tick();
}
function tick() {
  const el = $('#pv-left');
  if (!el || !draft) return;
  const ms = Date.parse(draft.offer.endsAt) - Date.now();
  if (!(ms > 0)) return refresh();
  el.textContent = `${Math.floor(ms / 864e5)}d ${pad(Math.floor(ms / 36e5) % 24)}h ${pad(Math.floor(ms / 6e4) % 60)}m`;
}
setInterval(tick, 1000);
$('#pv').addEventListener('click', (e) => {
  const b = e.target.closest('[data-pv]');
  if (!b) return;
  color = b.dataset.pv;
  refresh();
  $(`[data-pv="${color}"]`).focus();
});

// ---------- what changed ----------
// compared after normalizing, so an emptied stock row equals one that was never filled in
const dirty = () => !!draft && (retry || JSON.stringify(normalize(draft)) !== JSON.stringify(saved));
function changes() {
  const now = normalize(draft);
  const list = [];
  const add = (label, a, b, f = (v) => v) => a !== b && list.push([label, f(a), f(b)]);
  const money = (none) => (v) => (v === null ? none : rupees(v));
  const onOff = (v) => (v ? 'On' : 'Off');
  add('Offer', saved.offer.on, now.offer.on, onOff);
  add('Offer name', saved.offer.name, now.offer.name);
  add('Shop heading', saved.offer.headline, now.offer.headline);
  add('Offer ends', saved.offer.endsAt, now.offer.endsAt, (v) => (v ? new Date(v).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) : 'No end date'));
  add('When it ends', saved.offer.afterEnd, now.offer.afterEnd, (v) => (v === 'keep' ? 'Keep offer price' : 'Regular price'));
  const when = (v) => (v ? fullDate(v) : 'Not recorded');
  add(`${now.offer.name}, started`, saved.offer.startedAt, now.offer.startedAt, when);
  // pair up the closed offers by what can't be edited; one without a partner was removed
  const left = [...now.pastOffers];
  const take = (same) => left.splice(left.findIndex(same), 1)[0];
  const id = (o) => JSON.stringify({ ...o, startedAt: 0, closedAt: 0 });
  const whole = (o) => JSON.stringify(o);
  const edited = saved.pastOffers.filter((o) => (left.some((x) => whole(x) === whole(o)) ? !take((x) => whole(x) === whole(o)) : true));
  for (const o of edited) {
    if (!left.some((x) => id(x) === id(o))) {
      list.push([`${o.name}, in All offers`, 'Listed', 'Removed']);
      continue;
    }
    const b = take((x) => id(x) === id(o));
    add(`${o.name}, started`, o.startedAt, b.startedAt, when);
    add(`${o.name}, closed`, o.closedAt, b.closedAt, when);
  }
  add('Offer price', saved.price, now.price, rupees);
  add('Regular price', saved.mrp, now.mrp, rupees);
  add('Shipping', saved.shippingFee, now.shippingFee, (v) => (v === 0 ? 'Free' : money('Not set')(v)));
  for (const c of designsOf(saved)) if (!now.designs[c.id]) list.push([`${c.name}, in Designs`, 'Listed', 'Removed']);
  for (const c of designsOf(now)) {
    const a = saved.designs[c.id], b = now.designs[c.id];
    if (!a) {
      list.push([`${c.name}, in Designs`, 'Not listed', 'Added']);
      continue;
    }
    if (c.custom) {
      add(`The ${a.name}, name`, a.name, b.name);
      const n = [a, b].map((x) => Object.keys(x.photos).length);
      if (JSON.stringify(a.photos) !== JSON.stringify(b.photos)) list.push([`${c.name}, photos`, plural(n[0], 'photo'), n[0] === n[1] ? 'Replaced' : plural(n[1], 'photo')]);
    }
    add(`${c.name}, offer price`, a.price, b.price, money('Shop price'));
    add(`${c.name}, regular price`, a.mrp, b.mrp, money('Shop price'));
    add(`${c.name}, tagline`, a.tag, b.tag);
    add(`${c.name}, description`, a.blurb, b.blurb);
  }
  for (const c of BASE_COLORS) {
    const a = saved.colors[c.id], b = now.colors[c.id];
    add(`${c.name}`, a.on, b.on, onOff);
    add(`${c.name}, name`, a.name, b.name);
  }
  const added = (st) => colorsOf(st).filter((c) => c.custom);
  for (const b of added(now)) {
    const a = saved.colors[b.id];
    if (!a) {
      list.push([`${b.name}, in Colours`, 'Not listed', 'Added']);
      continue;
    }
    add(a.name, a.on, b.on, onOff);
    add(`${a.name}, name`, a.name, b.name);
  }
  for (const a of added(saved)) if (!now.colors[a.id]) list.push([`${a.name}, in Colours`, 'Listed', 'Removed']);
  const cells = (st, id) => SIZES.map((s) => `${s} ${st.stock[id]?.[s] ?? '∞'}`).join(', ');
  for (const l of ['men', 'women'])
    for (const c of designsOf(now))
      for (const col of colorsOf(now)) {
        if (!sells(now, l, c.id, col.id)) continue;
        const id = `${l}-${c.id}-${col.id}`;
        add(`${c.short} ${col.name}, ${l}`, cells(saved, id), cells(now, id));
      }
  return list;
}
const changeRows = (list) => list.map(([l, a, b]) => `<li><b>${esc(l)}</b><span><s>${esc(a)}</s> → ${esc(b)}</span></li>`).join('');
function status(msg, kind = '') {
  $('#save-msg').textContent = msg;
  $('#save-msg').className = 'msg ' + kind;
  bar();
}
function openChanges(on) {
  $('#changes').hidden = !on;
  $('#review').setAttribute('aria-expanded', String(on));
  $('#review').textContent = on ? 'Hide' : 'Review';
}
const roomy = matchMedia('(min-width: 821px)');
roomy.addEventListener('change', () => draft && bar());
function bar() {
  const d = dirty();
  $('#savebar').classList.toggle('dirty', d && !busy);
  // on Stock the bar is always there, so the table never changes size while numbers are typed
  const rest = !!draft && !d && !busy && roomy.matches && !$('#stock').hidden;
  const said = !!$('#save-msg').textContent;
  $('#save-rest').hidden = !rest || said;
  $('#save-msg').hidden = rest && !said;
  $('#savebar').hidden = !draft || (!d && !said && !rest);
  $('#undo').hidden = !d && !busy;
  $('#save').hidden = !d && !busy && !rest;
  $('#review').hidden = !d || busy || !changes().length;
  if ($('#review').hidden) openChanges(false);
  $('#undo').disabled = busy;
  $('#save').disabled = busy || rest;
  $('#save').textContent = busy ? 'Saving…' : 'Save changes';
}
$('#review').addEventListener('click', () => openChanges($('#changes').hidden));
/** Designs without their own price show the shop price. */
function designPrices() {
  $$('.dp').forEach((el) => {
    const d = draft.designs[el.dataset.design];
    el.querySelector('small').textContent = d.price || d.mrp ? 'Own price' : 'Same as shop price';
    el.querySelectorAll('input').forEach((i) => {
      const key = i.dataset.path.split('.')[2];
      i.classList.toggle('same', d[key] === null);
      if (d[key] === null && i !== document.activeElement) i.value = draft[key] ?? '';
    });
  });
}
/** keep = leave the message in the save bar alone, when nothing was edited */
function refresh(keep = false) {
  stockNotes();
  const st = normalize(draft);
  const live = offerLive(st);
  const ended = !!st.offer.endsAt && Date.parse(st.offer.endsAt) < Date.now();
  overview(st, live, ended);
  offerState();
  offerHistory(st, ended);
  preview(st, live, ended);
  const save = draft.mrp - draft.price;
  $('#off-now').textContent = draft.mrp && draft.price && save > 0 ? `${Math.round((save / draft.mrp) * 100)}% off, saves ${rupees(save)}` : '';
  designPrices();
  colorNotes();
  textNotes();
  const list = changes();
  $('#changes').innerHTML = changeRows(list);
  if (!busy && !keep) status(dirty() ? (list.length ? plural(list.length, 'unsaved change') : 'You have unsaved changes') : '');
}
$('#undo').addEventListener('click', async () => {
  if (!(await askLost('Undo all changes?', 'Undo all'))) return;
  draft = structuredClone(saved);
  if (!draft.designs[design]) design = BASE_COLLECTIONS[0].id;
  editing = null;
  paint();
});
addEventListener('beforeunload', (e) => {
  if (dirty()) e.preventDefault();
});

// ---------- save ----------
function problem() {
  const bad = (path, msg) => ({ path, msg });
  if (!draft.price) return bad('price', 'Enter the offer price.');
  if (!draft.mrp) return bad('mrp', 'Enter the regular price.');
  if (draft.price > draft.mrp) return bad('price', 'The offer price can’t be higher than the regular price.');
  if (!draft.offer.name.trim()) return bad('offer.name', 'Enter a name for the offer.');
  if (!draft.offer.headline.trim()) return bad('offer.headline', 'Enter a shop heading.');
  if (Date.parse(draft.offer.startedAt) > Date.now()) return bad('offer.startedAt', 'The start date can’t be in the future.');
  if (JSON.stringify(draft.pastOffers) !== JSON.stringify(saved.pastOffers))
    for (const [i, o] of draft.pastOffers.entries()) {
      if (Date.parse(o.startedAt) > Date.now()) return bad(`pastOffers.${i}.startedAt`, `${o.name}: the start date can’t be in the future.`);
      if (Date.parse(o.closedAt) > Date.now()) return bad(`pastOffers.${i}.closedAt`, `${o.name}: the closing date can’t be in the future.`);
      if (Date.parse(o.startedAt) >= Date.parse(o.closedAt)) return bad(`pastOffers.${i}.closedAt`, `${o.name}: the closing date must be after the start date.`);
    }
  for (const c of designsOf(draft)) {
    const d = draft.designs[c.id];
    if (d.price === 0) return bad(`designs.${c.id}.price`, `${c.name}: the price can’t be 0.`);
    if (d.mrp === 0) return bad(`designs.${c.id}.mrp`, `${c.name}: the price can’t be 0.`);
    if ((d.price ?? draft.price) > (d.mrp ?? draft.mrp)) return bad(`designs.${c.id}.${d.price ? 'price' : 'mrp'}`, `${c.name}: the offer price is higher than its regular price.`);
    if (!d.tag.trim()) return bad(`designs.${c.id}.tag`, `${c.name}: enter a tagline.`);
    if (!d.blurb.trim()) return bad(`designs.${c.id}.blurb`, `${c.name}: enter a description.`);
  }
  const names = new Set();
  for (const c of colorsOf(draft)) {
    const name = c.name.trim().toLowerCase();
    if (!name) return bad(`colors.${c.id}.name`, 'Every colour needs a name.');
    if (names.has(name)) return bad(`colors.${c.id}.name`, `Two colours are called ${c.name.trim()}. Give each its own name.`);
    names.add(name);
  }
  if (!colorsOf(draft).some((c) => c.on)) return bad(`colors.${BASE_COLORS[0].id}.on`, 'Keep at least one colour on sale.');
  return null;
}
/** Takes the user to the field that stops a save. */
function blocked(p = problem()) {
  if (!p) return false;
  const past = p.path.match(/^pastOffers\.(\d+)/);
  if (past || p.path === 'offer.startedAt') {
    editing = past ? +past[1] : 'offer';
    refresh();
  }
  {
    const el = $(`[data-path="${p.path}"]`);
    const pane = el.closest('[data-pane]').id;
    history.replaceState(null, '', '#' + pane);
    show(pane);
    el.classList.add('bad');
    el.focus();
  }
  status(p.msg, 'err');
  return true;
}
$('#save').addEventListener('click', save);
async function save() {
  if (busy || blocked()) return;
  busy = true;
  $('#app').inert = true; // nothing can change while it is being sent
  status('');
  const next = normalize({ ...draft, updatedAt: new Date().toISOString() });
  const { closed, isNew } = offerChange(saved, next);
  if (isNew) next.offer.startedAt = next.updatedAt;
  if (closed) next.pastOffers = [closed, ...next.pastOffers].slice(0, PAST_MAX);
  try {
    // new photos go first, so the shop never points at one that isn't there
    const used = Object.values(next.designs).flatMap((d) => Object.values(d.photos || {}));
    const wait = used.filter((path) => shots.get(path) && !shots.get(path).stored);
    for (const [i, path] of wait.entries()) {
      status(`Uploading photo ${i + 1} of ${wait.length}…`);
      await github.upload(token, { path, ...shots.get(path) });
      shots.get(path).stored = true;
    }
    if (wait.length) status('Saving…');
    sha = await github.save(token, next, sha);
    retry = false;
    saved = next;
    draft = structuredClone(next);
    editing = null;
    busy = false;
    refresh();
    if (import.meta.env.DEV && github.isDemo(token)) return status('Saved in demo mode, on this browser only. Refresh the shop to see it.', 'ok');
    status('Saved. Updating the website, usually about a minute…');
    waitUntilLive(next.updatedAt);
  } catch (e) {
    busy = false;
    if (e.sha) {
      sha = e.sha;
      retry = true;
    }
    status(e.message, 'err');
  } finally {
    $('#app').inert = false;
  }
}
async function waitUntilLive(version) {
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 6000));
    if (saved?.updatedAt !== version || dirty()) return;
    try {
      const live = await (await fetch(`../store.json?t=${Date.now()}`, { cache: 'no-store' })).json();
      if (live.updatedAt === version) return status('Your changes are live on the website.', 'ok');
    } catch {}
  }
  if (saved?.updatedAt === version && !dirty()) status('Saved, but the website hasn’t updated yet. Check the shop again in a few minutes.');
}

start();
