import { printFor } from './tint.js';

// Everything the admin page can change lives in store.json. This module knows its shape:
// the shop reads it through here, and the admin page edits it through here.

export const SIZES = ['S', 'M', 'L', 'XL', 'XXL'];

export const GENDERS = [
  { id: 'men', name: 'Men' },
  { id: 'women', name: 'Women' },
];

export const BASE_COLLECTIONS = [
  {
    id: 'essential',
    name: 'The Essential',
    short: 'Essential',
    tag: 'Minimal. Versatile. Timeless.',
    blurb: 'The final logo on the chest. Topographic contour lines run across the back, two of them burnt orange.',
    tint: '#1b1c1e',
  },
  {
    id: 'wanderer',
    name: 'The Wanderer',
    short: 'Wanderer',
    tag: 'For the ones who ride, explore and never settle.',
    blurb: 'Snow peaks under an orange sun, pine trees and a rider heading for the pass, all printed big across the back.',
    tint: '#22170f',
  },
  {
    id: 'grind',
    name: 'The Grind',
    short: 'Grind',
    tag: 'Discipline in motion.',
    blurb: 'A heavy dumbbell under the summit with an orange slash. Gym-ready weight, street-ready cut.',
    tint: '#191a14',
  },
  {
    id: 'roadster',
    name: 'The Roadster',
    short: 'Roadster',
    tag: 'Built for the road. Worn everywhere.',
    blurb: 'A tyre track carves up the back toward the mountain line, in orange and grit.',
    tint: '#14171d',
  },
];

export const BASE_COLORS = [
  { id: 'black', name: 'Black', hex: '#121212', tee: '#121212', ink: '#f2eee6', dark: true },
  { id: 'off-white', name: 'Off-white', hex: '#e9e1d0', tee: '#e4d9c3', ink: '#161616', dark: false },
  { id: 'olive', name: 'Olive', hex: '#4a5130', tee: '#4a5230', ink: '#f2eee6', dark: true },
  { id: 'navy', name: 'Navy', hex: '#1d2841', tee: '#1f2a46', ink: '#f2eee6', dark: true },
];
export const MAX_COLORS = 12;
export const MAX_DESIGNS = 12;
const OWN_DESIGN = /^d[a-z0-9]{4,14}$/; // designs added in the admin: d + letters and digits
// Colours added in the admin sit next to these in store.colors, under an id that never changes: c + letters and digits.
const ADDED = /^c[a-z0-9]{4,14}$/;
/** Every colour in the settings, on or off: the four above first, then the added ones. */
export const colorsOf = (st) => Object.entries(st.colors).map(([id, c]) => ({ id, ...c }));

const HEX = /^#[0-9a-f]{6}$/i;
const PHOTO = /^img\/designs\/[a-z0-9-]+\.(webp|jpg)$/;
/** Every design in the settings: the four above first, then the added ones. */
export const designsOf = (st) =>
  Object.entries(st.designs).map(([id, d]) => {
    const base = BASE_COLLECTIONS.find((c) => c.id === id) || { id, name: `The ${d.name}`, short: d.name, tint: '#1f1712', custom: true };
    return { ...base, tag: d.tag, blurb: d.blurb };
  });
/** An added design is sold only where it has a photo; the built-in ones have them all. */
export const sells = (st, line, design, color) => !st.designs[design].custom || !!st.designs[design].photos[`${line}-${color}`];

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const obj = (v) => (isObj(v) ? v : {});
const text = (v, fallback, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : fallback);
// whole rupees or whole tees; anything else (blank, text, negative) becomes the fallback
const whole = (v, fallback, min = 0, max = 99999) =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : fallback;

const date = (v) => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? v : null);

