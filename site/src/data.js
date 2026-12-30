import { store, SIZES, GENDERS, colorsOf, designsOf, offerLive, photoFile, priceOf, sells } from './store.js';
import { baseOf, dyedUrl, imgSrc } from './tint.js';

// ─── Fixed settings. Prices, offer, stock, colours and shipping are in the admin page (/admin/) ───
export const CONFIG = {
  brand: 'The Monk Brothers',
  domain: 'themonkbrothers.com',
  sizes: SIZES,
  email: 'themonkbrothersog@gmail.com',
  phone: '+91 70663 63692',
  phoneRaw: '917066363692',
  // Free email delivery for orders + inquiries (formsubmit.co). The first message
  // ever sent triggers an "Activate form" email to the inbox above: click it once.
  formEndpoint: 'https://formsubmit.co/ajax/themonkbrothersog@gmail.com',
  shippingFee: store.shippingFee, // null = "confirmed with your order", 0 = free
  // Online payments: paste a Razorpay key id here (rzp_live_...) to switch them on.
  paymentGateway: { provider: 'razorpay', key: '' },
};

// Admin edits applied on top of the built-in designs and colours; colours switched off are left out.
export const COLORS = colorsOf(store).filter((c) => c.on);
// designs with nothing to sell (every colour they come in is off) are left out
export const COLLECTIONS = designsOf(store).filter((d) => GENDERS.some((g) => COLORS.some((c) => sells(store, g.id, d.id, c.id))));
// three letters for the order email: from the id, or from the name for what was added in the admin
const codes = {};
for (const list of [COLORS, COLLECTIONS]) {
  const taken = new Set();
  for (const c of list) {
    const word = (c.custom ? (c.short || c.name).replace(/[^a-z]/gi, '') || 'new' : c.id).slice(0, 3).toUpperCase();
    let code = word;
    for (let n = 2; taken.has(code); n++) code = word + n;
    taken.add(code);
    codes[c.id] = code;
  }
}
export { GENDERS };

export const PRODUCTS = [];
for (const g of GENDERS)
  for (const c of COLLECTIONS)
    for (const col of COLORS) {
      if (!sells(store, g.id, c.id, col.id)) continue;
      const own = c.custom && photoFile(store.designs[c.id].photos[`${g.id}-${col.id}`]);
      PRODUCTS.push({
        id: `${g.id}-${c.id}-${col.id}`,
        gender: g.id,
        collection: c.id,
        color: col.id,
        name: `${c.name} Tee`,
        variant: `${col.name} · ${g.name}`,
        sku: `MB-${g.id[0].toUpperCase()}-${codes[c.id]}-${codes[col.id]}`,
        // an added colour has the photo it is dyed from: show these through photoSrc or photoUrl
        img: own || `img/products/${g.id}-${c.id}-${col.custom ? baseOf(col.print) : col.id}.webp`,
        imgHd: own || `img/products/hd/${g.id}-${c.id}-${col.custom ? baseOf(col.print) : col.id}.webp`, // native 4x crop for zoom
      });
    }

// ---- prices and stock ----
export const offer = store.offer;
export const offerOn = () => offerLive(store);
export const priceFor = (design) => priceOf(store, design);
/** Tees left in one size. Infinity when the admin doesn't count that size. */
export const stockLeft = (id, size) => store.stock[id]?.[size] ?? Infinity;
export const soldOut = (id) => SIZES.every((s) => stockLeft(id, s) === 0);
export const MAX_QTY = 20;
export const LOW_STOCK = 5;

export const byId = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]));
export const collById = Object.fromEntries(COLLECTIONS.map((c) => [c.id, c]));
export const colorById = Object.fromEntries(COLORS.map((c) => [c.id, c]));

/** The colours one design comes in, for men or women. */
export const colorsIn = (design, gender) => COLORS.filter((c) => byId[`${gender}-${design}-${c.id}`]);

// ---- product photos ----
const dyeOf = (p) => (collById[p.collection].custom ? {} : colorById[p.color]); // uploaded photos are never dyed
/** src="…" for an <img> in an HTML string. */
export const photoSrc = (p, hd = false) => imgSrc(hd ? p.imgHd : p.img, dyeOf(p));
/** The photo's address, once it is ready. */
export const photoUrl = async (p, hd = false) => {
  const c = dyeOf(p), src = hd ? p.imgHd : p.img;
  return c.custom ? dyedUrl(src, c.hex, c.print) : src;
};

export const FEATURES = [
  { icon: 'tee', title: 'Oversized relaxed fit', text: 'Drop shoulder, boxy body, room to move.' },
  { icon: 'cotton', title: 'Premium cotton', text: 'Soft hand-feel that gets better with every wash.' },
  { icon: 'layers', title: '220–240 GSM fabric', text: 'Heavyweight, holds its shape, never see-through.' },
  { icon: 'air', title: 'Breathable & comfy', text: 'Made for long rides, long days and hot gyms.' },
  { icon: 'dumbbell', title: 'Gym ready', text: 'Cut to move through every lift.' },
  { icon: 'bike', title: 'Rider approved', text: 'Sits right under a jacket, looks right without one.' },
  { icon: 'women', title: 'Designed for women too', text: COLLECTIONS.some((c) => c.custom) ? 'Our designs come in the women’s line too.' : 'All four designs, in every colour, come in the women’s line.' },
  { icon: 'infinity', title: 'Everyday wear', text: 'Trail to street to the café.' },
];

// Garment measurements in inches (oversized block).
export const SIZE_CHART = [
  { size: 'S', chest: 42, length: 28, shoulder: 21.5, sleeve: 9 },
  { size: 'M', chest: 44, length: 29, shoulder: 22.5, sleeve: 9.5 },
  { size: 'L', chest: 46, length: 30, shoulder: 23.5, sleeve: 10 },
  { size: 'XL', chest: 48, length: 31, shoulder: 24.5, sleeve: 10.5 },
  { size: 'XXL', chest: 50, length: 32, shoulder: 25.5, sleeve: 11 },
];

export const INDIAN_STATES = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh',
  'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana',
  'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep',
  'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry',
  'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand',
  'West Bengal',
];

export const rupees = (n) => '₹' + Number(n).toLocaleString('en-IN');
