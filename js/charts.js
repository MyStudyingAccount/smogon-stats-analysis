/**
 * charts.js – Thin wrappers around Chart.js for the charts used in the app.
 *
 * All exported functions accept a canvas element ID, create the chart,
 * and store the instance so it can be destroyed before re-creation.
 */

/** Map of canvasId → Chart instance. */
const instances = {};

function destroy(canvasId) {
  if (instances[canvasId]) {
    instances[canvasId].destroy();
    delete instances[canvasId];
  }
}

// ─── ELO colour scheme ───────────────────────────────────────────────────────

export const ELO_COLORS = {
  0:    { bg: 'rgba(108,117,125,0.75)', border: 'rgb(108,117,125)' },
  1500: { bg: 'rgba(13,110,253,0.75)',  border: 'rgb(13,110,253)'  },
  1695: { bg: 'rgba(25,135,84,0.75)',   border: 'rgb(25,135,84)'   },
  1760: { bg: 'rgba(220,53,69,0.75)',   border: 'rgb(220,53,69)'   },
};

// ─── Colour palette for generic charts ──────────────────────────────────────

function palette(n) {
  const base = [
    'rgba(13,110,253,0.75)',  'rgba(25,135,84,0.75)',
    'rgba(220,53,69,0.75)',   'rgba(255,193,7,0.75)',
    'rgba(13,202,240,0.75)',  'rgba(111,66,193,0.75)',
    'rgba(253,126,20,0.75)',  'rgba(32,201,151,0.75)',
    'rgba(214,51,132,0.75)',  'rgba(102,16,242,0.75)',
    'rgba(108,117,125,0.75)', 'rgba(0,0,0,0.4)',
  ];
  return Array.from({ length: n }, (_, i) => base[i % base.length]);
}

// ─── Chart creators ──────────────────────────────────────────────────────────

/**
 * Grouped / stacked bar chart comparing usage percentages across ELO cutoffs.
 *
 * @param {string}   canvasId
 * @param {string}   title        Pokemon name
 * @param {Object}   usageByElo   { elo: usagePct }
 */
export function createEloComparisonChart(canvasId, title, usageByElo) {
  destroy(canvasId);
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;

  const elos   = Object.keys(usageByElo).map(Number).sort((a, b) => a - b);
  const labels = elos.map(e => (e === 0 ? 'All (ELO 0)' : `ELO ${e}+`));
  const data   = elos.map(e => usageByElo[e] ?? 0);
  const bgs    = elos.map(e => (ELO_COLORS[e] || ELO_COLORS[0]).bg);
  const borders = elos.map(e => (ELO_COLORS[e] || ELO_COLORS[0]).border);

  instances[canvasId] = new Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: 'Usage %',
        data,
        backgroundColor: bgs,
        borderColor: borders,
        borderWidth: 1,
      }],
    },
    options: {
      responsive: true,
      plugins: {
        title:  { display: true, text: `${title} — Usage by ELO bracket`, font: { size: 14 } },
        legend: { display: false },
        tooltip: { callbacks: { label: ctx => ` ${ctx.parsed.y.toFixed(2)}%` } },
      },
      scales: {
        y: {
          beginAtZero: true,
          title: { display: true, text: 'Usage %' },
          ticks: { callback: v => v + '%' },
        },
      },
    },
  });
}

/**
 * Horizontal bar chart (moves list).
 *
 * @param {string}  canvasId
 * @param {string}  title
 * @param {{ name: string, value: number }[]} data  value in %
 * @param {number}  maxItems
 */
export function createHorizontalBarChart(canvasId, title, data, maxItems = 12) {
  destroy(canvasId);
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;

  const items  = data.slice(0, maxItems);
  const colors = palette(items.length);

  instances[canvasId] = new Chart(canvas, {
    type: 'bar',
    data: {
      labels: items.map(i => i.name),
      datasets: [{
        label: 'Usage %',
        data:  items.map(i => i.value),
        backgroundColor: colors,
        borderWidth: 0,
      }],
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      plugins: {
        title:  { display: true, text: title, font: { size: 13 } },
        legend: { display: false },
        tooltip: { callbacks: { label: ctx => ` ${ctx.parsed.x.toFixed(1)}%` } },
      },
      scales: {
        x: {
          beginAtZero: true,
          max: 100,
          ticks: { callback: v => v + '%' },
        },
      },
    },
  });
}

/**
 * Doughnut chart (items / abilities).
 *
 * @param {string}  canvasId
 * @param {string}  title
 * @param {{ name: string, value: number }[]} data  value in %
 * @param {number}  maxSlices
 */
export function createDoughnutChart(canvasId, title, data, maxSlices = 8) {
  destroy(canvasId);
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;

  const top    = data.slice(0, maxSlices);
  const others = data.slice(maxSlices).reduce((s, d) => s + d.value, 0);

  const labels = top.map(i => i.name);
  const values = top.map(i => i.value);
  if (others > 0.1) { labels.push('Other'); values.push(others); }

  const colors = palette(labels.length);

  instances[canvasId] = new Chart(canvas, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{ data: values, backgroundColor: colors, borderWidth: 1 }],
    },
    options: {
      responsive: true,
      plugins: {
        title:  { display: true, text: title, font: { size: 13 } },
        tooltip: { callbacks: { label: ctx => ` ${ctx.label}: ${ctx.parsed.toFixed(1)}%` } },
        legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } },
      },
    },
  });
}

/**
 * Stalliness histogram (vertical bar).
 *
 * @param {string} canvasId
 * @param {{ bin: number, freq: number, pct: number }[]} histogram
 */
export function createHistogramChart(canvasId, histogram) {
  destroy(canvasId);
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;

  instances[canvasId] = new Chart(canvas, {
    type: 'bar',
    data: {
      labels: histogram.map(h => String(h.bin)),
      datasets: [{
        label: 'Team %',
        data:  histogram.map(h => h.pct),
        backgroundColor: histogram.map(h => {
          if (h.bin < -5) return 'rgba(13,110,253,0.85)';
          if (h.bin < 0)  return 'rgba(13,202,240,0.75)';
          if (h.bin === 0) return 'rgba(108,117,125,0.75)';
          if (h.bin <= 5) return 'rgba(255,193,7,0.80)';
          return 'rgba(220,53,69,0.85)';
        }),
        borderWidth: 0,
      }],
    },
    options: {
      responsive: true,
      plugins: {
        title: { display: true, text: 'Team Stalliness Distribution', font: { size: 14 } },
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: ctx => ` ${ctx.parsed.y.toFixed(2)}%`,
            title: items => {
              const b = parseInt(items[0].label, 10);
              if (b < -5) return `${items[0].label} (Hyper-Offense)`;
              if (b < 0)  return `${items[0].label} (Offensive)`;
              if (b === 0) return `${items[0].label} (Balanced)`;
              if (b <= 5) return `${items[0].label} (Defensive)`;
              return `${items[0].label} (Stall)`;
            },
          },
        },
      },
      scales: {
        y: { beginAtZero: true, ticks: { callback: v => v + '%' } },
        x: { title: { display: true, text: '← Offense  |  Defense →', padding: { top: 4 } } },
      },
    },
  });
}

/** Destroy all active chart instances (e.g. when loading a new format). */
export function destroyAll() {
  for (const id of Object.keys(instances)) destroy(id);
}
