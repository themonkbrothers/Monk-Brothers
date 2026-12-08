// Render an SVG file to PNG at a given width:  node render-svg.mjs in.svg out.png 2000
import { Resvg } from '../site/node_modules/@resvg/resvg-js/index.js';
import { readFileSync, writeFileSync } from 'node:fs';

const [, , input, output, width = '2000'] = process.argv;
const svg = readFileSync(input, 'utf8');
const png = new Resvg(svg, { fitTo: { mode: 'width', value: Number(width) }, background: 'rgba(0,0,0,0)' })
  .render()
  .asPng();
writeFileSync(output, png);
console.log('wrote', output, png.length, 'bytes');
