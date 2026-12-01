# Signal Stack — Backend

Company Intelligence & Executive Briefing Engine (edxso AI Engineer Intern, Assignment 1).

Express + `node:sqlite` (built into Node 24 — **zero native dependencies**).
Pure-JS stack: `express`, `cors`, `multer`, `fast-xml-parser`, `node-cron`, `pdf-parse`, `xlsx`.

## Quick start

```bash
npm install
npm run setup     # migrate + seed from ../seed/research.json (warns and skips if absent)
npm run dev       # node --watch src/server.js
# or
npm start         # node src/server.js  (PORT=4000 by default)
npm test          # node --test test/
```

Copy `.env.example` to `.env` to override:

| Var | Default | Meaning |
|-----|---------|---------|
| `PORT` | `4000` | HTTP port |
| `DB_PATH` | `backend/data/signalstack.db` | SQLite file (gitignored) |
| `SEED_ON_BOOT` | `true` | Load `../seed/research.json` on first boot (`false` to skip) |

Health check: `GET /health` → `{ "ok": true, "service": "signal-stack-api" }`.

## API (base `/api`)

| Area | Routes |
|------|--------|
| Companies | `GET/POST /companies`, `GET/PUT/DELETE /companies/:id`, `GET /companies/:id/dashboard`, `POST /companies/:id/context` (context-change reassessment) |
| Research | `GET/POST /companies/:id/facts`, `PUT/DELETE /facts/:id`, `POST /companies/:id/research` (proposes facts from the homepage; user confirms) |
| Interview | `GET /companies/:id/interview`, `POST /companies/:id/interview/answer`, `PUT /interview/answers/:id`, `GET /companies/:id/interview/transcript` (`?format=md`), `POST /companies/:id/interview/generate` |
| Competitors | `GET/POST /companies/:id/competitors`, `PUT/DELETE /competitors/:id` |
| Sources | `GET/POST /companies/:id/sources`, `PUT/DELETE /sources/:id`, `POST /companies/:id/sources/discover`, `POST /sources/:id/approve`, `POST /sources/:id/pause`, `GET /sources/:id/history`, `GET /companies/:id/sources/duplicates` |
| Crawl | `POST /companies/:id/crawl`, `POST /sources/:id/crawl`, `GET /companies/:id/crawl/history` |
| Feed | `GET /companies/:id/developments?category=&competitor=&from=&to=&min_relevance=&min_impact=&status=&q=` (paged, priority desc) |
| Brief | `POST /companies/:id/brief/generate`, `GET /companies/:id/brief/latest`, `GET /companies/:id/briefs`, `GET /briefs/:id` (`?format=md`), `POST /briefs/:id/actions/:actionIdx/toggle` |
| Scheduler | `GET /scheduler/status`, `POST /scheduler/run {kind: crawl\|brief\|audit, company_id?}`, `GET /scheduler/runs` |
| Audit | `POST /companies/:id/audit/run`, `GET /companies/:id/audit/latest` |
| Uploads | `POST /companies/:id/uploads` (multipart `.csv/.txt/.pdf/.xlsx`), `GET /companies/:id/uploads` |
| Settings | `GET/PUT /companies/:id/settings` |
| Admin | `POST /admin/seed?confirm=yes` (reseed from `seed/research.json`) |

## How it works

### Scoring — deterministic, documented (`src/lib/scoring.js`)

Terms come from the company profile + interview answers (company/product names,
segment keywords, competitor names, industry keywords, customer-problem keywords).

- **relevance 0–100**: 40 if the item matches the company/industry domain at all,
  + company name 25, product 15 each (max 30), competitor 15, industry keyword 5 each
  (max 15), customer-problem keywords 10. Capped at 100.
- **impact 0–100**: `0.5*typeSignal + 0.3*credibility + 0.2*evidence`.
  typeSignal from title keywords (launch 90, pricing 85, partnership 80,
  acquisition 85, funding 75, regulation 80, layoffs 70, complaint 60, review 55,
  else 40). Credibility: official 90, tier-1 press 80, aggregator 60, community 50,
  internal/user-provided 55. Evidence: full text 90, snippet 60.
- **urgency 0–100**: `0.5*recency + 0.5*impact`. Recency: <24h 95, <7d 70, <30d 40,
  older 20, unknown date 30.
- **priority** = `round(0.4*relevance + 0.35*impact + 0.25*urgency)`.
- **dtype**: opportunity (launch/partnership/funding/growth/expansion/new feature),
  threat (price cut/regulation/layoffs/outage/negative/complaint/slump), else neutral.
- Every development stores a one-line `why_it_matters` + `suggested_action`.
- Scores are signals, never proof of truth: `credibility` and `evidence_strength`
  are stored separately and shown in the brief appendix.

