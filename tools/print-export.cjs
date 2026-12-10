// Batch renderer for build_print_files.py.
//   node print-export.cjs jobs.json
// jobs: [{ type: 'png',  svg, out, width, dpi }          SVG -> PNG (resvg), DPI written into the file
//        { type: 'pdf',  html, out, single }             HTML (with @page size) -> vector PDF (Chrome)
//        { type: 'shot', html, out, w, h, scale }]       HTML -> PNG screenshot at w x h CSS px * scale
// Needs Playwright (global install: run with NODE_PATH pointing at the global node_modules) and Google Chrome.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { pathToFileURL } = require('node:url');
const { Resvg } = require(path.join(__dirname, '..', 'site', 'node_modules', '@resvg', 'resvg-js'));
const { chromium } = require('playwright');

// PNG with a pHYs chunk (pixels per metre), replacing any existing one, so apps read it as `dpi`.
function withDpi(png, dpi) {
  const chunks = [];
  let at = 8;
  while (at < png.length) {
    const len = png.readUInt32BE(at);
    const type = png.toString('ascii', at + 4, at + 8);
    const end = at + 12 + len;
    if (type !== 'pHYs') chunks.push(png.subarray(at, end));
    if (type === 'IHDR') {
      const ppm = Math.round(dpi / 0.0254);
      const data = Buffer.alloc(9);
      data.writeUInt32BE(ppm, 0);
      data.writeUInt32BE(ppm, 4);
      data[8] = 1;
      const head = Buffer.alloc(8);
      head.writeUInt32BE(9, 0);
      head.write('pHYs', 4, 'ascii');
      const crc = Buffer.alloc(4);
      crc.writeUInt32BE(zlib.crc32(Buffer.concat([head.subarray(4), data])) >>> 0);
      chunks.push(Buffer.concat([head, data, crc]));
    }
    at = end;
  }
  return Buffer.concat([png.subarray(0, 8), ...chunks]);
}

(async () => {
  const jobs = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  let browser = null;
  const t0 = Date.now();
  for (const [i, job] of jobs.entries()) {
    fs.mkdirSync(path.dirname(job.out), { recursive: true });
    if (job.type === 'png') {
      const svg = fs.readFileSync(job.svg, 'utf8');
      const png = new Resvg(svg, { fitTo: { mode: 'width', value: job.width }, background: 'rgba(0,0,0,0)' })
        .render()
        .asPng();
      fs.writeFileSync(job.out, withDpi(png, job.dpi || 300));
    } else {
      browser = browser || (await chromium.launch({ channel: 'chrome' }));
      const ctx = await browser.newContext(
        job.type === 'shot'
          ? { viewport: { width: job.w, height: job.h }, deviceScaleFactor: job.scale || 2 }
          : {},
      );
      const page = await ctx.newPage();
      await page.goto(pathToFileURL(job.html).href, { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      if (job.type === 'shot') {
        await page.screenshot({ path: job.out, clip: { x: 0, y: 0, width: job.w, height: job.h } });
      } else {
        await page.pdf({
          path: job.out,
          preferCSSPageSize: true,
          printBackground: true,
          ...(job.single ? { pageRanges: '1' } : {}),
        });
      }
      await ctx.close();
    }
    process.stdout.write(`[${i + 1}/${jobs.length}] ${path.basename(job.out)}\n`);
  }
  if (browser) await browser.close();
  console.log(`done in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
