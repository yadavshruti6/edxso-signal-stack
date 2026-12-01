// Scheduler: status (next runs + recent runs incl. failures), manual triggers, run log.
import { Router } from 'express';
import { db, nowIso, getCompany, getSettings } from '../db.js';
import { crawlCompany } from '../lib/crawler.js';
import { generateBrief } from '../lib/brief.js';
import { runAudit } from '../lib/audit.js';
import { asyncHandler } from '../lib/util.js';

export const router = Router();

export function nextMondayAt(time, timezone) {
  // Next Monday at `time` (HH:MM) in the given timezone — computed via Intl.
  const [hh, mm] = String(time || '08:00').split(':').map(Number);
  const now = new Date();
  // Find the next Monday in the target tz by scanning forward day by day.
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  for (let add = 0; add < 8; add += 1) {
    const cand = new Date(now.getTime() + add * 24 * 3600 * 1000);
    const parts = Object.fromEntries(fmt.formatToParts(cand).map((p) => [p.type, p.value]));
    if (parts.weekday === 'Mon') {
      const target = new Date(`${parts.year}-${parts.month}-${parts.day}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00`);
      // Convert the tz wall-time back to UTC approximately via offset difference.
      const tzNow = new Date(new Date().toLocaleString('en-US', { timeZone: timezone }));
      const offsetMs = Date.now() - tzNow.getTime();
      const utc = new Date(target.getTime() + offsetMs);
      if (utc.getTime() > now.getTime() || add > 0) return utc.toISOString();
    }
  }
  return null;
}

export async function runJob(db, kind, companyId) {
  const startedAt = nowIso();
  const detail = { kind, company_id: companyId ?? null };
  try {
    if (kind === 'crawl') {
      const companies = companyId
        ? [getCompany(db, companyId)].filter(Boolean)
        : db.prepare('SELECT * FROM companies ORDER BY id').all();
      const perCompany = [];
      for (const c of companies) {
        const results = await crawlCompany(db, c, { force: true });
        perCompany.push({ company_id: c.id, results });
      }
      detail.companies = perCompany;
    } else if (kind === 'brief') {
      const companies = companyId
        ? [getCompany(db, companyId)].filter(Boolean)
        : db.prepare('SELECT * FROM companies ORDER BY id').all();
      detail.briefs = companies.map((c) => {
        const b = generateBrief(db, c);
        return { company_id: c.id, brief_id: b.id, monday_date: b.monday_date };
      });
    } else if (kind === 'audit') {
      const companies = companyId
        ? [getCompany(db, companyId)].filter(Boolean)
        : db.prepare('SELECT * FROM companies ORDER BY id').all();
      detail.audits = [];
      for (const c of companies) {
        const report = await runAudit(db, c);
        detail.audits.push({ company_id: c.id, dead: report.dead.length, duplicates: report.duplicates.length });
      }
      // runAudit already logs its own scheduler_runs rows; log the aggregate too.
    } else {
      throw new Error(`unknown kind "${kind}"`);
    }
    db.prepare(
      `INSERT INTO scheduler_runs (company_id, kind, started_at, finished_at, status, detail_json)
       VALUES (?, ?, ?, ?, 'ok', ?)`,
    ).run(companyId ?? null, kind, startedAt, nowIso(), JSON.stringify(detail));
    return { status: 'ok', detail };
  } catch (e) {
    detail.error = e?.message || String(e);
    db.prepare(
      `INSERT INTO scheduler_runs (company_id, kind, started_at, finished_at, status, detail_json)
       VALUES (?, ?, ?, ?, 'failed', ?)`,
    ).run(companyId ?? null, kind, startedAt, nowIso(), JSON.stringify(detail));
    return { status: 'failed', detail };
  }
}

router.get('/scheduler/status', asyncHandler(async (req, res) => {
  const companies = db.prepare('SELECT * FROM companies ORDER BY id').all();
  const next = companies.map((c) => {
    const s = getSettings(db, c.id);
    return {
      company_id: c.id, company_name: c.name,
      next_brief: nextMondayAt(s.briefing_time, s.timezone),
      briefing_time: s.briefing_time, timezone: s.timezone,
      monthly_audit_day: s.monthly_audit_day,
      crawl_sweep: 'hourly (sources due by interval_hours)',
    };
  });
  const recent = db.prepare('SELECT * FROM scheduler_runs ORDER BY id DESC LIMIT 20').all();
  res.json({ next_runs: next, recent_runs: recent });
}));

router.post('/scheduler/run', asyncHandler(async (req, res) => {
  const { kind, company_id } = req.body || {};
  if (!['crawl', 'brief', 'audit'].includes(kind)) {
    return res.status(400).json({ error: 'kind must be crawl|brief|audit' });
  }
  if (company_id) {
    const c = getCompany(db, company_id);
    if (!c) return res.status(404).json({ error: 'company not found' });
  }
  const result = await runJob(db, kind, company_id ? Number(company_id) : null);
  res.json({ kind, company_id: company_id ?? null, ...result });
}));

router.get('/scheduler/runs', asyncHandler(async (req, res) => {
  const kind = req.query.kind;
  const rows = kind
    ? db.prepare('SELECT * FROM scheduler_runs WHERE kind = ? ORDER BY id DESC LIMIT 100').all(kind)
    : db.prepare('SELECT * FROM scheduler_runs ORDER BY id DESC LIMIT 100').all();
  res.json({ runs: rows });
}));

export default router;