### Crawler (`src/lib/crawler.js`)

Real fetching only — **never fabricates an item on failure**. Failures are stored
as `source_runs` rows (`failed` + `http_status`/`error`) and surfaced in the UI.

- `fetch` with a 10s timeout, UA `SignalStackBot/1.0 (edu demo; contact shrutiyadav7861@gmail.com)`.
- `robots.txt` fetched once per host; disallowed URLs are skipped and logged.
- RSS/Atom via `fast-xml-parser`; HTML pages: title, meta description,
  `article:published_time`/`<time datetime>`, first meaningful paragraph.
- Google News RSS search URLs are parsed as RSS. Sequential requests, 500ms gap,
  max 2 retries (network/5xx). Dedupe by normalised URL + title hash (first wins).
- Internal sources are never fetched (they come from uploads).

### Discovery (`src/lib/discovery.js`)

Generic: fetches the company homepage, parses `<link rel="alternate"
type="application/rss+xml">` feeds, proposes the blog/press page as a website
source, and generates Google News RSS searches for the company, each competitor,
and industry topics. **No company/competitor names are hard-coded** — everything
comes from the company profile passed in.

### Interview (`src/lib/interview.js`)

Template bank, 10 topics, exactly 10 questions: 6 free-text, 2 selection
(options from the profile's segments/competitor lists, with company-framed
fallbacks), 2 ranking. Generation is one-at-a-time and parameterised by previous
answers (a competitor named in Q5 is referenced in Q6; a problem named in Q3 is
referenced in Q7). Optional follow-ups are labelled and never counted. Answers
feed `context_json` (extracted terms) once all 10 are answered. Transcript
exports as JSON and Markdown.

### Brief (`src/lib/brief.js`)

Monday Morning Brief, 10 sections: Executive Summary (top 5 by priority),
Customer Signals, Competitor Intelligence, Market Intelligence, Internal Business
Intelligence, Opportunities Identified, Risks & Threats, Recommended Actions for
This Week (with checkbox tracking), What We Should Watch, Source Appendix.
Opportunities ≥3 come **only from real opportunity developments** — if fewer
exist the brief says so explicitly and lists what exists; nothing is invented.
Every recommendation cites a specific development with its link. Categories with
no developments say so explicitly.

### Scheduler (`node-cron` in `src/server.js`)

- Weekly brief: Mondays 08:00 Asia/Kolkata (default `settings.briefing_time`).
- Monthly audit: day 1 (default `settings.monthly_audit_day`) at 09:00.
- Crawl sweep: hourly, for sources whose `last_run + interval_hours` is due.
- All runs are logged in `scheduler_runs` (including failures) and visible via
  `GET /scheduler/status` and `GET /scheduler/runs`.

**Render free-tier limitation:** the process sleeps when idle, so cron jobs only
fire while the instance is awake. `POST /api/scheduler/run` is exposed so an
external cron / keep-warm ping can trigger `crawl` / `brief` / `audit` reliably.

### Audit (`src/lib/audit.js`)

Monthly source-health audit: live liveness check of every non-internal URL,
duplicate developments (same normalised link), declining relevance (avg priority
last 30d vs prior 30d per source), and recommendations. The report is stored as
a `scheduler_runs` row (`kind='audit'`, full report in `detail_json`).

### Uploads (`src/lib/uploads.js`)

CSV / TXT / PDF / XLSX parsing into internal developments, labelled
user-provided. Status is `interpretation` unless a record explicitly states
`verified`. CSV columns: `title, snippet/description, date, category, status`.
TXT/PDF: blank-line-separated blocks, first line = title.

### Seed (`src/seed.js`)

Loads `../seed/research.json` (verified facts, competitors, sources, interview
answers — written by the research agent). Idempotent by company `key`. If the
file is absent, it logs a warning and seeds nothing; **no research data is ever
invented by the seed loader**. Test fixtures live only in `test/` and are
labelled as test data.

## Layout

```
backend/
  package.json  .env.example  README.md
  src/
    server.js        # express app, mounts, scheduler, seed on boot
    db.js            # node:sqlite, schema + migrations
    seed.js          # loads ../seed/research.json
    lib/             # scoring, crawler, discovery, interview, brief, audit, uploads, util
    routes/          # companies, research, interview, competitors, sources, crawl,
                     # feed, brief, scheduler, audit, uploads, settings, admin
  test/              # node:test — scoring, crawler parsing, brief, interview, discovery
  data/              # signalstack.db (gitignored)
```

## Tests

`npm test` runs `node --test test/` — scoring, crawler parsing (sample RSS
fixture), brief structure, interview engine (exactly 10, type counts,
company-specific options), discovery URL builder. No network access in tests.
