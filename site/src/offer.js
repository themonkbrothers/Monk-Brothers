// Prices and offer wording across the page, all from the admin's settings.
import { COLLECTIONS, COLORS, CONFIG, offer, offerOn, priceFor, rupees } from './data.js';

const $$ = (s) => document.querySelectorAll(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const NUMBER = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];

/** "₹799", or "₹799 – ₹999" when designs have their own prices. */
export function priceRange() {
  const all = COLLECTIONS.map((c) => priceFor(c.id));
  const span = (list) => {
    const lo = Math.min(...list), hi = Math.max(...list);
    return lo === hi ? rupees(lo) : `${rupees(lo)} – ${rupees(hi)}`;
  };
  const price = span(all.map((p) => p.price));
  const from = rupees(Math.min(...all.map((p) => p.price)));
  const same = price === from;
  return {
    price,
    from,
    was: all.some((p) => p.save) ? span(all.map((p) => p.mrp)) : '',
    every: same ? `Every tee ${from}` : `Tees from ${from}`,
  };
}

export const priceHTML = (p, badge = true) =>
  `<b class="nw">${rupees(p.price)}</b>${p.save ? `<s class="nw">${rupees(p.mrp)}</s>${badge ? `<span class="save">Save ${rupees(p.save)}</span>` : ''}` : ''}`;

const endText = (opts) => new Date(offer.endsAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', ...opts });

/** Fill in every price and offer line outside the product cards. counting = the timer is running. */
export function paintOffer(counting) {
  const live = offerOn();
  const now = priceRange();
  const set = (sel, text) => $$(sel).forEach((el) => (el.textContent = text));
  set('[data-offer-name]', offer.name);
  set('[data-price]', now.price);
  set('[data-from]', now.from);
  set('[data-was]', now.was);
  set('[data-hot]', live ? `${offer.name} ${now.from}` : `Tees ${now.from}`);
  set('#badge-text', `${live ? offer.name.toUpperCase() : 'OVERSIZED TEES'} · ${now.from} · STAY GROUNDED · THINK BEYOND · `);
  set('#stat-colors', COLORS.length);
  set('#stat-designs', COLLECTIONS.length);
  set('#shop-title', live ? offer.headline : 'The drop');
  set('#shop-lede', `${now.every}${counting ? ` till ${endText()}` : ''}.${now.was ? ` Regular price ${now.was}.` : ''} Sizes ${CONFIG.sizes[0]} to ${CONFIG.sizes.at(-1)}.`);
  set('#offer-lede', `Any collection, any colour, men’s or women’s.${counting ? ` Offer runs till ${endText({ hour: 'numeric', minute: '2-digit' })} IST.` : ''}`);
  set('#dr-ship', CONFIG.shippingFee == null ? 'Shipping is confirmed with your order.' : CONFIG.shippingFee ? `Shipping is ${rupees(CONFIG.shippingFee)} per order.` : 'Free shipping.');
  document.querySelector('#ann-text').innerHTML =
    `${live ? `<b>${esc(offer.name)}</b> · ` : ''}${esc(now.every)}${now.was ? ` <s class="nw">${esc(now.was)}</s>` : ''}`;
  $$('[data-offer]').forEach((el) => (el.hidden = !live));
  $$('.ann-cd, .cd').forEach((el) => (el.hidden = !counting));
}
