/**
 * parser.js – Parse the text and JSON data files from Smogon stats.
 */

// ─── Usage text ──────────────────────────────────────────────────────────────

/**
 * Parse a Smogon usage stats text file.
 *
 * Format example:
 *   Total battles: 12345
 *   Avg. weight/team: 1.234
 *   | Rank | Pokemon             | Usage %   | Raw    | %       | Real   | %       |
 *   |    1 | Landorus-Therian    |  45.123%  | 12345  | 45.1%   | 12000  | 44.8%   |
 *
 * @param {string} text
 * @returns {{ totalBattles: number, avgWeight: number, pokemon: Array }}
 */
export function parseUsageText(text) {
  const result = { totalBattles: 0, avgWeight: 0, pokemon: [] };

  for (const line of text.split('\n')) {
    const battleMatch = line.match(/Total battles:\s*(\d+)/);
    if (battleMatch) { result.totalBattles = parseInt(battleMatch[1], 10); continue; }

    const weightMatch = line.match(/Avg\.\s+weight\/team:\s*([\d.]+)/);
    if (weightMatch) { result.avgWeight = parseFloat(weightMatch[1]); continue; }

    // Data row – pipe-delimited
    // Fields: rank | name | usage% | raw | raw% | real | real%
    const parts = line.split('|').map(s => s.trim()).filter(Boolean);
    if (parts.length >= 4 && /^\d+$/.test(parts[0])) {
      result.pokemon.push({
        rank:    parseInt(parts[0], 10),
        name:    parts[1],
        usage:   parseFloat(parts[2]),
        raw:     parseInt(parts[3].replace(/,/g, ''), 10),
        rawPct:  parseFloat((parts[4] ?? '0').replace('%', '')),
        real:    parseInt((parts[5] ?? '0').replace(/,/g, ''), 10),
        realPct: parseFloat((parts[6] ?? '0').replace('%', '')),
      });
    }
  }

  return result;
}

// ─── Leads text ──────────────────────────────────────────────────────────────

/**
 * Parse a Smogon leads text file.
 * Similar format to usage but with fewer columns.
 *
 * @param {string} text
 * @returns {{ totalBattles: number, leads: Array }}
 */
export function parseLeadsText(text) {
  const result = { totalBattles: 0, leads: [] };

  for (const line of text.split('\n')) {
    const battleMatch = line.match(/Total battles:\s*(\d+)/);
    if (battleMatch) { result.totalBattles = parseInt(battleMatch[1], 10); continue; }

    const parts = line.split('|').map(s => s.trim()).filter(Boolean);
    if (parts.length >= 3 && /^\d+$/.test(parts[0])) {
      result.leads.push({
        rank:   parseInt(parts[0], 10),
        name:   parts[1],
        usage:  parseFloat(parts[2]),
        raw:    parseInt((parts[3] ?? '0').replace(/,/g, ''), 10),
        rawPct: parseFloat(parts[4] ?? 0),
      });
    }
  }

  return result;
}

// ─── Metagame text ───────────────────────────────────────────────────────────

/**
 * Parse a Smogon metagame text file.
 *
 * The file contains:
 *  - A histogram of team "stalliness" (bins from −∞ to +∞)
 *  - A summary stalliness score with description
 *  - A ranking of team styles (hyperoffense, bulky offense, balance, stall…)
 *
 * @param {string} text
 * @returns {{ stalliness: number, stallDescription: string, teamTypes: Array, histogram: Array }}
 */
export function parseMetagameText(text) {
  const result = {
    stalliness: 0,
    stallDescription: '',
    teamTypes: [],
    histogram: [],
  };

  let inTeamTypes = false;

  for (const line of text.split('\n')) {
    // Stalliness summary: "Stalliness: 3.456 (somewhat balanced)"
    const stallMatch = line.match(/Stalliness:\s*([-\d.]+)\s*\((.+?)\)/);
    if (stallMatch) {
      result.stalliness      = parseFloat(stallMatch[1]);
      result.stallDescription = stallMatch[2].trim();
      inTeamTypes = true;
      continue;
    }

    const parts = line.split('|').map(s => s.trim()).filter(Boolean);

    if (parts.length >= 3 && /^-?\d+$/.test(parts[0]) && !inTeamTypes) {
      // Histogram row: bin | freq | pct%
      result.histogram.push({
        bin:  parseInt(parts[0], 10),
        freq: parseInt(parts[1], 10),
        pct:  parseFloat(parts[2]),
      });
    } else if (parts.length >= 3 && /^\d+$/.test(parts[0]) && inTeamTypes) {
      // Team-type row: rank | style | pct%
      result.teamTypes.push({
        rank: parseInt(parts[0], 10),
        type: parts[1],
        pct:  parseFloat(parts[2]),
      });
    }
  }

  return result;
}

// ─── Helpers for chaos JSON data ─────────────────────────────────────────────

/**
 * Get the top N entries from an object whose values are usage fractions [0, 1].
 * Returns an array sorted descending, with value already multiplied to a percentage.
 *
 * @param {Object} obj   e.g. { "Stealth Rock": 0.82, "Earthquake": 0.79 }
 * @param {number} n
 * @returns {{ name: string, value: number }[]}
 */
export function getTopN(obj, n = 10) {
  return Object.entries(obj ?? {})
    .sort(([, a], [, b]) => b - a)
    .slice(0, n)
    .map(([name, value]) => ({ name, value: value * 100 }));
}

/**
 * Get the top N spreads from a spreads object, parsed into components.
 * Each key is "Nature:HP/Atk/Def/SpA/SpD/Spe".
 *
 * @param {Object} obj
 * @param {number} n
 * @returns {{ spread: string, nature: string, evs: string, value: number }[]}
 */
export function getTopSpreads(obj, n = 10) {
  return Object.entries(obj ?? {})
    .sort(([, a], [, b]) => b - a)
    .slice(0, n)
    .map(([spread, value]) => {
      const colonIdx = spread.indexOf(':');
      const nature   = colonIdx >= 0 ? spread.slice(0, colonIdx) : spread;
      const evs      = colonIdx >= 0 ? spread.slice(colonIdx + 1) : '';
      return { spread, nature, evs, value: value * 100 };
    });
}
