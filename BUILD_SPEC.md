# Signal Stack — Build Spec (for the build agents)

Assignment: edxso AI Engineer Intern, Assignment 1. Deadline 3 Dec 2026, 23:59 IST.
Demo company (mandated by the doc §11): **MeetUniversity** (https://www.meetuniversity.com).
Two additional companies (§12–13): **Apple** and **Zerodha** (different industries).
Repo (to be created by the parent via browser — MCP create_repository is 403): `edxso-signal-stack` (public, under yadavshruti6).
Deploy target: Render Free (backend, long-running Node) + Vercel (frontend static). ₹0, no paid APIs.

## Repo layout (~/workspace/edxso-signal-stack/)

```
README.md
.gitignore
render.yaml
docs/architecture.md        # technical documentation, max 5 pages (final deliverable)
docs/cost-statement.md
docs/demo-script.md         # 5–10 min recording script (Shruti records it)
docs/test-evidence.md       # screenshots / sample outputs / verification log
seed/research.json          # written by the research agent (verified facts, competitors, sources, interview answers)
seed/research-notes.md
seed/seed.js                # loads research.json into the DB (first boot + reseed endpoint)
backend/
  package.json              # express, cors, multer, fast-xml-parser, node-cron, pdf-parse, xlsx — all pure JS, NO native deps
  src/server.js             # entry: express app, mounts routes, starts scheduler, seeds on boot
  src/db.js                 # node:sqlite (built into Node 24 — NOT better-sqlite3), schema + migrations, DB file data/signalstack.db (gitignored)
  src/lib/scoring.js        # deterministic relevance/impact/urgency + priority formula (documented)
  src/lib/crawler.js        # fetch RSS/Atom + HTML pages, robots.txt check, dedupe, parse, store
  src/lib/discovery.js      # generic source discovery: site-feed discovery + Google News RSS generation
  src/lib/interview.js      # adaptive 10-question generation engine (template bank, company-parameterised)
  src/lib/brief.js          # Monday Morning Brief generator (10 sections, rule-based, evidence-grounded)
  src/lib/audit.js          # monthly source-health audit (dead URLs, duplicates, declining relevance)
  src/lib/uploads.js        # CSV/TXT/PDF/XLSX internal-upload parsing
  src/routes/*.js           # companies, research, interview, sources, crawl, feed, brief, scheduler, settings, uploads, context
  test/*.test.js            # node:test unit tests (scoring, crawler parsing, brief structure, interview engine)
frontend/
  package.json              # react, react-dom, vite
  vite.config.js            # dev proxy /api -> http://localhost:4000; build -> dist
  index.html
  src/main.jsx, src/App.jsx, src/api.js, src/styles.css
  src/pages/Dashboard.jsx, CompanySetup.jsx, Research.jsx, Interview.jsx, SignalStack.jsx,
            Sources.jsx, Feed.jsx, Brief.jsx, Scheduler.jsx, Settings.jsx, Internal.jsx
```

## Data model (SQLite, tables)

- companies(id, key, name, website, industry, description, context_json, created_at, updated_at)
- facts(id, company_id, fact, source_url, status verified|assumed, accessed_at)
- interview_questions(id, company_id, ord, text, qtype free-text|selection|ranking, topic, options_json)
- interview_answers(id, question_id, answer, skipped, answered_at)
- competitors(id, company_id, name, website, reason)
- sources(id, company_id, name, stype rss|news-search|website|internal, category customer|competitor|market|internal, url, reason, interval_hours, status active|paused|dead|proposed, created_at)
- source_runs(id, source_id, started_at, finished_at, status ok|failed|partial, http_status, items_found, items_new, error)
- developments(id, company_id, source_id, title, link, snippet, published_at, fetched_at, category, competitor, dtype opportunity|threat|neutral, relevance, impact, urgency, priority, credibility, evidence_strength, why_it_matters, business_area, suggested_action, status verified|interpretation, hash UNIQUE)
- briefs(id, company_id, generated_at, monday_date, title, content_json)
- scheduler_runs(id, kind crawl|brief|audit, started_at, finished_at, status ok|failed, detail_json)
- internal_uploads(id, company_id, filename, kind, records_json, uploaded_at)
- settings(id, company_id, briefing_time, timezone, monitor_frequency_hours, refresh_frequency_hours, monthly_audit_day)
- context_changes(id, company_id, changed_at, before_json, after_json, reassessment_json)

## API (Express, base /api, JSON)

- GET /health -> {ok:true, service:"signal-stack-api"}
- Companies: GET /api/companies, POST /api/companies {name, website, industry, description} (creates + runs research fetch of homepage + generates interview questions), GET /api/companies/:id, PUT /api/companies/:id (edit profile), POST /api/companies/:id/context {newContext} -> reassessment (see below), GET /api/companies/:id/dashboard (counts, by-category, top5, source health, last crawl, next runs)
- Research: GET /api/companies/:id/facts, POST /api/companies/:id/facts {fact, source_url, status}, PUT /api/facts/:id, DELETE /api/facts/:id, POST /api/companies/:id/research (re-fetch homepage + propose facts; returns proposed facts, user confirms)
- Interview: GET /api/companies/:id/interview (10 questions + answers + progress), POST /api/companies/:id/interview/answer {question_id, answer} | {question_id, skipped:true}, PUT /api/interview/answers/:id (edit), GET /api/companies/:id/interview/transcript (JSON + ?format=md download), POST /api/companies/:id/interview/generate (regenerate the 10 questions from current profile — must stay exactly 10, types >=4 free-text, >=2 selection, >=1 ranking)
- Competitors: GET/POST/PUT/DELETE /api/companies/:id/competitors
- Sources: GET /api/companies/:id/sources, POST /api/companies/:id/sources {name, stype, category, url, reason, interval_hours}, PUT /api/sources/:id, DELETE /api/sources/:id, POST /api/companies/:id/sources/discover (runs discovery engine, returns proposed sources), POST /api/sources/:id/approve (proposed -> active), POST /api/sources/:id/pause, GET /api/sources/:id/history (source_runs), GET /api/companies/:id/sources/duplicates
- Crawl: POST /api/companies/:id/crawl (crawls all due+active sources now; returns per-source results incl. failures), POST /api/sources/:id/crawl (single source), GET /api/companies/:id/crawl/history
- Feed: GET /api/companies/:id/developments?category=&competitor=&from=&to=&min_relevance=&min_impact=&status=&q= (paged, sorted by priority desc)
- Brief: POST /api/companies/:id/brief/generate (builds brief from current developments), GET /api/companies/:id/brief/latest, GET /api/companies/:id/briefs (history), GET /api/briefs/:id?format=md (export), POST /api/briefs/:id/actions/:actionIdx/toggle (action tracking)
- Scheduler: GET /api/scheduler/status (next runs computed from settings + last runs, recent runs incl. failures), POST /api/scheduler/run {kind: crawl|brief|audit, company_id?}, GET /api/scheduler/runs
- Audit: POST /api/companies/:id/audit/run (monthly audit: dead URLs, duplicates, declining relevance, recommendations), GET /api/companies/:id/audit/latest
- Uploads: POST /api/companies/:id/uploads (multipart: .csv/.txt/.pdf/.xlsx; parses into internal developments, labelled user-provided), GET /api/companies/:id/uploads
- Settings: GET/PUT /api/companies/:id/settings {briefing_time, timezone, monitor_frequency_hours, refresh_frequency_hours, monthly_audit_day}
- Admin: POST /api/admin/seed (reseed demo data from seed/research.json; only when ?confirm=yes)

## Scoring (src/lib/scoring.js — deterministic, documented in README + architecture)

Terms = company name, product names, segment keywords, competitor names, industry keywords (from profile + interview answers).
- relevance 0–100: 40 if the item matches the company/industry domain at all, + up to 60 from term overlap (company name 25, product 15 each max 30, competitor 15, industry keyword 5 each max 15, customer-problem keywords from interview 10). Cap 100.
- impact 0–100: 0.5*typeSignal + 0.3*credibility + 0.2*evidence. typeSignal from title keywords (launch 90, pricing 85, partnership 80, acquisition 85, funding 75, regulation 80, layoffs 70, complaint 60, review 55, else 40). credibility: official 90, tier-1 press 80, aggregator 60, community 50, internal/user-provided 55. evidence: full text 90, snippet 60.
- urgency 0–100: 0.5*recency + 0.5*impact. recency: published <24h 95, <7d 70, <30d 40, older 20, unknown date 30.
- priority = round(0.4*relevance + 0.35*impact + 0.25*urgency).
- dtype: opportunity if keywords launch/partnership/funding/growth/expansion/new feature; threat if price cut/regulation/layoffs/outage/negative/complaint/slump; else neutral. Always store a one-line why_it_matters + suggested_action grounded in the item.
- Store credibility, evidence_strength, strategic relevance (= relevance) separately. Never present a score as proof of truth.

## Crawler (src/lib/crawler.js)

- Node fetch, 10s timeout, UA "SignalStackBot/1.0 (edu demo; contact shrutiyadav7861@gmail.com)". Sequential, 500ms gap between requests, max 2 retries. Respect robots.txt (fetch once per host, parse Disallow for * and our UA; skip disallowed URLs and log it). Never bypass auth/paywalls.
- RSS/Atom: parse with fast-xml-parser; take title, link, pubDate, description/content:encoded snippet (strip HTML, max 400 chars).
- Website (HTML): fetch page, extract <title>, meta description / og:description, article:published_time or <time datetime>; if no date, published_at=null and status notes "date not stated". Snippet from first meaningful paragraph.
- news-search sources: Google News RSS URLs — parse as RSS.
- Dedupe by normalised URL + title hash; keep first; count duplicates skipped.
- Failures: store source_runs row with status failed + http_status/error; show in UI. NEVER fabricate an item when a fetch fails.
- Internal sources are never fetched (they come from uploads).

## Interview engine (src/lib/interview.js)

- Template bank: 10 topics (business lines/revenue; highest-value segments; customer problems/unmet needs; why customers choose us; competitors/substitutes; industry/market changes; material developments; growth priorities 6–12m; internal info; decisions to support). Each topic has 2–3 template variants with placeholders {company} {product} {segment} {competitor} {industry}.
- Generation: one question per topic, exactly 10. Types: free-text x6 (topics 1,3,4,7,9 + one more), selection x2 (topics 2,5 — options derived from the company profile: segments list / competitor list), ranking x2 (topics 6,10 — rank 4–5 options by expected impact/importance). If the profile lacks a list (new company), selection options fall back to generic-but-company-framed choices built from the description keywords, and the UI lets the founder add custom options.
- Adaptivity: questions are generated one at a time in the UI; each next question is parameterised with previous answers (e.g. if Q5 names a competitor not in the profile, Q6 references it; if Q3 names a problem, Q7 asks which development would worsen it). The engine function takes (company, answeredSoFar) and returns the next question.
- Optional follow-ups: after an answer, the engine may offer ONE optional follow-up prompt (labelled "optional follow-up — does not count toward the 10"). Transcript includes everything, exportable as JSON and Markdown. Answers editable; skipping allowed (skipped=true, still counts as asked).
- Answers feed the stack: after the interview completes, the engine extracts terms (competitor names, problem keywords, segment names) into the company context_json, and the discovery engine uses them to propose sources.

## Brief generator (src/lib/brief.js)

10 sections: 1. Executive Summary (top 5 by priority, one line each + why it matters). 2. Customer Signals. 3. Competitor Intelligence. 4. Market Intelligence. 5. Internal Business Intelligence. 6. Opportunities Identified (>=3 actionable, each with evidence link, impact, next step, priority; if fewer than 3 opportunity developments exist, state that explicitly and list what exists — do not invent). 7. Risks & Threats (threat developments + impact + urgency). 8. Recommended Actions for This Week (prioritised, reason, suggested owner by business area, checkbox tracking). 9. What We Should Watch (priority 40–60 or novel items). 10. Source Appendix (every development in the brief window: source, direct link, publication date, discovery date, evidence snippet, verification/confidence status). If a category has no developments, the section says so explicitly. All recommendations reference specific developments with links.

## Scheduler (node-cron in server.js)

- Weekly brief: Mondays at settings.briefing_time (default 08:00, timezone settings.timezone default Asia/Kolkata).
- Monthly audit: day settings.monthly_audit_day (default 1) at 09:00.
- Crawl sweep: every hour, crawl sources whose (last_run + interval_hours) is due.
- Manual triggers via POST /api/scheduler/run. All runs logged in scheduler_runs (incl. failures) and visible in the UI. On Render free tier the process sleeps when idle — document this limitation + the keep-warm/external-trigger option in the README (the app exposes POST /api/scheduler/run for an external cron).

## Context-change reassessment

PUT /api/companies/:id/context {description, segments, products, ...}: stores before/after, recomputes each source's relevance against the new context (keyword overlap), lists sources that dropped below threshold (recommend pause/remove), runs discovery for new sources, returns a "what changed" summary shown in the UI. Demonstrated on Zerodha (shift focus from active traders to long-term mutual-fund investors).

## Frontend (React + Vite, plain CSS)

Pages (see layout). Design: clean professional, slate/navy + teal accent, cards, tables. Every list shows real data from the API; empty states say what is missing and what to do. No mock data in the UI. API base from VITE_API_URL (production) with dev proxy. Build must pass (vite build). Include a small "Demo guide" panel on the Dashboard (steps 1–8 of the workflow).

## Quality gates (before handover)

- Backend: npm test passes (unit: scoring, crawler parsing incl. a sample RSS file, brief structure, interview engine types/count). Seed loads; crawl runs live against real feeds (>=5 sources OK for MeetUniversity); brief generates with >=5 ranked developments, each with a working evidence link; scheduler manual triggers work; audit runs.
- Frontend: vite build passes; all pages render against the live local backend; interview flow completes 10 questions; no console errors on the main flows.
- No secrets in the repo. No fabricated data. All demo content traceable to research.json (verified) or labelled assumed.
