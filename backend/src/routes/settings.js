// Settings: per-company briefing/crawl/audit preferences.
import { Router } from 'express';
import { db, getSettings } from '../db.js';
import { asyncHandler, requireCompany } from '../lib/util.js';

export const router = Router();

router.get('/companies/:id/settings', requireCompany(db), asyncHandler(async (req, res) => {
  res.json({ settings: getSettings(db, req.company.id) });
}));

router.put('/companies/:id/settings', requireCompany(db), asyncHandler(async (req, res) => {
  const cur = getSettings(db, req.company.id);
  const { briefing_time, timezone, monitor_frequency_hours, refresh_frequency_hours, monthly_audit_day } = req.body || {};
  if (briefing_time && !/^\d{2}:\d{2}$/.test(briefing_time)) return res.status(400).json({ error: 'briefing_time must be HH:MM' });
  if (monthly_audit_day !== undefined && (Number(monthly_audit_day) < 1 || Number(monthly_audit_day) > 28)) {
    return res.status(400).json({ error: 'monthly_audit_day must be 1–28' });
  }
  db.prepare(
    `UPDATE settings SET briefing_time = ?, timezone = ?, monitor_frequency_hours = ?,
     refresh_frequency_hours = ?, monthly_audit_day = ? WHERE company_id = ?`,
  ).run(
    briefing_time ?? cur.briefing_time, timezone ?? cur.timezone,
    monitor_frequency_hours ?? cur.monitor_frequency_hours,
    refresh_frequency_hours ?? cur.refresh_frequency_hours,
    monthly_audit_day ?? cur.monthly_audit_day, req.company.id,
  );
  res.json({ settings: getSettings(db, req.company.id) });
}));

export default router;
