/**
 * api.js – Fetches and caches data from https://www.smogon.com/stats/
 *
 * All fetch calls try direct first; if CORS blocks them the CORS proxy is used.
 */

const SMOGON_BASE = 'https://www.smogon.com/stats';
const CORS_PROXY  = 'https://corsproxy.io/?url=';

/** Simple in-memory cache keyed by URL. */
const cache = new Map();

/**
 * Fetch a URL as text, falling back to a CORS proxy if the direct fetch fails.
 * @param {string} url
 * @returns {Promise<string>}
 */
async function fetchText(url) {
  if (cache.has(url)) return cache.get(url);

  // 1. Try direct
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    cache.set(url, text);
    return text;
  } catch (directErr) {
    // 2. Fall back to CORS proxy
    try {
      const proxyUrl = CORS_PROXY + encodeURIComponent(url);
      const res = await fetch(proxyUrl);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      cache.set(url, text);
      return text;
    } catch (proxyErr) {
      throw new Error(`Could not fetch ${url}.\nDirect: ${directErr.message}\nProxy: ${proxyErr.message}`);
    }
  }
}

// ─── Public API ──────────────────────────────────────────────────────────────

/**
 * Returns a list of recent month strings (yyyy-mm) in reverse-chronological order.
 * We generate the last 36 months locally rather than scraping the index
 * (which may be blocked by CORS).
 * @returns {string[]}
 */
export function getRecentMonths() {
  const months = [];
  const now = new Date();
  for (let i = 0; i < 36; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    months.push(`${y}-${m}`);
  }
  return months;
}

/**
 * Fetch the directory listing for a month and extract format names.
 * Falls back to a curated list of common formats if the listing cannot be fetched.
 * @param {string} month  e.g. "2024-01"
 * @returns {Promise<string[]>}
 */
export async function fetchFormatList(month) {
  try {
    const html = await fetchText(`${SMOGON_BASE}/${month}/`);
    const formats = new Set();
    // Apache / nginx directory listings use <a href="format-elo.txt">
    const re = /href="([a-z][a-z0-9]+)-\d+\.txt"/gi;
    let m;
    while ((m = re.exec(html)) !== null) {
      formats.add(m[1].toLowerCase());
    }
    if (formats.size > 0) return [...formats].sort();
  } catch (_) {
    // Silently fall through to the curated list
  }
  return getCommonFormats();
}

/**
 * Fetch usage text file for a given month, format and ELO cutoff.
 * @returns {Promise<string>}
 */
export async function fetchUsageText(month, format, elo) {
  return fetchText(`${SMOGON_BASE}/${month}/${format}-${elo}.txt`);
}

/**
 * Fetch and parse the chaos JSON file.
 * @returns {Promise<object>}
 */
export async function fetchChaosData(month, format, elo) {
  const text = await fetchText(`${SMOGON_BASE}/${month}/chaos/${format}-${elo}.json`);
  return JSON.parse(text);
}

/**
 * Fetch leads text file.
 * @returns {Promise<string>}
 */
export async function fetchLeadsText(month, format, elo) {
  return fetchText(`${SMOGON_BASE}/${month}/leads/${format}-${elo}.txt`);
}

/**
 * Fetch metagame text file.
 * @returns {Promise<string>}
 */
export async function fetchMetagameText(month, format, elo) {
  return fetchText(`${SMOGON_BASE}/${month}/metagame/${format}-${elo}.txt`);
}

/** ELO cutoffs used by Smogon. */
export const ELO_CUTOFFS = [0, 1500, 1695, 1760];

/** Curated list of common formats used as a fallback. */
export function getCommonFormats() {
  return [
    'gen9ou', 'gen9uu', 'gen9ubers', 'gen9ru', 'gen9nu', 'gen9pu', 'gen9lc',
    'gen9vgc2024regh', 'gen9vgc2024regg', 'gen9nationaldex', 'gen9nationaldexag',
    'gen8ou', 'gen8uu', 'gen8ubers', 'gen8ru', 'gen8nu', 'gen8pu',
    'gen7ou', 'gen7uu', 'gen7ubers', 'gen7ru',
    'gen6ou', 'gen6uu', 'gen6ubers',
    'gen5ou', 'gen5uu', 'gen5ubers',
  ];
}
