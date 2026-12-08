// Vector PDF of a collection sheet: photo layer + vector layers (logos, wordmarks, pills stay sharp at any zoom).
//   node sheet-pdf.cjs base.jpg print.svg flat.svg out.pdf 5016
// Needs Playwright (global install: run with NODE_PATH pointing at the global node_modules) and Google Chrome.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const [base, printSvg, flatSvg, out, size] = process.argv.slice(2);
const N = Number(size);

(async () => {
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    @page { size: ${N}px ${N}px; margin: 0 }
    html, body { margin: 0; background: #000 }
    .w { position: relative; width: ${N}px; height: ${N}px; overflow: hidden }
    .w > * { position: absolute; left: 0; top: 0; width: ${N}px; height: ${N}px; display: block }
  </style></head><body><div class="w"><img src="${pathToFileURL(path.resolve(base)).href}">${fs.readFileSync(printSvg, 'utf8')}${fs.readFileSync(flatSvg, 'utf8')}</div></body></html>`;
  const htmlPath = path.join(path.dirname(path.resolve(base)), path.basename(out, '.pdf') + '.html');
  fs.writeFileSync(htmlPath, html);
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage();
  await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load' });
  await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0));
  await page.pdf({ path: out, width: `${N}px`, height: `${N}px`, printBackground: true, pageRanges: '1' });
  await browser.close();
  console.log('wrote', out, fs.statSync(out).size, 'bytes');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
