import P from './logo-paths.json';

export { P as LOGO_PATHS };

/** Inline SVG of the final logo: mountain with THE under the middle peak, MONK, BROTHERS. */
export function logoSVG({ color = 'currentColor', theColor, mark = false, cls = '', label = 'The Monk Brothers' } = {}) {
  const vb = mark ? P.markViewBox : P.viewBox;
  const body = mark
    ? ''
    : `<path class="lg-monk" d="${P.monk}" fill="${color}"/><path class="lg-bro" d="${P.brothers}" fill="${color}"/>`;
  return `<svg class="${cls}" viewBox="${vb.join(' ')}" role="img" aria-label="${label}" xmlns="http://www.w3.org/2000/svg"><path class="lg-mtn" d="${P.mountain}" fill="${color}"/><path class="lg-snow" d="${P.snow}" fill="${color}"/><path class="lg-the" d="${P.the}" fill="${theColor || color}"/>${body}</svg>`;
}

/** Stroked mountain line used by the preloader draw-on animation. */
export function mountainLineSVG(cls = '') {
  return `<svg class="${cls}" viewBox="${P.markViewBox.join(' ')}" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><path d="${P.mountainLine}" fill="none" stroke="currentColor" stroke-width="22" stroke-linejoin="miter" pathLength="1"/></svg>`;
}

const ICONS = {
  essential: '<path d="M2 19 9 9l3 4 3-6 7 12z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  wanderer:
    '<path d="M7 3 3.5 9h2L3 13h2.5L2.5 18H11.5L8.5 13H11L8.5 9h2zM17 6l-3 5h1.6L13.5 15h2l-2.5 4h8L18.5 15h2L18.4 11H20z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M7 18v3M17 19v2" stroke="currentColor" stroke-width="1.6"/>',
  grind:
    '<path d="M2 12h20M5 7v10M8 5v14M16 5v14M19 7v10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  roadster:
    '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" stroke="currentColor" stroke-width="1.6"/>',
  tee: '<path d="M8 3 3 6l2 4 2-1v12h10V9l2 1 2-4-5-3c-.5 1.6-2 2.6-4 2.6S8.5 4.6 8 3z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  cotton:
    '<path d="M12 21v-6M12 15c-4 0-7-2.6-7-5.6 0-2 1.6-3.4 3.5-3.4.5-1.9 1.8-3 3.5-3s3 1.1 3.5 3c1.9 0 3.5 1.4 3.5 3.4 0 3-3 5.6-7 5.6z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  air: '<path d="M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  dumbbell:
    '<path d="M2 12h20M5 7v10M8 5v14M16 5v14M19 7v10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  bike: '<circle cx="5.5" cy="16" r="3.5" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="18.5" cy="16" r="3.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m5.5 16 4-7h6l3 7M9.5 9 12 16h3.5M14 6h3l1.5 3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  women:
    '<circle cx="12" cy="6.5" r="3.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M5 21c.6-4.4 3.4-7.5 7-7.5s6.4 3.1 7 7.5M8.6 4.6C7.4 8 6.3 9.8 5 11M15.4 4.6c1.2 3.4 2.3 5.2 3.6 6.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  infinity:
    '<path d="M12 12c-2-2.7-3.6-4-5.5-4a4 4 0 1 0 0 8c1.9 0 3.5-1.3 5.5-4zm0 0c2 2.7 3.6 4 5.5 4a4 4 0 1 0 0-8c-1.9 0-3.5 1.3-5.5 4z" fill="none" stroke="currentColor" stroke-width="1.6"/>',
};

export const icon = (name, cls = 'ic') =>
  `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;
