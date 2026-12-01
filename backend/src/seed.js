// Signal Stack — seed loader.
// Reads ../seed/research.json (written by the research agent: verified facts,
// competitors, sources, interview answers for MeetUniversity, Apple, Zerodha).
// Idempotent: companies are matched by `key`, facts/competitors/sources are
// re-inserted only when an identical row does not already exist.
// If the file is absent, this logs a warning and seeds nothing — research data
// is NEVER invented here.
//
// Expected research.json shape (as written by the research agent):
// {
//   "companies": [
//     {
//       "key": "meetuniversity", "name": "MeetUniversity",
//       "website": "https://www.meetuniversity.com", "industry": "EdTech",
//       "description": "...",
//       "products": [...], "segments": [...],
//       "verifiedFacts": [{ "fact": "...", "source": "...", "accessed": "..." }],
//       "assumptions": [{ "assumption": "...", "basis": "..." }],
//       "competitors": [{ "name": "...", "website": "...", "reason": "..." }],
//       "sources": [{ "name": "...", "type": "rss", "category": "market",
//                     "url": "...", "reason": "...", "intervalHours": 24 }],
//       "interviewAnswers": [{ "topic": 1, "answer": "...", "basis": "verified" }]
//     }
//   ]
// }
// (Legacy `facts` / `interview_answers` / `stype` / `interval_hours` / `context`
// shapes are still accepted as fallbacks.)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, nowIso, slugifyKey, getCompany, getSettings } from './db.js';
import { generateQuestions, extractTerms } from './lib/interview.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_SEED_FILE = path.join(__dirname, '..', '..', 'seed', 'research.json');

const SEED_STOPWORDS = new Set(('a an the and or of to in on for with that this is are was were be been by at as from into over under it its we our you your they their he she his her not no do does did will would can could should may might about over under more most other some any all each when where which who whom how what why than then there here out up down off'.split(' ')));

/** Derive generic industry keywords from the industry + description text (no per-company literals). */
export function deriveIndustryKeywords(industry, description) {
  const phrases = String(industry || '').split(/[/,&;]| and /i).map((s) => s.trim().toLowerCase()).filter((s) => s.length >= 4);
  const words = `${industry || ''} ${description || ''}`.toLowerCase().replace(/[^a-z\s-]/g, ' ').split(/[\s-]+/)
    .filter((w) => w.length >= 6 && !SEED_STOPWORDS.has(w));
  const freq = new Map();
  for (const w of words) freq.set(w, (freq.get(w) || 0) + 1);
  const top = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([w]) => w);
  return [...new Set([...phrases, ...top])].slice(0, 12);
}

/** Build context_json from the research record (data-driven; nothing hard-coded per company). */
function buildSeedContext(c) {
  return {
    products: Array.isArray(c.products) ? c.products : [],
    segments: Array.isArray(c.segments) ? c.segments : [],
    competitors: (c.competitors || []).map((x) => x.name).filter(Boolean),
    industry_keywords: deriveIndustryKeywords(c.industry, c.description),
    ...(c.context || {}),
  };
}

