// Competitors CRUD.
import { Router } from 'express';
import { db } from '../db.js';
import { asyncHandler, requireCompany } from '../lib/util.js';

export const router = Router();

router.get('/companies/:id/competitors', requireCompany(db), asyncHandler(async (req, res) => {
  res.json({ competitors: db.prepare('SELECT * FROM competitors WHERE company_id = ? ORDER BY id').all(req.company.id) });
}));

router.post('/companies/:id/competitors', requireCompany(db), asyncHandler(async (req, res) => {
  const { name, website, reason } = req.body || {};
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'name is required' });
  const info = db.prepare('INSERT INTO competitors (company_id, name, website, reason) VALUES (?, ?, ?, ?)')
    .run(req.company.id, String(name).trim(), website || null, reason || null);
  res.status(201).json({ competitor: db.prepare('SELECT * FROM competitors WHERE id = ?').get(info.lastInsertRowid) });
}));

router.put('/competitors/:id', asyncHandler(async (req, res) => {
  const row = db.prepare('SELECT * FROM competitors WHERE id = ?').get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'competitor not found' });
  const { name, website, reason } = req.body || {};
  db.prepare('UPDATE competitors SET name = ?, website = ?, reason = ? WHERE id = ?')
    .run(name ?? row.name, website ?? row.website, reason ?? row.reason, row.id);
  res.json({ competitor: db.prepare('SELECT * FROM competitors WHERE id = ?').get(row.id) });
}));

router.delete('/competitors/:id', asyncHandler(async (req, res) => {
  const row = db.prepare('SELECT * FROM competitors WHERE id = ?').get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'competitor not found' });
  db.prepare('DELETE FROM competitors WHERE id = ?').run(row.id);
  res.json({ ok: true, deleted: row.id });
}));

export default router;
