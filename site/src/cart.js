import { CONFIG, byId, collById, colorById, INDIAN_STATES, MAX_QTY, photoSrc, priceFor, rupees, stockLeft } from './data.js';

const KEY = 'mb-bag-v1';
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

let trimmed = false; // the saved bag held more than is in stock now
let items = load();
let ui = {};
let onLock = () => {};

function load() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]');
    if (!Array.isArray(v)) return [];
    const ok = [];
    for (const i of v) {
      if (!(i?.qty > 0)) continue;
      const qty = byId[i.id] && CONFIG.sizes.includes(i.size) ? Math.min(i.qty, maxQty(i.id, i.size)) : 0;
      if (qty < i.qty) trimmed = true;
      if (qty) ok.push({ id: i.id, size: i.size, qty });
    }
    return ok;
  } catch {
    return [];
  }
}
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
  } catch {}
}

function maxQty(id, size) {
  return Math.min(MAX_QTY, stockLeft(id, size));
}
const lineTotal = (i) => i.qty * priceFor(byId[i.id].collection).price;

export const count = () => items.reduce((n, i) => n + i.qty, 0);
const totals = () => {
  const t = { n: count(), mrp: 0, sub: 0, save: 0 };
  for (const i of items) {
    const p = priceFor(byId[i.id].collection);
    t.mrp += i.qty * p.mrp;
    t.sub += i.qty * p.price;
    t.save += i.qty * p.save;
  }
  return t;
};
const shipLabel = () => (CONFIG.shippingFee == null ? 'Confirmed with order' : CONFIG.shippingFee === 0 ? 'Free' : rupees(CONFIG.shippingFee));
const grand = () => totals().sub + (CONFIG.shippingFee || 0);

export function addToBag(id, size, qty = 1) {
  const hit = items.find((i) => i.id === id && i.size === size);
  const max = maxQty(id, size);
  const had = hit?.qty || 0;
  const now = Math.min(max, had + qty);
  if (now <= had) return toast(max ? `Only ${max} available in ${size}, and ${max === 1 ? 'it’s' : 'they’re'} already in your bag` : `Size ${size} is sold out`);
  if (hit) hit.qty = now;
  else items.push({ id, size, qty: now });
  save();
  render();
  const p = byId[id];
  toast(now < had + qty ? `Only ${max} available in ${size}, so we added ${now - had}` : `Added ${p.name} · ${colorById[p.color].name} · ${size}`);
  const c = $('#bag-count');
  c.classList.remove('bump');
  void c.offsetWidth;
  c.classList.add('bump');
}

function setQty(idx, q) {
  if (q <= 0) items.splice(idx, 1);
  else {
    const max = maxQty(items[idx].id, items[idx].size);
    if (q > max) toast(`Only ${max} available in ${items[idx].size}`);
    items[idx].qty = Math.min(max, q);
  }
  save();
  render();
  renderCheckout();
}

function lineHTML(i, idx, compact = false) {
  const p = byId[i.id];
  const col = colorById[p.color];
  if (compact)
    return `<div class="mini"><img ${photoSrc(p)} alt=""><div><b>${esc(p.name)}</b><p>${esc(col.name)} · ${p.gender === 'men' ? 'Men' : 'Women'} · ${esc(i.size)} × ${i.qty}</p></div><b>${rupees(lineTotal(i))}</b></div>`;
  return `<div class="line-item"><img ${photoSrc(p)} alt="${esc(p.name)}, ${esc(col.name)}"><div><h4>${esc(p.name)}</h4><p>${esc(col.name)} · ${p.gender === 'men' ? 'Men' : 'Women'} · Size ${esc(i.size)}</p>
    <div class="qty"><button type="button" data-q="${idx}" data-d="-1" aria-label="Fewer">−</button><output>${i.qty}</output><button type="button" data-q="${idx}" data-d="1" aria-label="More">+</button></div></div>
    <div class="li-right"><b>${rupees(lineTotal(i))}</b><button class="li-remove" type="button" data-rm="${idx}">Remove</button></div></div>`;
}