/** One finished offer, as kept in the admin's offer history. */
function pastOffer(v) {
  const r = obj(v);
  const mrp = whole(r.mrp, 899, 1);
  const own = {}; // only the designs that had their own price
  for (const c of BASE_COLLECTIONS) {
    const d = obj(obj(r.designs)[c.id]);
    const p = { price: whole(d.price, null, 1), mrp: whole(d.mrp, null, 1) };
    if (p.price || p.mrp) own[c.id] = p;
  }
  for (const [id, v] of Object.entries(obj(r.designs))) {
    const p = { price: whole(obj(v).price, null, 1), mrp: whole(obj(v).mrp, null, 1), name: text(obj(v).name, 'Removed design', 20) };
    if (OWN_DESIGN.test(id) && (p.price || p.mrp)) own[id] = p;
  }
  return {
    name: text(r.name, 'Special offer', 24),
    headline: text(r.headline, 'The drop', 40),
    price: Math.min(whole(r.price, 799, 1), mrp),
    mrp,
    designs: own,
    startedAt: date(r.startedAt), // null = from before the history was kept
    endsAt: date(r.endsAt), // the end date it was given
    afterEnd: r.afterEnd === 'regular' ? 'regular' : 'keep',
    closedAt: date(r.closedAt), // when its price really stopped
  };
}
export const PAST_MAX = 50;

/**
 * Compares the saved settings with the ones about to be saved. Returns the offer that this save finishes
 * (null if none) and whether the offer in `next` is a new one.
 * A new name is a new offer; so is a new end date after the old one had passed.
 */
export function offerChange(prev, next, now = Date.now()) {
  const a = prev.offer, b = next.offer;
  if (!a.on) return { closed: null, isNew: b.on };
  const over = !!a.endsAt && Date.parse(a.endsAt) <= now;
  if (b.on && a.name === b.name && !(over && a.endsAt !== b.endsAt)) return { closed: null, isNew: false };
  const closedAt = over && a.afterEnd === 'regular' ? a.endsAt : new Date(now).toISOString();
  return { closed: pastOffer({ ...a, startedAt: b.startedAt, price: prev.price, mrp: prev.mrp, designs: prev.designs, closedAt }), isNew: b.on };
}

/** Turn any store.json (old, partial or hand-edited) into a complete, safe one. */
export function normalize(raw) {
  const r = obj(raw);
  const o = obj(r.offer);
  const mrp = whole(r.mrp, 899, 1);
  const out = {
    updatedAt: text(r.updatedAt, '', 40),
    mrp, // regular price
    price: Math.min(whole(r.price, 799, 1), mrp), // price while the offer is on
    offer: {
      on: o.on !== false,
      name: text(o.name, 'Special offer', 24),
      headline: text(o.headline, 'The drop', 40), // heading of the shop section while the offer is on
      startedAt: date(o.startedAt), // set by the admin page when the offer is first saved as on
      endsAt: date(o.endsAt), // null = no end date
      afterEnd: o.afterEnd === 'regular' ? 'regular' : 'keep', // when the timer runs out
    },
    // newest first. An offer switched off before the history existed becomes its first entry
    pastOffers: (Array.isArray(r.pastOffers) ? r.pastOffers : o.on === false && o.name ? [{ ...o, price: r.price, mrp: r.mrp, designs: r.designs }] : []).slice(0, PAST_MAX).map(pastOffer),
    shippingFee: whole(r.shippingFee, null), // null = "confirmed with your order", 0 = free
    designs: {},
    colors: {},
    stock: {}, // { productId: { size: tees left } }; a size that isn't listed is not counted
  };
  for (const c of BASE_COLLECTIONS) {
    const d = obj(obj(r.designs)[c.id]);
    out.designs[c.id] = {
      price: whole(d.price, null, 1), // null = same as the shop price
      mrp: whole(d.mrp, null, 1),
      tag: text(d.tag, c.tag, 80),
      blurb: text(d.blurb, c.blurb, 240),
    };
  }
  for (const c of BASE_COLORS) {
    const d = obj(obj(r.colors)[c.id]);
    out.colors[c.id] = {
      on: d.on !== false,
      name: text(d.name, c.name, 24),
      hex: HEX.test(d.hex) ? d.hex : c.hex,
    };
  }
  for (const [id, v] of Object.entries(obj(r.colors))) {
    const d = obj(v);
    if (!ADDED.test(id) || !HEX.test(d.hex) || Object.keys(out.colors).length >= MAX_COLORS) continue;
    const print = d.print === 'dark' || d.print === 'light' ? d.print : printFor(d.hex);
    out.colors[id] = { on: d.on !== false, name: text(d.name, 'New colour', 24), hex: d.hex, print, custom: true };
  }
  for (const [id, v] of Object.entries(obj(r.designs))) {
    const d = obj(v);
    if (!OWN_DESIGN.test(id) || !isObj(d.photos) || Object.keys(out.designs).length >= MAX_DESIGNS) continue;
    const photos = {}; // { 'men-black': 'img/designs/….webp' }
    for (const g of GENDERS)
      for (const col of Object.keys(out.colors)) {
        const p = d.photos[`${g.id}-${col}`];
        if (typeof p === 'string' && PHOTO.test(p)) photos[`${g.id}-${col}`] = p;
      }
    out.designs[id] = {
      price: whole(d.price, null, 1),
      mrp: whole(d.mrp, null, 1),
      tag: text(d.tag, 'New design', 80),
      blurb: text(d.blurb, 'New design', 240),
      name: text(d.name, 'New design', 20),
      photos,
      custom: true,
    };
  }
  if (!Object.values(out.colors).some((c) => c.on)) for (const c of Object.values(out.colors)) c.on = true;
  for (const g of GENDERS)
    for (const c of Object.keys(out.designs))
      for (const col of Object.keys(out.colors)) {
        if (!sells(out, g.id, c, col)) continue;
        const id = `${g.id}-${c}-${col}`;
        const row = obj(obj(r.stock)[id]);
        for (const s of SIZES) {
          const n = whole(row[s], null);
          if (n !== null) (out.stock[id] ||= {})[s] = n;
        }
      }
  return out;
}

