/**
 * app.js – Main application logic for Smogon Stats Analyzer.
 *
 * Orchestrates data fetching, parsing, and rendering across tabs:
 *   • Overview – usage table with ELO weight comparison
 *   • Pokémon Detail – moves, items, abilities, spreads, teammates, checks
 *   • Leads – most common lead Pokémon per ELO bracket
 *   • Metagame – stalliness histogram, team styles
 */

import * as API     from './api.js';
import * as Parser  from './parser.js';
import * as Charts  from './charts.js';

// ─── App state ───────────────────────────────────────────────────────────────

const state = {
  month:         null,
  format:        null,
  selectedElos:  [0, 1500, 1695, 1760],
  /** @type {Object.<number, ReturnType<Parser.parseUsageText>>} */
  usageData:     {},
  /** @type {Object.<number, object>} chaos JSON keyed by ELO */
  chaosData:     {},
  /** @type {Object.<number, ReturnType<Parser.parseLeadsText>>} */
  leadsData:     {},
  /** @type {Object.<number, ReturnType<Parser.parseMetagameText>>} */
  metagameData:  {},
  currentTab:    'overview',
  currentPokemon: null,
  detailElo:     null,   // ELO currently shown in the Pokémon Detail tab
};

// ─── DOM shortcuts ───────────────────────────────────────────────────────────

