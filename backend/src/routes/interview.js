// Interview: get questions+answers, answer/skip, edit answers, transcript,
// regenerate (must stay exactly 10, types >=4 free-text, >=2 selection, >=1 ranking).
import { Router } from 'express';
import { db, nowIso, getCompany } from '../db.js';
import {
  generateQuestions, nextQuestion, followUpFor, extractTerms, transcriptToMarkdown,
} from '../lib/interview.js';
import { asyncHandler, requireCompany } from '../lib/util.js';

export const router = Router();

function loadInterview(companyId) {
  const questions = db.prepare(
    'SELECT * FROM interview_questions WHERE company_id = ? ORDER BY ord',
  ).all(companyId).map((q) => ({
    ...q,
    options: JSON.parse(q.options_json || '[]'),
    answer: null,
  }));
  const answers = db.prepare(
    `SELECT a.* FROM interview_answers a JOIN interview_questions q ON q.id = a.question_id
     WHERE q.company_id = ? ORDER BY a.id`,
  ).all(companyId);
  const byQ = new Map(answers.map((a) => [a.question_id, a]));
  for (const q of questions) {
    const a = byQ.get(q.id);
    if (a) q.answer = { id: a.id, answer: a.answer, skipped: !!a.skipped, answered_at: a.answered_at };
  }
  return { questions, answers };
}

router.get('/companies/:id/interview', requireCompany(db), asyncHandler(async (req, res) => {
  const { questions, answers } = loadInterview(req.company.id);
  const answered = answers.length;
  res.json({
    company_id: req.company.id,
    progress: { asked: questions.length, answered, total: 10 },
    questions,
    next: answered < 10 ? nextQuestion(req.company, questions.filter((q) => q.answer).map((q) => ({ ord: q.ord, answer: q.answer.answer || '' }))) : null,
  });
}));

router.post('/companies/:id/interview/answer', requireCompany(db), asyncHandler(async (req, res) => {
  const { question_id, answer, skipped } = req.body || {};
  const q = db.prepare('SELECT * FROM interview_questions WHERE id = ? AND company_id = ?').get(Number(question_id), req.company.id);
  if (!q) return res.status(404).json({ error: 'question not found for this company' });
  if (!skipped && (answer === undefined || answer === null || String(answer).trim() === '')) {
    return res.status(400).json({ error: 'answer is required (or skipped:true)' });
  }
  const existing = db.prepare('SELECT * FROM interview_answers WHERE question_id = ?').get(q.id);
  if (existing) {
    db.prepare('UPDATE interview_answers SET answer = ?, skipped = ?, answered_at = ? WHERE id = ?')
      .run(skipped ? null : String(answer), skipped ? 1 : 0, nowIso(), existing.id);
  } else {
    db.prepare('INSERT INTO interview_answers (question_id, answer, skipped, answered_at) VALUES (?, ?, ?, ?)')
      .run(q.id, skipped ? null : String(answer), skipped ? 1 : 0, nowIso());
  }
  const followUp = skipped ? null : followUpFor(q, String(answer || ''));
  // If all 10 are now answered, extract terms into the company context.
  const { answers } = loadInterview(req.company.id);
  let contextUpdated = null;
  if (answers.length >= 10) {
    const { questions } = loadInterview(req.company.id);
    const qaPairs = questions.map((qq) => ({ ord: qq.ord, answer: qq.answer?.answer || '' }));
    const terms = extractTerms(req.company, qaPairs);
    const ctx = { ...req.company.context };
    ctx.problem_keywords = [...new Set([...(ctx.problem_keywords || []), ...terms.problem_keywords])];
    if (terms.new_competitors_named.length) {
      ctx.competitors = [...new Set([...(ctx.competitors || []), ...terms.new_competitors_named])];
    }
    db.prepare('UPDATE companies SET context_json = ?, updated_at = ? WHERE id = ?')
      .run(JSON.stringify(ctx), nowIso(), req.company.id);
    contextUpdated = terms;
  }
  res.json({ ok: true, follow_up: followUp, context_updated: contextUpdated });
}));

router.put('/interview/answers/:id', asyncHandler(async (req, res) => {
  const row = db.prepare('SELECT * FROM interview_answers WHERE id = ?').get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'answer not found' });
  const { answer, skipped } = req.body || {};
  db.prepare('UPDATE interview_answers SET answer = ?, skipped = ?, answered_at = ? WHERE id = ?')
    .run(skipped ? null : (answer ?? row.answer), skipped ? 1 : 0, nowIso(), row.id);
  res.json({ answer: db.prepare('SELECT * FROM interview_answers WHERE id = ?').get(row.id) });
}));

router.get('/companies/:id/interview/transcript', requireCompany(db), asyncHandler(async (req, res) => {
  const { questions } = loadInterview(req.company.id);
  const qaPairs = questions.map((q) => ({
    ord: q.ord, text: q.text, qtype: q.qtype, topic: q.topic,
    answer: q.answer?.answer ?? null, skipped: !!q.answer?.skipped,
    follow_up: q.answer && !q.answer.skipped ? followUpFor(q, q.answer.answer || '') : null,
  }));
  if (req.query.format === 'md') {
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="interview-transcript-${req.company.key}.md"`);
    return res.send(transcriptToMarkdown(req.company, qaPairs));
  }
  res.json({ company_id: req.company.id, company_name: req.company.name, questions: qaPairs });
}));

router.post('/companies/:id/interview/generate', requireCompany(db), asyncHandler(async (req, res) => {
  const company = getCompany(db, req.company.id);
  const qs = generateQuestions(company);
  const counts = { 'free-text': 0, selection: 0, ranking: 0 };
  for (const q of qs) counts[q.qtype] += 1;
  if (qs.length !== 10 || counts['free-text'] < 4 || counts.selection < 2 || counts.ranking < 1) {
    return res.status(500).json({ error: 'generated question set failed the type/count contract', counts });
  }
  db.prepare('DELETE FROM interview_answers WHERE question_id IN (SELECT id FROM interview_questions WHERE company_id = ?)').run(company.id);
  db.prepare('DELETE FROM interview_questions WHERE company_id = ?').run(company.id);
  const insert = db.prepare(
    `INSERT INTO interview_questions (company_id, ord, text, qtype, topic, options_json) VALUES (?, ?, ?, ?, ?, ?)`,
  );
  for (const q of qs) insert.run(company.id, q.ord, q.text, q.qtype, q.topic, JSON.stringify(q.options || []));
  const { questions } = loadInterview(company.id);
  res.json({ questions, counts });
}));

export default router;