function render() {
  const n = count();
  $('#bag-count').textContent = n;
  $('#bag-btn').setAttribute('aria-label', `Open bag, ${n} item${n === 1 ? '' : 's'}`);
  const t = totals();
  ui.items.innerHTML = n
    ? items.map((i, idx) => lineHTML(i, idx)).join('')
    : `<div class="empty"><p>Your bag is empty.</p><a class="btn btn-fire" href="#shop" data-close>Shop the drop</a></div>`;
  ui.foot.hidden = !n;
  $('#dr-sub').textContent = rupees(t.sub);
  $('#dr-save').textContent = '−' + rupees(t.save);
  $('#dr-save').parentElement.hidden = !t.save;
}

/** Prices changed while the page was open (the offer timer ran out). */
export function repriceBag() {
  render();
  renderCheckout();
}

// ---- drawer ------------------------------------------------------------------
export function openBag() {
  ui.drawer.classList.add('open');
  ui.drawer.setAttribute('aria-hidden', 'false');
  ui.scrim.hidden = false;
  onLock(true);
  setTimeout(() => ui.drawer.querySelector('.x').focus(), 50);
}
export function closeBag() {
  ui.drawer.classList.remove('open');
  ui.drawer.setAttribute('aria-hidden', 'true');
  ui.scrim.hidden = true;
  onLock(false);
}

// ---- checkout -----------------------------------------------------------------
let step = 'bag';
let lastOrder = null;
function go(s) {
  step = s;
  ui.co.querySelectorAll('.co-step').forEach((el) => (el.hidden = el.dataset.step !== s));
  const order = ['bag', 'delivery', 'payment'];
  const at = order.indexOf(s);
  ui.co.querySelectorAll('.stepper li').forEach((li, k) => {
    li.classList.toggle('on', k === at);
    li.classList.toggle('done', at === -1 ? s === 'done' : k < at);
  });
  ui.co.querySelector('.co-side').hidden = s === 'done' || s === 'fail';
  ui.co.querySelector('.modal-card').scrollTop = 0;
  const first = ui.co.querySelector(`.co-step[data-step="${s}"] input, .co-step[data-step="${s}"] button`);
  const box = ui.co.querySelector(`.co-step[data-step="${s}"]`);
  if (first && s !== 'bag') setTimeout(() => !box.contains(document.activeElement) && first.focus(), 30);
}

function renderCheckout() {
  const t = totals();
  $('#co-items').innerHTML = t.n
    ? items.map((i, idx) => lineHTML(i, idx)).join('')
    : `<div class="empty"><p>Your bag is empty.</p></div>`;
  ui.co.querySelector('[data-next="delivery"]').disabled = !t.n;
  $('#co-summary').innerHTML = items.map((i) => lineHTML(i, 0, true)).join('');
  $('#co-mrp').textContent = rupees(t.mrp);
  $('#co-save').textContent = '−' + rupees(t.save);
  $('#co-save').parentElement.hidden = !t.save;
  $('#co-ship').textContent = shipLabel();
  $('#co-total').textContent = rupees(grand());
  $('#pay-amt').textContent = rupees(grand());
}

export function openCheckout() {
  closeBag();
  renderCheckout();
  ui.co.hidden = false;
  onLock(true);
  go(count() ? 'bag' : 'bag');
}
function closeCheckout() {
  ui.co.hidden = true;
  onLock(false);
  if (step === 'done') go('bag');
}

