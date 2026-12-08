// Vector PDFs of every logo SVG in brand/ -> brand/pdf/ (print-ready, sharp at any zoom).
//   node logos-pdf.cjs        (needs Playwright via NODE_PATH and Google Chrome)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const BRAND = path.join(__dirname, '..', 'brand');
const OUT = path.join(BRAND, 'pdf');
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage();
  for (const f of fs.readdirSync(BRAND).filter((n) => n.endsWith('.svg'))) {
    const svg = fs.readFileSync(path.join(BRAND, f), 'utf8');
    const [, , vw, vh] = svg.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number);
    const W = 1600; // css px (about 16.7 in); vectors stay vectors at any size
    const H = Math.round((W * vh) / vw);
    await page.setContent(`<!doctype html><html><head><style>@page{size:${W}px ${H}px;margin:0}html,body{margin:0}svg{display:block;width:${W}px;height:${H}px}</style></head><body>${svg}</body></html>`);
    const out = path.join(OUT, f.replace(/\.svg$/, '.pdf'));
    await page.pdf({ path: out, width: `${W}px`, height: `${H}px`, printBackground: true, pageRanges: '1' });
    console.log('wrote', path.relative(BRAND, out));
  }
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
