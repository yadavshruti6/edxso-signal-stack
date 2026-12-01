// Research facts: list/add/edit/delete + homepage re-fetch proposing facts.
import { Router } from 'express';
import { db, nowIso } from '../db.js';
import { fetchWithTimeout } from '../lib/crawler.js';
import { asyncHandler, requireCompany } from '../lib/util.js';

export const router = Router();

router.get('/companies/:id/facts', requireCompany(db), asyncHandler(async (req, res) => {
  const rows = db.prepare('SELECT * FROM facts WHERE company_id = ? ORDER BY id').all(req.company.id);
  res.json({ facts: rows });
}));

router.post('/companies/:id/facts', requireCompany(db), asyncHandler(async (req, res) => {
  const { fact, source_url, status } = req.body || {};
  if (!fact || !String(fact).trim()) return res.status(400).json({ error: 'fact is required' });
  if (status && !['verified', 'assumed'].includes(status)) return res.status(400).json({ error: 'status must be verified|assumed' });
  const info = db.prepare(
    `INSERT INTO facts (company_id, fact, source_url, status, accessed_at) VALUES (?, ?, ?, ?, ?)`,
  ).run(req.company.id, String(fact).trim(), source_url || null, status || 'verified', nowIso());
  res.status(201).json({ fact: db.prepare('SELECT * FROM facts WHERE id = ?').get(info.lastInsertRowid) });
}));

router.put('/facts/:id', asyncHandler(async (req, res) => {
  const row = db.prepare('SELECT * FROM facts WHERE id = ?').get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'fact not found' });
  const { fact, source_url, status } = req.body || {};
  if (status && !['verified', 'assumed'].includes(status)) return res.status(400).json({ error: 'status must be verified|assumed' });
  db.prepare('UPDATE facts SET fact = ?, source_url = ?, status = ? WHERE id = ?')
    .run(fact ?? row.fact, source_url ?? row.source_url, status ?? row.status, row.id);
  res.json({ fact: db.prepare('SELECT * FROM facts WHERE id = ?').get(row.id) });
}));

router.delete('/facts/:id', asyncHandler(async (req, res) => {
  const row = db.prepare('SELECT * FROM facts WHERE id = ?').get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'fact not found' });
  db.prepare('DELETE FROM facts WHERE id = ?').run(row.id);
  res.json({ ok: true, deleted: row.id });
}));

// Re-fetch the homepage and propose facts (title + meta description). The user
// confirms by POSTing the chosen ones to /facts — nothing is auto-stored.
router.post('/companies/:id/research', requireCompany(db), asyncHandler(async (req, res) => {
  const c = req.company;
  if (!c.website) return res.status(400).json({ error: 'company has no website to research' });
  let proposed = [];
  let error = null;
  try {
    const response = await fetchWithTimeout(c.website, 10000);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const html = await response.text();
    const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.trim() || '';
    const desc = /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i.exec(html)?.[1] || '';
    if (title) proposed.push({ fact: `Homepage title: ${title}`, source_url: c.website, status: 'verified' });
    if (desc) proposed.push({ fact: `Homepage description: ${desc}`, source_url: c.website, status: 'verified' });
    const h1s = [...html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/gi)]
      .map((m) => m[1].replace(/<[^>]+>/g, '').trim()).filter(Boolean).slice(0, 3);
    for (const h1 of h1s) proposed.push({ fact: `Homepage heading: ${h1}`, source_url: c.website, status: 'verified' });
  } catch (e) {
    error = e?.message || String(e);
  }
  res.json({ proposed_facts: proposed, error, note: 'Proposed facts are not stored until you confirm them via POST /facts.' });
}));

export default router;