const $  = id => document.getElementById(id);
const $$ = sel => document.querySelectorAll(sel);

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Escape a string for safe use inside an HTML attribute value. */
function escAttr(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Escape a string for safe use as HTML text content. */
function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Convert a Pokémon name to the Showdown sprite URL slug. */
function spriteSlug(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .replace(/\s+/g, '-');
}

/** Return an <img> tag for a Pokémon mini sprite. */
function miniSprite(name) {
  const slug = spriteSlug(name);
  return `<img src="https://play.pokemonshowdown.com/sprites/gen5/${slug}.png"
              alt="" class="mini-sprite me-1"
              onerror="this.style.display='none'">`;
}

/** Return sorted list of ELOs for which we have usage data. */
function availableUsageElos() {
  return Object.keys(state.usageData).map(Number).sort((a, b) => a - b);
}

/** Return sorted list of ELOs for which we have chaos data. */
function availableChaosElos() {
  return Object.keys(state.chaosData).map(Number).sort((a, b) => a - b);
}

/** ELO badge class. */
function eloBadgeClass(elo) {
  return { 0: 'secondary', 1500: 'primary', 1695: 'success', 1760: 'danger' }[elo] ?? 'dark';
}

/** ELO label. */
function eloLabel(elo) {
  return elo === 0 ? 'All' : `${elo}+`;
}

/** Show/hide the loading bar and disable the Analyze button while loading. */
function setLoading(on) {
  $('loadingBar').classList.toggle('d-none', !on);
  $('analyzeBtn').disabled = on;
}

function showError(msg) {
  $('errorMessage').textContent = msg;
  $('errorAlert').classList.remove('d-none');
}

function hideError() {
  $('errorAlert').classList.add('d-none');
}

// ─── Initialisation ──────────────────────────────────────────────────────────

async function init() {
  // Populate month selector
  const months = API.getRecentMonths();
  const monthSel = $('monthSelect');
  monthSel.innerHTML = '<option value="">— Select month —</option>';
  for (const m of months) {
    const opt = document.createElement('option');
    opt.value = m;
    opt.textContent = m;
    monthSel.appendChild(opt);
  }

  // Auto-select most recent month and try to load formats
  if (months.length) {
    monthSel.value = months[0];
    await loadFormats(months[0]);
  }
}

async function loadFormats(month) {
  const formatSel = $('formatSelect');
  formatSel.disabled = true;
  formatSel.innerHTML = '<option value="">Loading…</option>';
  $('analyzeBtn').disabled = true;

  try {
    const formats = await API.fetchFormatList(month);
    formatSel.innerHTML = '<option value="">— Select format —</option>';
    for (const f of formats) {
      const opt = document.createElement('option');
      opt.value = f;
      opt.textContent = f;
      formatSel.appendChild(opt);
    }
    // Auto-select gen9ou if present
    const preferred = formats.find(f => f === 'gen9ou') ?? formats[0];
    if (preferred) {
      formatSel.value = preferred;
      $('analyzeBtn').disabled = false;
    }
  } catch (_) {
    // Use common format list as fallback
    const formats = API.getCommonFormats();
    formatSel.innerHTML = '<option value="">— Select format —</option>';
    for (const f of formats) {
      const opt = document.createElement('option');
      opt.value = f;
      opt.textContent = f;
      formatSel.appendChild(opt);
    }
    formatSel.value = 'gen9ou';
    $('analyzeBtn').disabled = false;
  } finally {
    formatSel.disabled = false;
  }
}

// ─── Analysis entry point ────────────────────────────────────────────────────

async function analyze() {
  const month  = $('monthSelect').value;
  const format = $('formatSelect').value;

  if (!month || !format) {
    showError('Please select both a month and a format.');
    return;
  }

  const elos = [...$$('input[type=checkbox]:checked')]
    .map(cb => parseInt(cb.value, 10))
    .sort((a, b) => a - b);

  if (!elos.length) {
    showError('Please select at least one ELO cutoff.');
    return;
  }

  state.month        = month;
  state.format       = format;
  state.selectedElos = elos;
  state.usageData    = {};
  state.chaosData    = {};
  state.leadsData    = {};
  state.metagameData = {};
  state.currentPokemon = null;

  setLoading(true);
  hideError();
  Charts.destroyAll();

  // Fetch all ELO brackets in parallel; ignore individual failures
  await Promise.all(elos.map(async elo => {
    const [usage, chaos, leads, meta] = await Promise.allSettled([
      API.fetchUsageText(month, format, elo),
      API.fetchChaosData(month, format, elo),
      API.fetchLeadsText(month, format, elo),
      API.fetchMetagameText(month, format, elo),
    ]);
    if (usage.status === 'fulfilled') state.usageData[elo]    = Parser.parseUsageText(usage.value);
    if (chaos.status === 'fulfilled') state.chaosData[elo]    = chaos.value;
    if (leads.status === 'fulfilled') state.leadsData[elo]    = Parser.parseLeadsText(leads.value);
    if (meta.status  === 'fulfilled') state.metagameData[elo] = Parser.parseMetagameText(meta.value);
  }));

  setLoading(false);

  if (!Object.keys(state.usageData).length) {
    showError(`No data found for "${format}" in ${month}. Try a different month or format.`);
    return;
  }

  // Set default detailElo to highest available
  const cElos = availableChaosElos();
  state.detailElo = cElos.length ? cElos[cElos.length - 1] : null;

  $('welcomeState').classList.add('d-none');
  $('analysisContent').classList.remove('d-none');

  renderSummaryCards();
  renderOverviewTable();
  renderLeadsTab();
  renderMetagameTab();
  hidePokemonTab();
  switchTab('overview');
}

// ─── Summary cards ───────────────────────────────────────────────────────────

function renderSummaryCards() {
  const row = $('summaryRow');
  row.innerHTML = '';

  for (const elo of availableUsageElos()) {
    const d   = state.usageData[elo];
    const cls = eloBadgeClass(elo);

    const col = document.createElement('div');
    col.className = 'col';
    col.innerHTML = `
      <div class="card border-0 shadow-sm h-100">
        <div class="card-body py-2 px-3">
          <div class="d-flex align-items-center gap-2">
            <span class="badge bg-${cls} fs-6 px-2">${eloLabel(elo)}</span>
            <div>
              <div class="fw-bold">${d.totalBattles.toLocaleString()} battles</div>
              <div class="text-muted small">Avg weight: ${d.avgWeight.toFixed(3)}</div>
            </div>
          </div>
        </div>
      </div>`;
    row.appendChild(col);
  }
}

// ─── Overview table ──────────────────────────────────────────────────────────

/**
 * Build a unified map: pokémon name → { elo: usage% }
 */
function buildUsageMap() {
  const map = {};
  for (const [elo, data] of Object.entries(state.usageData)) {
    for (const p of data.pokemon) {
      if (!map[p.name]) map[p.name] = {};
      map[p.name][elo] = p.usage;
    }
  }
  return map;
}

function renderOverviewTable() {
  const elos    = availableUsageElos();
  const usageMap = buildUsageMap();

  // ── Header
  const thead = $('usageTableHead');
  thead.innerHTML =
    `<th class="text-center text-muted" style="width:2.5rem">#</th>` +
    `<th>Pokémon</th>` +
    elos.map(elo => `
      <th class="text-center">
        <span class="badge bg-${eloBadgeClass(elo)}">${eloLabel(elo)}</span><br>
        <span class="text-muted" style="font-size:.7rem;font-weight:400">usage&nbsp;%</span>
      </th>`).join('') +
    `<th class="text-center" title="Highest-ELO usage minus Lowest-ELO usage">
       Δ&nbsp;High−Low
       <i class="bi bi-info-circle text-muted" style="font-size:.7rem"></i>
     </th>`;

  // ── Filter + sort
  const searchTerm = ($('pokemonSearch').value ?? '').toLowerCase().trim();
  const sortVal    = $('sortSelect').value;

  const loElo = elos[0];
  const hiElo = elos[elos.length - 1];

  let list = Object.entries(usageMap).map(([name, usages]) => {
    const hi  = usages[hiElo] ?? 0;
    const lo  = usages[loElo] ?? 0;
    const diff = hi - lo;
    return { name, usages, hi, lo, diff };
  });

  if (searchTerm) {
    list = list.filter(p => p.name.toLowerCase().includes(searchTerm));
  }

  if      (sortVal === 'usage-highest') list.sort((a, b) => b.hi   - a.hi);
  else if (sortVal === 'usage-lowest')  list.sort((a, b) => b.lo   - a.lo);
  else if (sortVal === 'diff-up')       list.sort((a, b) => b.diff - a.diff);
  else if (sortVal === 'diff-down')     list.sort((a, b) => a.diff - b.diff);

  // ── Rows
  const tbody = $('usageTableBody');
  tbody.innerHTML = '';
  $('overviewEmpty').classList.toggle('d-none', list.length > 0);

  list.forEach((p, idx) => {
    const diffCls =
      p.diff >  5 ? 'text-success fw-bold' :
      p.diff >  2 ? 'text-success' :
      p.diff < -5 ? 'text-danger fw-bold' :
      p.diff < -2 ? 'text-danger' :
      'text-muted';
    const arrow = p.diff > 0.05 ? '↑' : p.diff < -0.05 ? '↓' : '→';

    const tr = document.createElement('tr');
    tr.style.cursor = 'pointer';
    tr.title = `Click to see detailed stats for ${p.name}`;
    tr.innerHTML =
      `<td class="text-center text-muted small">${idx + 1}</td>` +
      `<td>${miniSprite(p.name)}<strong>${p.name}</strong></td>` +
      elos.map(elo => {
        const u = p.usages[elo];
        return `<td class="text-center">${u != null ? u.toFixed(2) + '%' : '<span class="text-muted">—</span>'}</td>`;
      }).join('') +
      `<td class="text-center ${diffCls}">${arrow} ${Math.abs(p.diff).toFixed(2)}%</td>`;

    tr.addEventListener('click', () => openPokemonDetail(p.name));
    tbody.appendChild(tr);
  });
}

// ─── Pokémon detail tab ───────────────────────────────────────────────────────

function openPokemonDetail(name) {
  state.currentPokemon = name;
  if (!availableChaosElos().includes(state.detailElo)) {
    const cElos = availableChaosElos();
    state.detailElo = cElos.length ? cElos[cElos.length - 1] : null;
  }
  showPokemonTab(name);
  renderPokemonDetail();
  switchTab('pokemon');
}

function showPokemonTab(name) {
  $('pokemonTabItem').style.display  = '';
  $('pokemonTabName').textContent = name;
}

function hidePokemonTab() {
  $('pokemonTabItem').style.display = 'none';
  if (state.currentTab === 'pokemon') switchTab('overview');
}

function renderPokemonDetail() {
  const name   = state.currentPokemon;
  if (!name) return;

  const uElos  = availableUsageElos();
  const cElos  = availableChaosElos();

  // Sprite + name
  const slug   = spriteSlug(name);
  $('pokemonSprite').src = `https://play.pokemonshowdown.com/sprites/gen5/${slug}.png`;
  $('pokemonDetailName').textContent = name;

  // Usage badges per ELO
  $('pokemonUsageBadges').innerHTML = uElos.map(elo => {
    const row = state.usageData[elo]?.pokemon.find(p => p.name === name);
    return `<span class="badge bg-${eloBadgeClass(elo)} me-1 mb-1">
              ${eloLabel(elo)}: ${row ? row.usage.toFixed(2) + '%' : 'N/A'}
            </span>`;
  }).join('');

  // ELO comparison bar chart
  const usageByElo = {};
  for (const elo of uElos) {
    const row = state.usageData[elo]?.pokemon.find(p => p.name === name);
    if (row) usageByElo[elo] = row.usage;
  }
  Charts.createEloComparisonChart('usageCompareChart', name, usageByElo);

  // ELO selector buttons
  $('pokemonEloButtons').innerHTML = cElos.map(elo => `
    <button class="btn btn-sm ${elo === state.detailElo ? 'btn-primary' : 'btn-outline-secondary'}"
            data-elo="${elo}"
            onclick="window.__smogon.selectDetailElo(${elo})">
      ${eloLabel(elo)}
    </button>`).join('');

  renderPokemonCharts();
}

function renderPokemonCharts() {
  const name    = state.currentPokemon;
  const elo     = state.detailElo;
  const chaos   = state.chaosData[elo];
  const pkData  = chaos?.data?.[name];

  if (!pkData) {
    $('detailChartsArea').innerHTML =
      `<div class="alert alert-warning">No detailed data for ${name} at ELO ${eloLabel(elo)}.</div>`;
    return;
  }

  // Moves
  Charts.createHorizontalBarChart('movesChart', 'Moves', Parser.getTopN(pkData.Moves, 15));

  // Items
  Charts.createDoughnutChart('itemsChart', 'Items', Parser.getTopN(pkData.Items, 8));

  // Abilities
  Charts.createDoughnutChart('abilitiesChart', 'Abilities', Parser.getTopN(pkData.Abilities, 6));

  // Spreads table
  const spreads = Parser.getTopSpreads(pkData.Spreads, 10);
  $('spreadsTableBody').innerHTML = spreads.length
    ? spreads.map(s => `
        <tr>
          <td><strong>${s.nature}</strong></td>
          <td><code class="text-dark">${s.evs || '—'}</code></td>
          <td>${s.value.toFixed(2)}%</td>
        </tr>`).join('')
    : '<tr><td colspan="3" class="text-muted">No spread data.</td></tr>';

  // Teammates
  const teammates = Parser.getTopN(pkData.Teammates, 12);
  const teammatesBody = $('teammatesTableBody');
  teammatesBody.innerHTML = teammates.length
    ? teammates.map(t => `
        <tr class="clickable-pokemon" data-pokemon="${escAttr(t.name)}" style="cursor:pointer">
          <td>${miniSprite(t.name)}${escHtml(t.name)}</td>
          <td>${t.value.toFixed(2)}%</td>
        </tr>`).join('')
    : '<tr><td colspan="2" class="text-muted">No teammate data.</td></tr>';

  // Checks & Counters
  const checks = Object.entries(pkData['Checks and Counters'] ?? {})
    .sort(([, a], [, b]) => b[0] - a[0])
    .slice(0, 10);
  const checksBody = $('checksTableBody');
  checksBody.innerHTML = checks.length
    ? checks.map(([cname, [koed, sw]]) => `
        <tr class="clickable-pokemon" data-pokemon="${escAttr(cname)}" style="cursor:pointer">
          <td>${miniSprite(cname)}${escHtml(cname)}</td>
          <td>${(koed * 100).toFixed(1)}%</td>
          <td>${(sw   * 100).toFixed(1)}%</td>
          <td>
            <div class="progress" style="height:8px;min-width:80px">
              <div class="progress-bar bg-danger" style="width:${Math.min(koed * 100, 100).toFixed(0)}%"></div>
            </div>
          </td>
        </tr>`).join('')
    : '<tr><td colspan="4" class="text-muted">No checks &amp; counters data.</td></tr>';
}

// ─── Leads tab ───────────────────────────────────────────────────────────────

function renderLeadsTab() {
  const leadsElos = Object.keys(state.leadsData).map(Number).sort((a, b) => a - b);
  const container = $('leadsContent');

  if (!leadsElos.length) {
    container.innerHTML = '<div class="col-12 text-muted">No leads data available.</div>';
    return;
  }

  const colClass = leadsElos.length === 1 ? 'col-12' :
                   leadsElos.length === 2 ? 'col-md-6' : 'col-md-4';

  container.innerHTML = leadsElos.map(elo => {
    const { leads } = state.leadsData[elo];
    const rows = leads.slice(0, 20).map((l, i) => `
      <tr>
        <td class="text-muted">${i + 1}</td>
        <td>${miniSprite(l.name)}${l.name}</td>
        <td>${l.usage.toFixed(2)}%</td>
      </tr>`).join('');

    return `
      <div class="${colClass} mb-3">
        <h6 class="fw-bold">
          <span class="badge bg-${eloBadgeClass(elo)} me-1">${eloLabel(elo)}</span>
          Top Lead Pokémon
        </h6>
        <div class="table-responsive">
          <table class="table table-sm table-striped">
            <thead class="table-dark"><tr><th>#</th><th>Pokémon</th><th>Usage %</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>`;
  }).join('');
}

// ─── Metagame tab ─────────────────────────────────────────────────────────────

function renderMetagameTab() {
  const metaElos = Object.keys(state.metagameData).map(Number).sort((a, b) => a - b);
  const container = $('metagameContent');

  if (!metaElos.length) {
    container.innerHTML = '<div class="col-12 text-muted">No metagame data available.</div>';
    return;
  }

  // Pick the "best" ELO (prefer 1695, else highest)
  const primaryElo = metaElos.includes(1695) ? 1695 : metaElos[metaElos.length - 1];
  const d = state.metagameData[primaryElo];

  const stallRows = d.teamTypes.map((t, i) => `
    <tr>
      <td class="text-muted">${i + 1}</td>
      <td class="text-capitalize">${t.type}</td>
      <td>
        <div class="d-flex align-items-center gap-2">
          <div class="progress flex-grow-1" style="height:12px">
            <div class="progress-bar" style="width:${Math.min(t.pct, 100)}%"></div>
          </div>
          <span style="min-width:3rem">${t.pct.toFixed(1)}%</span>
        </div>
      </td>
    </tr>`).join('');

  // Per-ELO stalliness comparison table
  const eloStallRows = metaElos.map(elo => {
    const md = state.metagameData[elo];
    return `<tr>
      <td><span class="badge bg-${eloBadgeClass(elo)}">${eloLabel(elo)}</span></td>
      <td>${md.stalliness.toFixed(3)}</td>
      <td><em>${md.stallDescription || '—'}</em></td>
    </tr>`;
  }).join('');

  container.innerHTML = `
    <div class="col-12 mb-3">
      <div class="alert alert-info mb-0 py-2">
        <strong>Format stalliness (ELO ${eloLabel(primaryElo)}):</strong>
        ${d.stalliness.toFixed(3)} —
        <em>${d.stallDescription || 'unknown'}</em>
        <br><small class="text-muted">
          Scale: negative = offensive, 0 = balanced, positive = defensive/stall
        </small>
      </div>
    </div>
    <div class="col-md-7 mb-3">
      <canvas id="stallHistChart"></canvas>
    </div>
    <div class="col-md-5">
      <h6 class="fw-bold">Team Style Distribution</h6>
      <table class="table table-sm table-striped">
        <thead class="table-dark"><tr><th>#</th><th>Style</th><th>Share</th></tr></thead>
        <tbody>${stallRows}</tbody>
      </table>
      ${metaElos.length > 1 ? `
        <h6 class="fw-bold mt-3">Stalliness by ELO Bracket</h6>
        <table class="table table-sm">
          <thead class="table-dark">
            <tr><th>ELO</th><th>Stalliness</th><th>Description</th></tr>
          </thead>
          <tbody>${eloStallRows}</tbody>
        </table>` : ''}
    </div>`;

  if (d.histogram?.length) {
    Charts.createHistogramChart('stallHistChart', d.histogram);
  }
}

// ─── Tab switching ────────────────────────────────────────────────────────────

function switchTab(tabName) {
  state.currentTab = tabName;
  $$('#mainTabs .nav-link').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  });
  $$('.tab-pane').forEach(pane => pane.classList.add('d-none'));
  const target = $(`tab-${tabName}`);
  if (target) target.classList.remove('d-none');
}

