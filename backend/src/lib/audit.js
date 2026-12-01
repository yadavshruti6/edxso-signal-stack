// Signal Stack — monthly source-health audit (BUILD_SPEC §audit).
// Checks dead URLs (live fetch), duplicate developments, declining relevance,
// and returns recommendations. The report is stored as a scheduler_runs row
// (kind 'audit') with the full report in detail_json.
import { fetchWithTimeout, normalizeUrl } from './crawler.js';
import { nowIso } from '../db.js';

/** Live-check a URL: ok if it responds with a 2xx/3xx status. */
export async function checkUrlAlive(url, timeoutMs = 8000) {
  if (!url) return { alive: false, status: null, error: 'no URL' };
  try {
    const res = await fetchWithTimeout(url, timeoutMs);
    return { alive: res.status < 400, status: res.status, error: res.status < 400 ? null : `HTTP ${res.status}` };
  } catch (e) {
    return { alive: false, status: null, error: e?.name === 'AbortError' ? 'timeout' : (e?.message || String(e)) };
  }
}

export async function runAudit(db, company) {
  const startedAt = nowIso();
  const sources = db.prepare('SELECT * FROM sources WHERE company_id = ? ORDER BY id').all(company.id);
  const report = {
    company_id: company.id,
    company_name: company.name,
    audited_at: startedAt,
    sources_checked: sources.length,
    dead: [],
    duplicates: [],
    declining_relevance: [],
    recommendations: [],
    per_source: [],
  };

  const now = Date.now();
  const recentSince = new Date(now - 30 * 24 * 3600 * 1000).toISOString();
  const priorSince = new Date(now - 60 * 24 * 3600 * 1000).toISOString();

  for (const source of sources) {
    const entry = { source_id: source.id, name: source.name, url: source.url, stype: source.stype, status: source.status };
    if (source.stype === 'internal') {
      entry.alive = null;
      entry.note = 'internal source — never fetched, skipped from liveness check';
    } else if (source.url) {
      const check = await checkUrlAlive(source.url);
      entry.alive = check.alive;
      entry.http_status = check.status;
      entry.error = check.error;
      if (!check.alive) {
        report.dead.push({ source_id: source.id, name: source.name, url: source.url, error: check.error });
        report.recommendations.push(`Source "${source.name}" appears dead (${check.error || 'unreachable'}). Consider pausing it or replacing the URL.`);
      }
    }
    // Declining relevance: avg priority of items in last 30d vs prior 30d.
    const recent = db.prepare(
      `SELECT AVG(priority) AS avg_p, COUNT(*) AS n FROM developments WHERE source_id = ? AND fetched_at >= ?`,
    ).get(source.id, recentSince);
    const prior = db.prepare(
      `SELECT AVG(priority) AS avg_p, COUNT(*) AS n FROM developments WHERE source_id = ? AND fetched_at >= ? AND fetched_at < ?`,
    ).get(source.id, priorSince, recentSince);
    entry.recent_avg_priority = recent?.avg_p != null ? Math.round(recent.avg_p) : null;
    entry.recent_items = recent?.n ?? 0;
    entry.prior_avg_priority = prior?.avg_p != null ? Math.round(prior.avg_p) : null;
    entry.prior_items = prior?.n ?? 0;
    if (prior?.n >= 3 && recent?.n >= 3 && prior.avg_p != null && recent.avg_p != null && recent.avg_p < prior.avg_p - 10) {
      report.declining_relevance.push({
        source_id: source.id, name: source.name,
        prior_avg_priority: entry.prior_avg_priority, recent_avg_priority: entry.recent_avg_priority,
      });
      report.recommendations.push(`Source "${source.name}" relevance is declining (avg priority ${entry.prior_avg_priority} → ${entry.recent_avg_priority}). Review its category or interval, or replace it.`);
    }
    if (entry.recent_items === 0 && source.status === 'active' && source.stype !== 'internal') {
      report.recommendations.push(`Source "${source.name}" produced no developments in the last 30 days. Check whether it is still publishing or should be paused.`);
    }
    report.per_source.push(entry);
  }

  // Duplicates: same normalised link appearing under >1 development, or hash collisions across sources.
  const dupRows = db.prepare(
    `SELECT link, COUNT(*) AS n, GROUP_CONCAT(id) AS ids, GROUP_CONCAT(DISTINCT source_id) AS source_ids
     FROM developments WHERE company_id = ? AND link IS NOT NULL AND link != ''
     GROUP BY link HAVING n > 1 ORDER BY n DESC LIMIT 20`,
  ).all(company.id);
  for (const row of dupRows) {
    report.duplicates.push({
      link: row.link, count: row.n,
      development_ids: String(row.ids).split(',').map(Number),
      source_ids: String(row.source_ids).split(',').map(Number),
    });
  }
  if (report.duplicates.length) {
    report.recommendations.push(`${report.duplicates.length} duplicate link(s) found across developments. Dedupe keeps the first copy; consider removing the extra source or tightening its feed.`);
  }

  if (report.dead.length === 0 && report.duplicates.length === 0 && report.declining_relevance.length === 0) {
    report.recommendations.push('All sources look healthy: no dead URLs, no duplicates, no declining relevance.');
  }

  db.prepare(
    `INSERT INTO scheduler_runs (company_id, kind, started_at, finished_at, status, detail_json)
     VALUES (?, 'audit', ?, ?, 'ok', ?)`,
  ).run(company.id, startedAt, nowIso(), JSON.stringify(report));
  return report;
}

export function latestAudit(db, companyId) {
  const row = db.prepare(
    `SELECT * FROM scheduler_runs WHERE kind = 'audit' AND company_id = ? ORDER BY id DESC LIMIT 1`,
  ).get(Number(companyId));
  if (!row) return null;
  return { ...row, detail: JSON.parse(row.detail_json || '{}') };
}
