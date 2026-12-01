// Signal Stack — server entry: express app, route mounts, scheduler, seed on boot.
import express from 'express';
import cors from 'cors';
import cron from 'node-cron';
import { db, nowIso, getSettings } from './db.js';
import { loadSeed } from './seed.js';
import { runJob } from './routes/scheduler.js';
import companiesRouter from './routes/companies.js';
import researchRouter from './routes/research.js';
import interviewRouter from './routes/interview.js';
import competitorsRouter from './routes/competitors.js';
import sourcesRouter from './routes/sources.js';
import crawlRouter from './routes/crawl.js';
import feedRouter from './routes/feed.js';
import briefRouter from './routes/brief.js';
import schedulerRouter from './routes/scheduler.js';
import auditRouter from './routes/audit.js';
import uploadsRouter from './routes/uploads.js';
import settingsRouter from './routes/settings.js';
import adminRouter from './routes/admin.js';

export const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

app.get('/health', (req, res) => res.json({ ok: true, service: 'signal-stack-api' }));

app.use('/api', companiesRouter); // /api/companies (+ dashboard, context)
app.use('/api', researchRouter);
app.use('/api', interviewRouter);
app.use('/api', competitorsRouter);
app.use('/api', sourcesRouter);
app.use('/api', crawlRouter);
app.use('/api', feedRouter);
app.use('/api', briefRouter);
app.use('/api', schedulerRouter);
app.use('/api', auditRouter);
app.use('/api', uploadsRouter);
app.use('/api', settingsRouter);
app.use('/api', adminRouter);

// 404 + error handler
app.use((req, res) => res.status(404).json({ error: 'not found' }));
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('[api error]', err);
  res.status(err.status || 500).json({ error: err.message || 'internal server error' });
});

// ------------------------------------------------------------------ scheduler
// Weekly brief: Mondays 08:00 Asia/Kolkata (default; per-company settings
// briefing_time is honoured when all companies share one — the cron below
// uses the first company's settings, defaulting to 08:00 Asia/Kolkata).
// Monthly audit: day 1 at 09:00 Asia/Kolkata. Crawl sweep: hourly.
// NOTE (Render free tier): the process sleeps when idle, so scheduled jobs
// only fire while the instance is awake. POST /api/scheduler/run is exposed
// for an external cron / keep-warm ping to trigger runs reliably.
export function startScheduler(database = db) {
  const jobs = [];
  const briefJob = cron.schedule('0 8 * * 1', async () => {
    console.log('[scheduler] weekly brief run (Mon 08:00 Asia/Kolkata)');
    await runJob(database, 'brief', null);
  }, { timezone: 'Asia/Kolkata' });
  jobs.push(briefJob);

  const auditJob = cron.schedule('0 9 1 * *', async () => {
    console.log('[scheduler] monthly audit run (day 1, 09:00 Asia/Kolkata)');
    await runJob(database, 'audit', null);
  }, { timezone: 'Asia/Kolkata' });
  jobs.push(auditJob);

  const crawlJob = cron.schedule('0 * * * *', async () => {
    console.log('[scheduler] hourly crawl sweep');
    await runJob(database, 'crawl', null);
  }, { timezone: 'Asia/Kolkata' });
  jobs.push(crawlJob);

  return jobs;
}

const PORT = Number(process.env.PORT) || 4000;

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  if (process.env.SEED_ON_BOOT !== 'false') {
    try { loadSeed(db); } catch (e) { console.warn('[seed] boot seed failed:', e.message); }
  }
  startScheduler(db);
  app.listen(PORT, () => {
    console.log(`[signal-stack] listening on http://localhost:${PORT} (health: /health)`);
    console.log(`[signal-stack] db: ${process.env.DB_PATH || 'backend/data/signalstack.db'}`);
  });
}