// ─── Event listeners ─────────────────────────────────────────────────────────

$('monthSelect').addEventListener('change', e => {
  if (e.target.value) loadFormats(e.target.value);
});

$('formatSelect').addEventListener('change', e => {
  $('analyzeBtn').disabled = !e.target.value;
});

$('analyzeBtn').addEventListener('click', analyze);

$('pokemonSearch').addEventListener('input', () => {
  if (Object.keys(state.usageData).length) renderOverviewTable();
});

$('sortSelect').addEventListener('change', () => {
  if (Object.keys(state.usageData).length) renderOverviewTable();
});

$$('#mainTabs .nav-link').forEach(btn => {
  btn.addEventListener('click', () => {
    if (btn.dataset.tab) switchTab(btn.dataset.tab);
  });
});

$('closePokemonTab').addEventListener('click', e => {
  e.stopPropagation();
  hidePokemonTab();
});

// Event delegation for Pokémon rows generated inside innerHTML (teammates, checks)
document.addEventListener('click', e => {
  const row = e.target.closest('tr.clickable-pokemon');
  if (row && row.dataset.pokemon) {
    openPokemonDetail(row.dataset.pokemon);
  }
});

// ─── Global reference for the ELO selector buttons (generated in innerHTML) ──
// The ELO selector buttons use onclick because they are created via innerHTML
// and call a single safe numeric parameter — no user data involved.
window.__smogon = {
  selectDetailElo(elo) {
    state.detailElo = elo;
    renderPokemonDetail();
  },
};

// ─── Boot ────────────────────────────────────────────────────────────────────
init().catch(err => {
  console.error('Init error:', err);
  showError('Failed to initialise. Check your internet connection and try reloading.');
});
