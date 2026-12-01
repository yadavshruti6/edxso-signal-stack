// Companies: CRUD + dashboard + context-change reassessment.
import { Router } from 'express';
import { db, nowIso, slugifyKey, getCompany, getSettings } from '../db.js';
import { generateQuestions } from '../lib/interview.js';
import { discoverSources } from '../lib/discovery.js';
import { scoreRelevance, buildTerms } from '../lib/scoring.js';
import { asyncHandler, requireCompany, publicCompany } from '../lib/util.js';

export const router = Router();

function storeQuestions(company) {
  const qs = generateQuestions(company);
  const insert = db.prepare(
    `INSERT INTO interview_questions (company_id, ord, text, qtype, topic, options_json) VALUES (?, ?, ?, ?, ?, ?)`,
  );
  for (const q of qs) insert.run(company.id, q.ord, q.text, q.qtype, q.topic, JSON.stringify(q.options || []));
  return qs;
}

router.get('/companies', asyncHandler(async (req, res) => {
  const rows = db.prepare('SELECT * FROM companies ORDER BY id').all();
  res.json({ companies: rows.map(publicCompany) });
}));

router.post('/companies', asyncHandler(async (req, res) => {
  const { name, website, industry, description, context } = req.body || {};
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'name is required' });
  const key = slugifyKey(name);
  const existing = db.prepare('SELECT id FROM companies WHERE key = ?').get(key);
  if (existing) return res.status(409).json({ error: 'a company with this name already exists', id: existing.id });
  const now = nowIso();
  const info = db.prepare(
    `INSERT INTO companies (key, name, website, industry, description, context_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(key, String(name).trim(), website || null, industry || null, description || null,
    JSON.stringify(context || {}), now, now);
  const company = getCompany(db, info.lastInsertRowid);
  getSettings(db, company.id); // create default settings row
  const questions = storeQuestions(company);
  res.status(201).json({ company: publicCompany(company), interview_questions: questions });
}));

router.get('/companies/:id', requireCompany(db), asyncHandler(async (req, res) => {
  res.json({ company: publicCompany(req.company) });
}));

router.put('/companies/:id', requireCompany(db), asyncHandler(async (req, res) => {
  const { name, website, industry, description, context } = req.body || {};
  const c = req.company;
  db.prepare(
    `UPDATE companies SET name = ?, website = ?, industry = ?, description = ?, context_json = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    name ?? c.name, website ?? c.website, industry ?? c.industry, description ?? c.description,
    JSON.stringify(context ?? c.context), nowIso(), c.id,
  );
  res.json({ company: publicCompany(getCompany(db, c.id)) });
}));

router.delete('/companies/:id', requireCompany(db), asyncHandler(async (req, res) => {
  db.prepare('DELETE FROM companies WHERE id = ?').run(req.company.id);
  res.json({ ok: true, deleted: req.company.id });
}));

