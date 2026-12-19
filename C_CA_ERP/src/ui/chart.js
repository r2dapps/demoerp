/**
 * Single-series vertical bar chart rendered as SVG.
 * Thin bars with a rounded top anchored to the baseline, recessive grid, hover tooltip
 * (handled by the delegated listener in main.js via data-tip) and an accessible table view.
 */

import { html, raw, esc } from '../core/dom.js';

function niceMax(v) {
  if (v <= 0) return 1;
  const exp = 10 ** Math.floor(Math.log10(v));
  const f = v / exp;
  const nf = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nf * exp;
}

/** Rectangle with only the top corners rounded. */
function barPath(x, y, w, h, r) {
  if (h <= 0) return '';
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

/**
 * @param {{label:string, value:number, tip?:string}[]} data
 * @param {{height?:number, format?:(n:number)=>string, axisFormat?:(n:number)=>string, caption?:string}} opts
 */
export function barChart(data, { height = 220, format = String, axisFormat = format, caption = 'Chart data' } = {}) {
  const W = 720;
  const H = height;
  const pad = { t: 12, r: 8, b: 26, l: 56 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const max = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const ticks = 4;
  const step = iw / Math.max(1, data.length);
  const bw = Math.min(28, step * 0.55);

  let grid = '';
  for (let i = 0; i <= ticks; i++) {
    const v = (max / ticks) * i;
    const y = pad.t + ih - (v / max) * ih;
    grid += `<line class="grid-line" x1="${pad.l}" x2="${W - pad.r}" y1="${y}" y2="${y}"/>`;
    grid += `<text x="${pad.l - 8}" y="${y + 4}" text-anchor="end">${esc(axisFormat(v))}</text>`;
  }

  let bars = '';
  data.forEach((d, i) => {
    const cx = pad.l + step * i + step / 2;
    const h = (Math.max(0, d.value) / max) * ih;
    const y = pad.t + ih - h;
    const tip = d.tip || `${d.label}: ${format(d.value)}`;
    bars += `<g class="bar-group" data-tip="${esc(tip)}">`;
    bars += `<rect class="bar-hit" x="${pad.l + step * i}" y="${pad.t}" width="${step}" height="${ih}"/>`;
    if (h > 0) bars += `<path class="bar" d="${barPath(cx - bw / 2, y, bw, h, 4)}"/>`;
    bars += `<text x="${cx}" y="${H - 8}" text-anchor="middle">${esc(d.label)}</text></g>`;
  });

  const svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(caption)}"><g class="axis">${grid}${bars}</g></svg>`;
  return html`<div class="chart">${raw(svg)}<div class="chart__tip" hidden></div></div>
    <details class="mt-8"><summary class="text-sm text-muted">Table view</summary>
      <table class="table table--compact mt-8"><caption class="sr-only">${caption}</caption>
        <thead><tr><th>Period</th><th class="num">Value</th></tr></thead>
        <tbody>${data.map((d) => html`<tr><td>${d.label}</td><td class="num">${format(d.value)}</td></tr>`)}</tbody>
      </table>
    </details>`;
}
