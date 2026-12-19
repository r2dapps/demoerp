import { escapeHtml, formatCurrencyIN } from '../core/utils.js';

export function renderBarChart(items, { height = 180, emptyText = 'No collection data recorded yet.' } = {}) {
  const max = Math.max(0, ...items.map((i) => Number(i.value) || 0));
  if (items.length === 0 || max === 0) {
    return `<div class="empty-state" style="padding:26px 12px;"><div class="empty-state-title">${escapeHtml(emptyText)}</div></div>`;
  }

  const width = 560;
  const padLeft = 10;
  const padRight = 10;
  const padTop = 18;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const step = plotW / items.length;
  const barW = Math.min(42, step * 0.56);

  const bars = items.map((item, idx) => {
    const val = Number(item.value) || 0;
    const barH = Math.max(2, (val / max) * plotH);
    const x = padLeft + idx * step + (step - barW) / 2;
    const y = padTop + (plotH - barH);
    const label = escapeHtml(item.label);
    const tip = escapeHtml(`${item.label}: ${formatCurrencyIN(val, { decimals: 0 })}`);
    return `
      <g>
        <title>${tip}</title>
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="2" fill="#1d4ed8"></rect>
        <text x="${(x + barW / 2).toFixed(1)}" y="${(height - 10).toFixed(1)}" text-anchor="middle" font-size="10" fill="#64748b">${label}</text>
      </g>
    `;
  }).join('');

  return `
    <svg viewBox="0 0 ${width} ${height}" width="100%" height="${height}" role="img" aria-label="Revenue chart">
      <line x1="${padLeft}" y1="${padTop + plotH}" x2="${width - padRight}" y2="${padTop + plotH}" stroke="#e2e8f0" stroke-width="1"></line>
      ${bars}
    </svg>
  `;
}

export function renderHorizontalBreakdown(rows) {
  const total = rows.reduce((s, r) => s + (Number(r.value) || 0), 0);
  if (total === 0) {
    return '<div class="empty-state" style="padding:20px 12px;"><div class="empty-state-title">No compliance records yet.</div></div>';
  }
  return rows.map((r) => {
    const pct = Math.round(((Number(r.value) || 0) / total) * 100);
    return `
      <div style="margin-bottom:9px;">
        <div class="flex justify-between" style="font-size:12px;margin-bottom:3px;">
          <span>${escapeHtml(r.label)}</span>
          <span class="mono">${r.value} (${pct}%)</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill ${r.variant || ''}" style="width:${pct}%"></div>
        </div>
      </div>
    `;
  }).join('');
}
