// Uploads: multipart CSV/TXT/PDF/XLSX -> internal developments (user-provided).
import { Router } from 'express';
import multer from 'multer';
import { createHash } from 'node:crypto';
import { db, nowIso } from '../db.js';
import { parseUpload, SUPPORTED_EXTENSIONS, extOf } from '../lib/uploads.js';
import { scoreDevelopment } from '../lib/scoring.js';
import { asyncHandler, requireCompany } from '../lib/util.js';

export const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

router.post('/companies/:id/uploads', requireCompany(db), upload.single('file'), asyncHandler(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'multipart file field "file" is required' });
  const ext = extOf(req.file.originalname);
  if (!SUPPORTED_EXTENSIONS.includes(ext)) {
    return res.status(400).json({ error: `unsupported file type "${ext}". Supported: ${SUPPORTED_EXTENSIONS.join(', ')}` });
  }
  let records;
  try {
    records = await parseUpload(req.file.buffer, req.file.originalname);
  } catch (e) {
    return res.status(400).json({ error: `could not parse upload: ${e?.message || e}` });
  }
  // Internal source row for this upload (labelled user-provided).
  const srcInfo = db.prepare(
    `INSERT INTO sources (company_id, name, stype, category, url, reason, interval_hours, status, created_at)
     VALUES (?, ?, 'internal', 'internal', NULL, 'User-provided internal upload', 0, 'active', ?)`,
  ).run(req.company.id, `Internal upload — ${req.file.originalname}`, nowIso());
  const sourceId = srcInfo.lastInsertRowid;
  const source = db.prepare('SELECT * FROM sources WHERE id = ?').get(sourceId);
  let inserted = 0;
  let duplicates = 0;
  const now = new Date();
  for (const rec of records) {
    const hash = createHash('sha256').update(`internal|${req.company.id}|${rec.title.toLowerCase().trim()}`).digest('hex');
    const exists = db.prepare('SELECT id FROM developments WHERE hash = ?').get(hash);
    if (exists) { duplicates += 1; continue; }
    const scored = scoreDevelopment(
      { title: rec.title, snippet: rec.snippet, published_at: rec.published_at },
      req.company, source, now,
    );
    db.prepare(
      `INSERT INTO developments
        (company_id, source_id, title, link, snippet, published_at, fetched_at, category,
         dtype, relevance, impact, urgency, priority, credibility, evidence_strength,
         why_it_matters, business_area, suggested_action, status, hash)
       VALUES (?, ?, ?, NULL, ?, ?, ?, 'internal', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      req.company.id, sourceId, rec.title, rec.snippet || '', rec.published_at || null, nowIso(),
      scored.dtype, scored.relevance, scored.impact, scored.urgency, scored.priority,
      scored.credibility, scored.evidence_strength, scored.why_it_matters,
      scored.business_area, scored.suggested_action, rec.status, hash,
    );
    inserted += 1;
  }
  const upInfo = db.prepare(
    `INSERT INTO internal_uploads (company_id, filename, kind, records_json, uploaded_at) VALUES (?, ?, ?, ?, ?)`,
  ).run(req.company.id, req.file.originalname, ext, JSON.stringify(records), nowIso());
  res.status(201).json({
    upload: db.prepare('SELECT * FROM internal_uploads WHERE id = ?').get(upInfo.lastInsertRowid),
    records_parsed: records.length, developments_created: inserted, duplicates_skipped: duplicates,
    note: 'Internal developments are labelled user-provided; status is "interpretation" unless a record explicitly stated verified.',
  });
}));

router.get('/companies/:id/uploads', requireCompany(db), asyncHandler(async (req, res) => {
  const rows = db.prepare('SELECT * FROM internal_uploads WHERE company_id = ? ORDER BY id DESC').all(req.company.id);
  res.json({ uploads: rows.map((r) => ({ ...r, records: JSON.parse(r.records_json || '[]') })) });
}));

export default router;
