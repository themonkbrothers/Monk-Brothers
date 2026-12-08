// ─── Store settings: edit these, rebuild, push ──────────────────────────────
export const CONFIG = {
  brand: 'The Monk Brothers',
  domain: 'themonkbrothers.com',
  price: 799, // Christmas price per tee
  mrp: 899, // regular price
  offerLabel: 'Christmas offer',
  offerEnds: '2026-12-25T23:59:59+05:30', // countdown target (IST)
  sizes: ['S', 'M', 'L', 'XL', 'XXL'],
  email: 'themonkbrothersog@gmail.com',
  phone: '+91 70663 63692',
  phoneRaw: '917066363692',
  // Free email delivery for orders + inquiries (formsubmit.co). The first message
  // ever sent triggers an "Activate form" email to the inbox above: click it once.
  formEndpoint: 'https://formsubmit.co/ajax/themonkbrothersog@gmail.com',
  // null = "confirmed with your order", 0 = free, any number = flat fee in ₹
  shippingFee: null,
  // Online payments: paste a Razorpay key id here (rzp_live_...) to switch them on.
  paymentGateway: { provider: 'razorpay', key: '' },
};

export const COLLECTIONS = [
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

export const COLORS = [
  { id: 'black', name: 'Black', hex: '#121212', tee: '#121212', ink: '#f2eee6', dark: true },
  { id: 'off-white', name: 'Off-white', hex: '#e9e1d0', tee: '#e4d9c3', ink: '#161616', dark: false },
  { id: 'olive', name: 'Olive', hex: '#4a5130', tee: '#4a5230', ink: '#f2eee6', dark: true },
  { id: 'navy', name: 'Navy', hex: '#1d2841', tee: '#1f2a46', ink: '#f2eee6', dark: true },
];

export const GENDERS = [
  { id: 'men', name: 'Men' },
  { id: 'women', name: 'Women' },
];

export const PRODUCTS = [];
for (const g of GENDERS)
  for (const c of COLLECTIONS)
    for (const col of COLORS)
      PRODUCTS.push({
        id: `${g.id}-${c.id}-${col.id}`,
        gender: g.id,
        collection: c.id,
        color: col.id,
        name: `${c.name} Tee`,
        variant: `${col.name} · ${g.name}`,
        sku: `MB-${g.id[0].toUpperCase()}-${c.id.slice(0, 3).toUpperCase()}-${col.id.slice(0, 3).toUpperCase()}`,
        img: `img/products/${g.id}-${c.id}-${col.id}.webp`,
        imgHd: `img/products/hd/${g.id}-${c.id}-${col.id}.webp`, // native 4x crop for zoom
      });

export const byId = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]));
export const collById = Object.fromEntries(COLLECTIONS.map((c) => [c.id, c]));
export const colorById = Object.fromEntries(COLORS.map((c) => [c.id, c]));

export const FEATURES = [
  { icon: 'tee', title: 'Oversized relaxed fit', text: 'Drop shoulder, boxy body, room to move.' },
  { icon: 'cotton', title: 'Premium cotton', text: 'Soft hand-feel that gets better with every wash.' },
  { icon: 'layers', title: '220–240 GSM fabric', text: 'Heavyweight, holds its shape, never see-through.' },
  { icon: 'air', title: 'Breathable & comfy', text: 'Made for long rides, long days and hot gyms.' },
  { icon: 'dumbbell', title: 'Gym ready', text: 'Cut to move through every lift.' },
  { icon: 'bike', title: 'Rider approved', text: 'Sits right under a jacket, looks right without one.' },
  { icon: 'women', title: 'Designed for women too', text: 'All four designs, in all four colours, come in the women’s line.' },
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