/** The offer name and lower prices show only while this is true. */
export const offerLive = (st, now = Date.now()) =>
  st.offer.on && (!st.offer.endsAt || st.offer.afterEnd === 'keep' || now < Date.parse(st.offer.endsAt));

/** What one tee of a design costs right now. */
export function priceOf(st, design, now = Date.now()) {
  const d = st.designs[design];
  const mrp = d.mrp ?? st.mrp;
  const price = offerLive(st, now) ? Math.min(d.price ?? st.price, mrp) : mrp;
  return { price, mrp, save: mrp - price };
}

// ---- the shop's copy, loaded once by boot.js before anything else runs ----
const CACHE = 'mb-store-v1';
export const DEMO = import.meta.env.DEV ? 'mb-demo-store' : ''; // settings saved with the demo token (npm run dev only)
// photos uploaded with the demo token are kept in this browser too
export const DEMO_PHOTOS = import.meta.env.DEV ? 'mb-demo-photos' : '';
const demoPhotos = import.meta.env.DEV ? JSON.parse(localStorage.getItem(DEMO_PHOTOS) || '{}') : {};
/** Address of an uploaded photo. root = the way to the site's top folder. */
export const photoFile = (path, root = '') => (import.meta.env.DEV && demoPhotos[path]) || root + path;
// store.json as it was when the site was built (missing only on a dev server with an older config)
export const BUILT = typeof __STORE__ === 'undefined' ? {} : __STORE__;
export let store = normalize(BUILT);

export async function loadStore() {
  if (import.meta.env.DEV && localStorage.getItem(DEMO)) {
    store = normalize(JSON.parse(localStorage.getItem(DEMO)));
    return;
  }
  try {
    // the timestamp skips GitHub Pages' 10-minute cache, so a saved change shows on the next visit
    const res = await fetch(`store.json?t=${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const raw = await res.json();
    store = normalize(raw);
    try {
      localStorage.setItem(CACHE, JSON.stringify(raw));
    } catch {}
  } catch (err) {
    console.warn('store.json did not load, using the last known copy', err);
    try {
      const raw = JSON.parse(localStorage.getItem(CACHE));
      if (raw && String(raw.updatedAt) > store.updatedAt) store = normalize(raw);
    } catch {}
  }
}
