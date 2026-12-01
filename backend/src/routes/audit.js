// Audit: run the monthly source-health audit, fetch the latest report.
import { Router } from 'express';
import { db } from '../db.js';
import { runAudit, latestAudit } from '../lib/audit.js';
import { asyncHandler, requireCompany } from '../lib/util.js';

export const router = Router();

router.post('/companies/:id/audit/run', requireCompany(db), asyncHandler(async (req, res) => {
  const report = await runAudit(db, req.company);
  res.json({ report });
}));

router.get('/companies/:id/audit/latest', requireCompany(db), asyncHandler(async (req, res) => {
  const audit = latestAudit(db, req.company.id);
  if (!audit) return res.status(404).json({ error: 'no audit has run yet for this company' });
  res.json({ audit });
}));

export default router;