const val = (id) => $('#' + id).value.trim();
function validate() {
  const rules = [
    ['co-name', (v) => v.length >= 2, 'Enter your full name.'],
    ['co-phone', (v) => /^[6-9]\d{9}$/.test(v), 'Enter a 10-digit Indian mobile number.'],
    ['co-email', (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v), 'Enter a valid email address.'],
    ['co-addr', (v) => v.length >= 6, 'Enter your house, street and area.'],
    ['co-city', (v) => v.length >= 2, 'Enter your city.'],
    ['co-state', (v) => !!v, 'Choose your state.'],
    ['co-pin', (v) => /^[1-9]\d{5}$/.test(v), 'Enter a 6-digit PIN code.'],
  ];
  let msg = '';
  for (const [id, ok, m] of rules) {
    const el = $('#' + id);
    const good = ok(el.value.trim());
    el.classList.toggle('bad', !good);
    el.setAttribute('aria-invalid', String(!good));
    if (!good && !msg) {
      msg = m;
      el.focus();
    }
  }
  $('#co-err').textContent = msg;
  $('#co-err').className = 'form-status' + (msg ? ' err' : '');
  return !msg;
}

function orderId() {
  const d = new Date();
  const ymd = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `MB${ymd}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

function orderPayload(id, method, payment) {
  const lines = items.map((i) => {
    const p = byId[i.id];
    return `${p.name} | ${colorById[p.color].name} | ${p.gender === 'men' ? 'Men' : 'Women'} | Size ${i.size} | Qty ${i.qty} | ${rupees(lineTotal(i))} | ${p.sku}`;
  });
  return {
    'Order ID': id,
    Status: payment ? `Paid online (${payment})` : 'Payment pending: send a payment link',
    'Payment method chosen': method,
    Items: lines.join('\n'),
    'Total tees': String(count()),
    Total: rupees(grand()),
    Shipping: shipLabel(),
    Name: val('co-name'),
    Phone: '+91 ' + val('co-phone'),
    email: val('co-email'),
    Address: `${val('co-addr')}, ${val('co-city')}, ${val('co-state')} ${val('co-pin')}`,
    Placed: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST',
  };
}

export async function sendForm(subject, data) {
  const res = await fetch(CONFIG.formEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ _subject: subject, _template: 'table', _captcha: 'false', ...data }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.success === false || j.success === 'false') throw new Error(j.message || 'HTTP ' + res.status);
  return j;
}

function loadScript(src) {
  return new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = ok;
    s.onerror = fail;
    document.head.appendChild(s);
  });
}

// Razorpay hook: runs only when CONFIG.paymentGateway.key is set.
async function gatewayPay(id) {
  await loadScript('https://checkout.razorpay.com/v1/checkout.js');
  return new Promise((resolve, reject) => {
    const rz = new window.Razorpay({
      key: CONFIG.paymentGateway.key,
      amount: grand() * 100,
      currency: 'INR',
      name: CONFIG.brand,
      description: `Order ${id}`,
      prefill: { name: val('co-name'), email: val('co-email'), contact: '+91' + val('co-phone') },
      notes: { order_id: id },
      theme: { color: '#f26b1d' },
      handler: (r) => resolve(r.razorpay_payment_id),
      modal: { ondismiss: () => reject(new Error('dismissed')) },
    });
    rz.open();
  });
}

async function placeOrder() {
  const btn = $('#pay-btn');
  const method = ui.co.querySelector('input[name=pay]:checked').value;
  const id = lastOrder?.id && step === 'fail' ? lastOrder.id : orderId();
  btn.disabled = true;
  btn.textContent = 'Processing…';
  $('#pay-err').textContent = '';
  let payment = null;
  try {
    if (CONFIG.paymentGateway.key) payment = await gatewayPay(id);
  } catch (e) {
    btn.disabled = false;
    btn.innerHTML = `Pay <span class="nw">${rupees(grand())}</span>`;
    $('#pay-err').textContent = e.message === 'dismissed' ? 'Payment cancelled. Nothing was charged.' : 'The payment page did not open. Please try again.';
    $('#pay-err').className = 'form-status err';
    return;
  }
  const data = orderPayload(id, method, payment);
  lastOrder = { id, data };
  try {
    await sendForm(`New order ${id} · ${rupees(grand())} · ${data.Name}`, {
      ...data,
      _replyto: data.email,
      _autoresponse: `Thanks for your order ${id} with The Monk Brothers. We'll call or email you shortly to confirm it${payment ? '' : ' and share a secure payment link'}.`,
    });
    $('#done-id').textContent = id;
    $('#done-text').textContent = payment
      ? `Payment received. We’ll confirm your delivery on +91 ${val('co-phone')} and by email.`
      : `Online payment is being switched on, so nothing has been charged. We’ll call you on +91 ${val('co-phone')} or email ${val('co-email')} to confirm the order and share a secure payment link.`;
    items = [];
    save();
    render();
    go('done');
  } catch (e) {
    $('#fail-text').textContent = Object.entries(data)
      .map(([k, v]) => `${k}: ${v}`)
      .join('\n');
    go('fail');
  } finally {
    btn.disabled = false;
    btn.innerHTML = `Pay <span id="pay-amt" class="nw">${rupees(grand())}</span>`;
  }
}

