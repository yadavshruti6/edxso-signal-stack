// Crawl: trigger company-wide or single-source crawls; run history.
import { Router } from 'express';
import { db } from '../db.js';
import { crawlCompany, crawlSource } from '../lib/crawler.js';
import { asyncHandler, requireCompany } from '../lib/util.js';

export const router = Router();

router.post('/companies/:id/crawl', requireCompany(db), asyncHandler(async (req, res) => {
  const results = await crawlCompany(db, req.company, { force: req.body?.force === true });
  const summary = {
    ok: results.filter((r) => r.status === 'ok').length,
    failed: results.filter((r) => r.status === 'failed').length,
    partial: results.filter((r) => r.status === 'partial').length,
    not_due: results.filter((r) => r.status === 'not-due').length,
    items_new: results.reduce((n, r) => n + (r.items_new || 0), 0),
  };
  res.json({ company_id: req.company.id, summary, results });
}));

router.post('/sources/:id/crawl', asyncHandler(async (req, res) => {
  const source = db.prepare('SELECT * FROM sources WHERE id = ?').get(Number(req.params.id));
  if (!source) return res.status(404).json({ error: 'source not found' });
  const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(source.company_id);
  const result = await crawlSource(db, source, company);
  res.json({ result });
}));

router.get('/companies/:id/crawl/history', requireCompany(db), asyncHandler(async (req, res) => {
  const rows = db.prepare(
    `SELECT r.*, s.name AS source_name FROM source_runs r
     JOIN sources s ON s.id = r.source_id
     WHERE s.company_id = ? ORDER BY r.id DESC LIMIT 100`,
  ).all(req.company.id);
  res.json({ history: rows });
}));

export default router;
