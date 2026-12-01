// Brief: generate, latest, history, export (JSON/Markdown), action tracking.
import { Router } from 'express';
import { db } from '../db.js';
import { generateBrief, renderBriefMarkdown } from '../lib/brief.js';
import { asyncHandler, requireCompany } from '../lib/util.js';

export const router = Router();

function withContent(row) {
  if (!row) return null;
  return { ...row, content: JSON.parse(row.content_json || '{}') };
}

router.post('/companies/:id/brief/generate', requireCompany(db), asyncHandler(async (req, res) => {
  const windowDays = Number(req.body?.window_days) || 7;
  const brief = generateBrief(db, req.company, { windowDays });
  res.status(201).json({ brief: withContent(brief) });
}));

router.get('/companies/:id/brief/latest', requireCompany(db), asyncHandler(async (req, res) => {
  const row = db.prepare('SELECT * FROM briefs WHERE company_id = ? ORDER BY id DESC LIMIT 1').get(req.company.id);
  if (!row) return res.status(404).json({ error: 'no brief generated yet for this company' });
  res.json({ brief: withContent(row) });
}));

router.get('/companies/:id/briefs', requireCompany(db), asyncHandler(async (req, res) => {
  const rows = db.prepare(
    'SELECT id, company_id, generated_at, monday_date, title FROM briefs WHERE company_id = ? ORDER BY id DESC',
  ).all(req.company.id);
  res.json({ briefs: rows });
}));

router.get('/briefs/:id', asyncHandler(async (req, res) => {
  const row = db.prepare('SELECT * FROM briefs WHERE id = ?').get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'brief not found' });
  if (req.query.format === 'md') {
    const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(row.company_id);
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="brief-${row.monday_date}-${company?.key || row.company_id}.md"`);
    return res.send(renderBriefMarkdown(company, row));
  }
  res.json({ brief: withContent(row) });
}));

// Toggle a recommended action's checkbox (section 8, action_idx).
router.post('/briefs/:id/actions/:actionIdx/toggle', asyncHandler(async (req, res) => {
  const row = db.prepare('SELECT * FROM briefs WHERE id = ?').get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'brief not found' });
  const content = JSON.parse(row.content_json || '{}');
  const section = (content.sections || []).find((s) => s.n === 8);
  if (!section) return res.status(404).json({ error: 'no actions section in this brief' });
  const idx = Number(req.params.actionIdx);
  const action = section.items?.[idx];
  if (!action) return res.status(404).json({ error: 'action not found' });
  action.done = !action.done;
  db.prepare('UPDATE briefs SET content_json = ? WHERE id = ?').run(JSON.stringify(content), row.id);
  res.json({ brief_id: row.id, action_idx: idx, done: action.done, action });
}));

export default router;
