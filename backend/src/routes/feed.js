// Feed: developments with filters, paged, sorted by priority desc.
import { Router } from 'express';
import { db } from '../db.js';
import { asyncHandler, requireCompany, parsePagination } from '../lib/util.js';

export const router = Router();

router.get('/companies/:id/developments', requireCompany(db), asyncHandler(async (req, res) => {
  const { category, competitor, from, to, min_relevance, min_impact, status, q } = req.query;
  const { page, limit, offset } = parsePagination(req);
  const where = ['d.company_id = ?'];
  const params = [req.company.id];
  if (category) { where.push('d.category = ?'); params.push(category); }
  if (competitor) { where.push('d.competitor = ?'); params.push(competitor); }
  if (status) { where.push('d.status = ?'); params.push(status); }
  if (from) { where.push('d.published_at >= ?'); params.push(from); }
  if (to) { where.push('d.published_at <= ?'); params.push(to); }
  if (min_relevance) { where.push('d.relevance >= ?'); params.push(Number(min_relevance)); }
  if (min_impact) { where.push('d.impact >= ?'); params.push(Number(min_impact)); }
  if (q) { where.push('(d.title LIKE ? OR d.snippet LIKE ?)'); params.push(`%${q}%`, `%${q}%`); }
  const sql = `SELECT d.*, s.name AS source_name FROM developments d
    LEFT JOIN sources s ON s.id = d.source_id
    WHERE ${where.join(' AND ')} ORDER BY d.priority DESC, d.fetched_at DESC LIMIT ? OFFSET ?`;
  const total = db.prepare(
    `SELECT COUNT(*) AS n FROM developments d WHERE ${where.join(' AND ')}`,
  ).get(...params).n;
  const rows = db.prepare(sql).all(...params, limit, offset);
  res.json({ page, limit, total, developments: rows });
}));

router.get('/developments/:id', asyncHandler(async (req, res) => {
  const row = db.prepare(
    `SELECT d.*, s.name AS source_name FROM developments d LEFT JOIN sources s ON s.id = d.source_id WHERE d.id = ?`,
  ).get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'development not found' });
  res.json({ development: row });
}));

export default router;