export function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 2600);
}

export function initCart({ lock }) {
  onLock = lock;
  ui = {
    drawer: $('#drawer'),
    scrim: $('#scrim'),
    items: $('#dr-items'),
    foot: $('#dr-foot'),
    co: $('#checkout'),
  };
  $('#co-state').insertAdjacentHTML('beforeend', INDIAN_STATES.map((s) => `<option>${s}</option>`).join(''));
  $('#bag-btn').addEventListener('click', openBag);
  ui.scrim.addEventListener('click', closeBag);
  ui.drawer.addEventListener('click', (e) => {
    const q = e.target.closest('[data-q]');
    if (q) setQty(+q.dataset.q, items[+q.dataset.q].qty + +q.dataset.d);
    const rm = e.target.closest('[data-rm]');
    if (rm) setQty(+rm.dataset.rm, 0);
    if (e.target.closest('[data-close]')) closeBag();
  });
  $('#dr-checkout').addEventListener('click', openCheckout);
  ui.co.addEventListener('click', (e) => {
    const q = e.target.closest('[data-q]');
    if (q) setQty(+q.dataset.q, items[+q.dataset.q].qty + +q.dataset.d);
    const rm = e.target.closest('[data-rm]');
    if (rm) setQty(+rm.dataset.rm, 0);
    const nx = e.target.closest('[data-next]');
    if (nx && nx.type !== 'submit') go(nx.dataset.next);
    if (e.target.closest('[data-close]') || e.target === ui.co) closeCheckout();
  });
  $('#co-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (validate()) go('payment');
  });
  $('#co-phone').addEventListener('input', (e) => (e.target.value = e.target.value.replace(/\D/g, '').slice(0, 10)));
  $('#co-pin').addEventListener('input', (e) => (e.target.value = e.target.value.replace(/\D/g, '').slice(0, 6)));
  $('#pay-btn').addEventListener('click', placeOrder);
  $('#fail-retry').addEventListener('click', () => go('payment'));
  $('#fail-copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('#fail-text').textContent);
      toast('Order details copied');
    } catch {
      toast('Select the text above and copy it');
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!ui.co.hidden) closeCheckout();
    else if (ui.drawer.classList.contains('open')) closeBag();
  });
  // remember delivery details on this device
  const fields = ['co-name', 'co-phone', 'co-email', 'co-addr', 'co-city', 'co-state', 'co-pin'];
  try {
    const saved = JSON.parse(localStorage.getItem('mb-addr') || '{}');
    fields.forEach((f) => saved[f] && ($('#' + f).value = saved[f]));
  } catch {}
  $('#co-form').addEventListener('change', () => {
    try {
      localStorage.setItem('mb-addr', JSON.stringify(Object.fromEntries(fields.map((f) => [f, $('#' + f).value]))));
    } catch {}
  });
  render();
  if (trimmed) {
    save();
    toast('Your bag was updated: some tees are no longer in stock');
  }
}