router.get('/companies/:id/dashboard', requireCompany(db), asyncHandler(async (req, res) => {
  const id = req.company.id;
  const counts = {
    facts: db.prepare('SELECT COUNT(*) AS n FROM facts WHERE company_id = ?').get(id).n,
    competitors: db.prepare('SELECT COUNT(*) AS n FROM competitors WHERE company_id = ?').get(id).n,
    sources: db.prepare('SELECT COUNT(*) AS n FROM sources WHERE company_id = ?').get(id).n,
    active_sources: db.prepare(`SELECT COUNT(*) AS n FROM sources WHERE company_id = ? AND status = 'active'`).get(id).n,
    developments: db.prepare('SELECT COUNT(*) AS n FROM developments WHERE company_id = ?').get(id).n,
    opportunities: db.prepare(`SELECT COUNT(*) AS n FROM developments WHERE company_id = ? AND dtype = 'opportunity'`).get(id).n,
    threats: db.prepare(`SELECT COUNT(*) AS n FROM developments WHERE company_id = ? AND dtype = 'threat'`).get(id).n,
    briefs: db.prepare('SELECT COUNT(*) AS n FROM briefs WHERE company_id = ?').get(id).n,
    interview_answered: db.prepare(
      `SELECT COUNT(*) AS n FROM interview_answers a JOIN interview_questions q ON q.id = a.question_id WHERE q.company_id = ?`,
    ).get(id).n,
  };
  // Sources per category (the Dashboard "Sources" KPI shows this breakdown, so
  // the numbers must count sources, not developments — they add up to counts.sources).
  const byCategory = db.prepare(
    `SELECT category, COUNT(*) AS n FROM sources WHERE company_id = ? GROUP BY category`,
  ).all(id);
  const top5 = db.prepare(
    `SELECT id, title, link, priority, dtype, category, published_at, fetched_at FROM developments
     WHERE company_id = ? ORDER BY priority DESC LIMIT 5`,
  ).all(id);
  const sourceHealth = db.prepare(
    `SELECT s.id, s.name, s.status, r.started_at AS last_run_at, r.status AS last_run_status
     FROM sources s LEFT JOIN source_runs r ON r.id = (SELECT id FROM source_runs WHERE source_id = s.id ORDER BY id DESC LIMIT 1)
     WHERE s.company_id = ? ORDER BY s.id`,
  ).all(id);
  const lastCrawl = db.prepare(
    `SELECT * FROM source_runs WHERE source_id IN (SELECT id FROM sources WHERE company_id = ?) ORDER BY id DESC LIMIT 1`,
  ).get(id);
  const lastBrief = db.prepare(
    `SELECT id, generated_at, monday_date, title FROM briefs WHERE company_id = ? ORDER BY id DESC LIMIT 1`,
  ).get(id);
  res.json({ company: publicCompany(req.company), counts, by_category: byCategory, top5, source_health: sourceHealth, last_crawl: lastCrawl || null, last_brief: lastBrief || null });
}));

// Context-change reassessment (BUILD_SPEC §context-change).
router.post('/companies/:id/context', requireCompany(db), asyncHandler(async (req, res) => {
  const { newContext } = req.body || {};
  if (!newContext || typeof newContext !== 'object') {
    return res.status(400).json({ error: 'newContext object is required' });
  }
  const c = req.company;
  const before = c.context;
  const after = { ...before, ...newContext };
  if (req.body.description) {
    db.prepare('UPDATE companies SET description = ?, context_json = ?, updated_at = ? WHERE id = ?')
      .run(req.body.description, JSON.stringify(after), nowIso(), c.id);
  } else {
    db.prepare('UPDATE companies SET context_json = ?, updated_at = ? WHERE id = ?')
      .run(JSON.stringify(after), nowIso(), c.id);
  }
  const updated = getCompany(db, c.id);
  // Recompute each source's relevance against the new context (keyword overlap).
  const terms = buildTerms(updated);
  const sources = db.prepare('SELECT * FROM sources WHERE company_id = ?').all(c.id);
  const reassessed = sources.map((s) => {
    const relevance = scoreRelevance({ title: `${s.name} ${s.reason || ''}`, snippet: s.url || '' }, terms);
    return { source_id: s.id, name: s.name, relevance, below_threshold: relevance < 40 };
  });
  const dropped = reassessed.filter((r) => r.below_threshold);
  // Run discovery for new sources under the new context.
  const competitors = db.prepare('SELECT * FROM competitors WHERE company_id = ?').all(c.id);
  const discovery = await discoverSources(updated, competitors);
  const reassessment = { dropped_below_threshold: dropped, reassessed_sources: reassessed, new_sources_proposed: discovery.proposed };
  db.prepare(
    `INSERT INTO context_changes (company_id, changed_at, before_json, after_json, reassessment_json)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(c.id, nowIso(), JSON.stringify(before), JSON.stringify(after), JSON.stringify(reassessment));
  res.json({
    company: publicCompany(updated),
    what_changed: {
      before, after,
      dropped_sources: dropped,
      new_sources_proposed: discovery.proposed,
    },
    reassessment,
  });
}));

export default router;
