// Photos of the colours added in the admin. There is no photo shoot for those, so the tee in an
// existing product photo is dyed here, in the browser: folds, prints, skin and background stay as they are.
// Light tees start from the off-white photos (dark print), dark tees from the olive ones (light print).

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const luma = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
const step = (lo, hi, v) => {
  const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};
const LIGHT = [232, 215, 197]; // the cloth in the off-white photos
const DARK = [52, 50, 25]; // and in the olive ones

/** The print that reads best on a colour: 'dark' or 'light'. */
export const printFor = (hex) => (luma(...rgb(hex)) > 118 ? 'dark' : 'light');
export const baseOf = (print) => (print === 'dark' ? 'off-white' : 'olive');

/**
 * Dyes the cloth in RGBA pixels, in place. from = first pixel to touch (above it is only hair and face).
 * lit = how much brighter than its own colour the cloth is lit in this picture.
 */
export function dye(px, hex, print, from = 0, lit = 1) {
  const T = rgb(hex);
  if (print === 'dark') {
    const [kr, kg, kb] = T.map((v, i) => v / LIGHT[i]);
    for (let i = from * 4; i < px.length; i += 4) {
      const r = px[i], g = px[i + 1], b = px[i + 2];
      if (r < 34) continue; // background
      // the cloth is pale and nearly grey; skin, hair and the orange print are not
      const m = step(34, 80, r) * (1 - step(0.34, 0.5, (r - b) / r));
      if (!m) continue;
      px[i] = r + m * (r * kr - r);
      px[i + 1] = g + m * (g * kg - g);
      px[i + 2] = b + m * (b * kb - b);
    }
    return;
  }
  const YF = luma(...DARK) * lit;
  const D = T.map((v, i) => v - DARK[i]);
  for (let i = from * 4; i < px.length; i += 4) {
    const r = px[i], g = px[i + 1], b = px[i + 2];
    if (g < 8) continue;
    // olive is the only yellow-green in the photo; skin and orange are redder, the print is grey
    const m = step(8, 20, g) * step(0.1, 0.42, (g - b) / Math.max(g, 1)) * step(0.74, 0.88, g / Math.max(r, 1));
    if (!m) continue;
    const k = m * Math.min(luma(r, g, b) / YF, 2.6);
    px[i] = r + k * D[0];
    px[i + 1] = g + k * D[1];
    px[i + 2] = b + k * D[2];
  }
}

const load = (src) =>
  new Promise((done, fail) => {
    const im = new Image();
    im.onload = () => done(im);
    im.onerror = () => fail(new Error('photo failed: ' + src));
    im.src = src;
  });

/** Loads a photo and returns it as a canvas in the new colour. */
export async function dyed(src, hex, print) {
  const im = await load(src);
  const c = document.createElement('canvas');
  c.width = im.naturalWidth;
  c.height = im.naturalHeight;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(im, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height);
  // in the women's photos the tee starts below the face; the 3D prints are already evenly lit
  const women = src.includes('women-');
  dye(d.data, hex, print, women ? Math.round(c.height * 0.29) * c.width : 0, src.includes('tee3d') ? 1 : 1.35);
  x.putImageData(d, 0, 0);
  return c;
}

// ---- as <img> addresses ----
const KEEP = 150;
const urls = new Map(); // photo + colour -> blob address, or the promise of one
/** Address of a photo in an added colour. */
export function dyedUrl(src, hex, print) {
  const key = `${src}|${hex}|${print}`;
  if (!urls.has(key)) {
    const job = dyed(src, hex, print)
      .then((c) => new Promise((done) => c.toBlob(done, 'image/webp', 0.9)))
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        if (urls.get(key) === job) urls.set(key, url);
        return url;
      });
    job.catch(() => urls.delete(key));
    urls.set(key, job);
    if (urls.size > KEEP) {
      const [old, was] = urls.entries().next().value;
      urls.delete(old);
      if (typeof was === 'string') URL.revokeObjectURL(was);
    }
  }
  return Promise.resolve(urls.get(key));
}

export const BLANK = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='780' height='565'/%3E";
/** The src of an <img> written as HTML. A dyed photo that isn't ready yet is filled in by watchPhotos. */
export function imgSrc(src, c) {
  if (!c.custom) return `src="${src}"`;
  const ready = urls.get(`${src}|${c.hex}|${c.print}`);
  return typeof ready === 'string' ? `src="${ready}"` : `src="${BLANK}" data-dye="${src}|${c.hex}|${c.print}"`;
}
/** Fills in dyed photos wherever they are added to the page. */
export function watchPhotos() {
  const fill = (el) => {
    const key = el.dataset.dye;
    dyedUrl(...key.split('|'))
      .then((url) => el.dataset.dye === key && (el.removeAttribute('data-dye'), (el.src = url)))
      .catch((err) => console.warn(err));
  };
  const scan = (root) => root.querySelectorAll('img[data-dye]').forEach(fill);
  new MutationObserver((list) => {
    for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1) n.matches('img[data-dye]') ? fill(n) : scan(n);
  }).observe(document.body, { childList: true, subtree: true });
  scan(document);
}
