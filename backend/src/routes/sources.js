// Sources: CRUD + discovery + approve/pause + run history + duplicates.
import { Router } from 'express';
import { db, nowIso } from '../db.js';
import { discoverSources } from '../lib/discovery.js';
import { normalizeUrl } from '../lib/crawler.js';
import { asyncHandler, requireCompany } from '../lib/util.js';

export const router = Router();

const STYPES = ['rss', 'news-search', 'website', 'internal'];
const CATEGORIES = ['customer', 'competitor', 'market', 'internal'];
const STATUSES = ['active', 'paused', 'dead', 'proposed'];

router.get('/companies/:id/sources', requireCompany(db), asyncHandler(async (req, res) => {
  // Include the latest run per source: the Sources page shows "Last check" from
  // last_run_at, and the sources table itself has no such column — the run
  // history lives in source_runs. Same LEFT JOIN pattern as the dashboard's
  // source_health query.
  const rows = db.prepare(
    `SELECT s.*, r.started_at AS last_run_at, r.status AS last_run_status
     FROM sources s LEFT JOIN source_runs r ON r.id = (SELECT id FROM source_runs WHERE source_id = s.id ORDER BY id DESC LIMIT 1)
     WHERE s.company_id = ? ORDER BY s.id`,
  ).all(req.company.id);
  res.json({ sources: rows });
}));

router.post('/companies/:id/sources', requireCompany(db), asyncHandler(async (req, res) => {
  const { name, stype, category, url, reason, interval_hours } = req.body || {};
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'name is required' });
  if (!STYPES.includes(stype)) return res.status(400).json({ error: `stype must be one of ${STYPES.join(', ')}` });
  if (!CATEGORIES.includes(category)) return res.status(400).json({ error: `category must be one of ${CATEGORIES.join(', ')}` });
  if (stype !== 'internal' && !url) return res.status(400).json({ error: 'url is required for non-internal sources' });
  const info = db.prepare(
    `INSERT INTO sources (company_id, name, stype, category, url, reason, interval_hours, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
  ).run(req.company.id, String(name).trim(), stype, category, url ? normalizeUrl(url) : null,
    reason || null, Number(interval_hours) || 24, nowIso());
  res.status(201).json({ source: db.prepare('SELECT * FROM sources WHERE id = ?').get(info.lastInsertRowid) });
}));

router.put('/sources/:id', asyncHandler(async (req, res) => {
  const row = db.prepare('SELECT * FROM sources WHERE id = ?').get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'source not found' });
  const { name, stype, category, url, reason, interval_hours, status } = req.body || {};
  if (stype && !STYPES.includes(stype)) return res.status(400).json({ error: `stype must be one of ${STYPES.join(', ')}` });
  if (category && !CATEGORIES.includes(category)) return res.status(400).json({ error: `category must be one of ${CATEGORIES.join(', ')}` });
  if (status && !STATUSES.includes(status)) return res.status(400).json({ error: `status must be one of ${STATUSES.join(', ')}` });
  db.prepare(
    `UPDATE sources SET name = ?, stype = ?, category = ?, url = ?, reason = ?, interval_hours = ?, status = ? WHERE id = ?`,
  ).run(name ?? row.name, stype ?? row.stype, category ?? row.category,
    url !== undefined ? (url ? normalizeUrl(url) : null) : row.url,
    reason ?? row.reason, interval_hours ?? row.interval_hours, status ?? row.status, row.id);
  res.json({ source: db.prepare('SELECT * FROM sources WHERE id = ?').get(row.id) });
}));

router.delete('/sources/:id', asyncHandler(async (req, res) => {
  const row = db.prepare('SELECT * FROM sources WHERE id = ?').get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'source not found' });
  db.prepare('DELETE FROM sources WHERE id = ?').run(row.id);
  res.json({ ok: true, deleted: row.id });
}));

// Run the discovery engine; proposed sources are stored as status 'proposed'.
router.post('/companies/:id/sources/discover', requireCompany(db), asyncHandler(async (req, res) => {
  const competitors = db.prepare('SELECT * FROM competitors WHERE company_id = ?').all(req.company.id);
  const { homepage, proposed } = await discoverSources(req.company, competitors);
  const insert = db.prepare(
    `INSERT INTO sources (company_id, name, stype, category, url, reason, interval_hours, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'proposed', ?)`,
  );
  const stored = [];
  for (const p of proposed) {
    const existing = db.prepare('SELECT id FROM sources WHERE company_id = ? AND url = ?').get(req.company.id, p.url);
    if (existing) { stored.push({ ...p, id: existing.id, already_exists: true }); continue; }
    const info = insert.run(req.company.id, p.name, p.stype, p.category, p.url, p.reason, p.interval_hours || 24, nowIso());
    stored.push({ ...p, id: info.lastInsertRowid });
  }
  res.json({ homepage, proposed: stored });
}));

router.post('/sources/:id/approve', asyncHandler(async (req, res) => {
  const row = db.prepare('SELECT * FROM sources WHERE id = ?').get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'source not found' });
  db.prepare(`UPDATE sources SET status = 'active' WHERE id = ?`).run(row.id);
  res.json({ source: db.prepare('SELECT * FROM sources WHERE id = ?').get(row.id) });
}));

router.post('/sources/:id/pause', asyncHandler(async (req, res) => {
  const row = db.prepare('SELECT * FROM sources WHERE id = ?').get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'source not found' });
  db.prepare(`UPDATE sources SET status = 'paused' WHERE id = ?`).run(row.id);
  res.json({ source: db.prepare('SELECT * FROM sources WHERE id = ?').get(row.id) });
}));

router.get('/sources/:id/history', asyncHandler(async (req, res) => {
  const row = db.prepare('SELECT * FROM sources WHERE id = ?').get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'source not found' });
  const runs = db.prepare('SELECT * FROM source_runs WHERE source_id = ? ORDER BY id DESC LIMIT 50').all(row.id);
  res.json({ source: row, runs });
}));

router.get('/companies/:id/sources/duplicates', requireCompany(db), asyncHandler(async (req, res) => {
  const rows = db.prepare(
    `SELECT link, COUNT(*) AS n, GROUP_CONCAT(id) AS ids, GROUP_CONCAT(DISTINCT source_id) AS source_ids
     FROM developments WHERE company_id = ? AND link IS NOT NULL AND link != ''
     GROUP BY link HAVING n > 1 ORDER BY n DESC`,
  ).all(req.company.id);
  res.json({ duplicates: rows.map((r) => ({ ...r, development_ids: String(r.ids).split(',').map(Number), source_ids: String(r.source_ids).split(',').map(Number) })) });
}));

export default router;