export function loadSeed(database, seedFile = DEFAULT_SEED_FILE) {
  if (!fs.existsSync(seedFile)) {
    console.warn(`[seed] ${seedFile} not found — skipping seed (no research data invented).`);
    return { seeded: false, reason: 'seed file not found', companies: [] };
  }
  let data;
  try {
    data = JSON.parse(fs.readFileSync(seedFile, 'utf-8'));
  } catch (e) {
    console.warn(`[seed] could not parse ${seedFile}: ${e.message}`);
    return { seeded: false, reason: `parse error: ${e.message}`, companies: [] };
  }
  const companies = Array.isArray(data.companies) ? data.companies : (data.name ? [data] : []);
  const summary = [];
  for (const c of companies) {
    if (!c.name) continue;
    const key = c.key || slugifyKey(c.name);
    const seedCtx = buildSeedContext(c);
    let company = database.prepare('SELECT * FROM companies WHERE key = ?').get(key);
    if (!company) {
      const now = nowIso();
      const info = database.prepare(
        `INSERT INTO companies (key, name, website, industry, description, context_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(key, c.name, c.website || null, c.industry || null, c.description || null,
        JSON.stringify(seedCtx), now, now);
      company = getCompany(database, info.lastInsertRowid);
      getSettings(database, company.id);
      // Generate the 10 interview questions for the seeded company.
      const qs = generateQuestions(company);
      const insertQ = database.prepare(
        `INSERT INTO interview_questions (company_id, ord, text, qtype, topic, options_json) VALUES (?, ?, ?, ?, ?, ?)`,
      );
      for (const q of qs) insertQ.run(company.id, q.ord, q.text, q.qtype, q.topic, JSON.stringify(q.options || []));
    } else {
      // Merge research-derived context into the existing company (keeps any terms
      // already extracted from interview answers).
      database.prepare('UPDATE companies SET context_json = ?, updated_at = ? WHERE id = ?')
        .run(JSON.stringify({ ...seedCtx, ...company.context }), nowIso(), company.id);
      company = getCompany(database, company.id);
    }

    // Facts: research.json stores them as verifiedFacts + assumptions.
    const seedFacts = [
      ...(c.verifiedFacts || []).map((f) => ({ fact: f.fact, source_url: f.source || null, status: 'verified', accessed_at: f.accessed || null })),
      ...(c.assumptions || []).map((a) => ({ fact: a.assumption, source_url: a.basis || null, status: 'assumed', accessed_at: null })),
      ...(c.facts || []).map((f) => ({ fact: f.fact, source_url: f.source_url || null, status: f.status === 'assumed' ? 'assumed' : 'verified', accessed_at: f.accessed_at || null })),
    ];
    let facts = 0;
    for (const f of seedFacts) {
      if (!f.fact) continue;
      const exists = database.prepare('SELECT id FROM facts WHERE company_id = ? AND fact = ?').get(company.id, f.fact);
      if (exists) continue;
      database.prepare('INSERT INTO facts (company_id, fact, source_url, status, accessed_at) VALUES (?, ?, ?, ?, ?)')
        .run(company.id, f.fact, f.source_url || null, f.status === 'assumed' ? 'assumed' : 'verified', f.accessed_at || nowIso());
      facts += 1;
    }
    let competitors = 0;
    for (const comp of c.competitors || []) {
      if (!comp.name) continue;
      const exists = database.prepare('SELECT id FROM competitors WHERE company_id = ? AND name = ?').get(company.id, comp.name);
      if (exists) continue;
      database.prepare('INSERT INTO competitors (company_id, name, website, reason) VALUES (?, ?, ?, ?)')
        .run(company.id, comp.name, comp.website || null, comp.reason || null);
      competitors += 1;
    }
    let sources = 0;
    for (const s of c.sources || []) {
      if (!s.name || !s.url) continue;
      const exists = database.prepare('SELECT id FROM sources WHERE company_id = ? AND url = ?').get(company.id, s.url);
      if (exists) continue;
      database.prepare(
        `INSERT INTO sources (company_id, name, stype, category, url, reason, interval_hours, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
      ).run(company.id, s.name, s.type || s.stype || 'rss', s.category || 'market', s.url,
        s.reason || null, Number(s.intervalHours ?? s.interval_hours) || 24, nowIso());
      sources += 1;
    }
    if (c.settings) {
      const cur = getSettings(database, company.id);
      database.prepare(
        `UPDATE settings SET briefing_time = ?, timezone = ?, monitor_frequency_hours = ?,
         refresh_frequency_hours = ?, monthly_audit_day = ? WHERE company_id = ?`,
      ).run(
        c.settings.briefing_time ?? cur.briefing_time,
        c.settings.timezone ?? cur.timezone,
        c.settings.monitor_frequency_hours ?? cur.monitor_frequency_hours,
        c.settings.refresh_frequency_hours ?? cur.refresh_frequency_hours,
        c.settings.monthly_audit_day ?? cur.monthly_audit_day, company.id);
    }
    // Optional pre-recorded interview answers (verified research only).
    // research.json stores them as interviewAnswers with `topic` = question ord.
    const seedAnswers = [
      ...(c.interviewAnswers || []).map((a) => ({ ord: a.topic ?? a.ord, answer: a.answer })),
      ...(c.interview_answers || []),
    ];
    let answers = 0;
    for (const a of seedAnswers) {
      const q = database.prepare('SELECT id FROM interview_questions WHERE company_id = ? AND ord = ?').get(company.id, a.ord);
      if (!q || !a.answer) continue;
      const exists = database.prepare('SELECT id FROM interview_answers WHERE question_id = ?').get(q.id);
      if (exists) continue;
      database.prepare('INSERT INTO interview_answers (question_id, answer, skipped, answered_at) VALUES (?, ?, 0, ?)')
        .run(q.id, String(a.answer), nowIso());
      answers += 1;
    }
    // If all 10 questions are now answered, extract terms into the company context
    // (same logic the interview route runs when the last answer lands).
    const qaPairs = database.prepare(
      `SELECT q.ord, q.text, q.qtype, q.topic, a.answer, a.skipped
       FROM interview_questions q LEFT JOIN interview_answers a ON a.question_id = q.id
       WHERE q.company_id = ? ORDER BY q.ord`,
    ).all(company.id);
    const answeredCount = qaPairs.filter((p) => p.answer != null && !p.skipped).length;
    if (answeredCount >= 10) {
      const terms = extractTerms(company, qaPairs);
      const merged = { ...company.context, problem_keywords: terms.problem_keywords, competitors_mentioned: terms.competitors_mentioned, new_competitors_named: terms.new_competitors_named };
      database.prepare('UPDATE companies SET context_json = ?, updated_at = ? WHERE id = ?')
        .run(JSON.stringify(merged), nowIso(), company.id);
      company = getCompany(database, company.id);
    }
    summary.push({ key, name: company.name, id: company.id, facts, competitors, sources, answers });
    console.log(`[seed] ${company.name}: +${facts} facts, +${competitors} competitors, +${sources} sources, +${answers} answers`);
  }
  return { seeded: true, companies: summary };
}

// CLI: `node src/seed.js`
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = loadSeed(db, process.argv[2] || DEFAULT_SEED_FILE);
  console.log(JSON.stringify(result, null, 2));
}
