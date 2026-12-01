# Signal Stack — Technical Documentation

**Author:** Shruti Yadav (B.Tech ECE, IIIT Kota, 2027) · **Assignment:** edxso AI Engineer Intern, Assignment 1
**Stack:** React 18 + Vite 5 frontend · Node 24 + Express + `node:sqlite` backend · **Cost: ₹0** (see `cost-statement.md`)
**Repo layout:** `backend/` (API + crawler + scorer + scheduler) · `frontend/` (11 pages, no mock data) · `seed/research.json` (verified research) · `docs/sample-reports/` (three real briefs)

---

## 1. How the system works (one paragraph)

A company is a **data record**, not code: profile + verified/assumed facts + competitors + sources + interview answers, all in SQLite (`backend/data/signalstack.db`, schema in `backend/src/db.js`, 14 tables). The 10-question interview adapts to the company profile; its answers feed the Signal Stack (they shape the term profile used for relevance scoring and for source discovery). The crawler fetches every active source on its interval (or on demand), stores each item as a *development* with a source link and timestamps, and scores it deterministically. The scheduler runs a weekly Monday 08:00 IST brief, an hourly crawl sweep, and a monthly source-health audit. The Monday Morning Brief is generated from the developments in the window — nothing in it is typed by hand.

## 2. The adaptive interview (exactly 10 questions, never the same twice)

`backend/src/lib/interview.js` — `generateQuestions(company)` builds the 10 questions from the company profile:

| # | Topic | Type | How it adapts |
|---|---|---|---|
| 1 | Business lines / revenue | free-text | Uses the company's real products (from research) as context |
| 2 | Highest-value segments | **selection** | Options = the company's researched segments |
| 3 | Customer problems / unmet needs | free-text | — |
| 4 | Why customers choose us | free-text | — |
| 5 | Competitors / substitutes | **selection** | Options = the company's researched competitors — **never hard-coded**; a competitor named here that is not in the profile is flagged as `new_competitors_named` |
| 6 | Industry / market changes | **ranking** | Rank the researched market shifts by expected impact |
| 7 | Material developments | free-text | What news should trigger an alert |
| 8 | Growth priorities (6–12 m) | free-text | — |
| 9 | Internal information | free-text | What internal data (sales, tickets, usage) should be monitored |
| 10 | Decisions to support | **ranking** | Rank what the Monday brief should help decide first |

Mix: **6 free-text / 2 structured selection / 2 priority-ranking** (spec: ≥4 / ≥2 / ≥1). Optional follow-ups exist for Q8–Q10 and do not count toward the 10. When the 10th answer lands, `extractTerms()` merges the answers into the company context (`problem_keywords`, `competitors_mentioned`, `new_competitors_named`) — this is exactly how answers feed the Signal Stack: the same context drives relevance scoring and source discovery. The transcript is visible in the UI and exportable as JSON or Markdown (`GET /api/companies/:id/interview/transcript`).

**Adding a new company:** create it in Company Setup → research it (facts + competitors) → the interview generates from that company's own data. Apple, Tesla or a local Indian startup need no code changes. Verified live: the same generator produced distinct, correct 10-question sets for MeetUniversity, Apple and Zerodha.

## 3. Signal Stack & discovery (no hard-coded competitors)

Each source has: **name, type** (`rss` / `website` / `news-search`), **category** (Customer / Competitor / Market / Internal), **URL, reason, interval_hours**, status, last run + last status. Sources come from three routes: (a) research seed, (b) manual add in the UI, (c) **discovery** (`backend/src/lib/discovery.js`) — given a company + its competitors it proposes Google News searches per competitor, the company's own blog/press pages, and industry RSS feeds. It contains **no company names** — every name comes from the profile. Users approve or reject proposed sources; duplicates are detected (`/sources/duplicates`, URL-normalised) and source history is retained per source.

Current stacks (verified research, `seed/research.json`): **MeetUniversity 21 sources** (5 customer / 9 competitor / 7 market / 2 internal placeholders), **Apple 14**, **Zerodha 15** — 50 sources total across ≥3 categories each.

## 4. The crawler (real fetches, failures visible)

`backend/src/lib/crawler.js`. RSS/Atom via `fast-xml-parser`, HTML pages via fetch + title extraction, Google News searches via their public RSS endpoint. Rules: `robots.txt` respected, 10 s timeout, 500 ms gap between requests, max 2 retries, user-agent `SignalStackBot/1.0 (edu demo; contact shrutiyadav7861@gmail.com)`, dedupe by URL + title hash, every run recorded in `source_runs` (started/finished, HTTP status, items found/new, error). **A failed source stays failed in the UI and in the monthly audit — it is never papered over with invented items.** Live results (1 Dec 2026): MeetUniversity 20/21 OK (LeapScholar HTTP 403), Apple 14/14, Zerodha 14/15 (pricing page timed out after 10 s).

## 5. Scoring & ranking (deterministic, documented)

`backend/src/lib/scoring.js`. All scores 0–100, pure functions of the item text + the company term profile (products, segments, competitors, industry keywords, problem keywords from research + interview):

- **Relevance** — 40 base for matching the company's domain + up to 60 from term overlap (company name, products, segments, competitors, industry/problem keywords).
- **Impact** — `0.5 × typeSignal + 0.3 × credibility + 0.2 × evidence`. Type signals: launch 90, acquisition 85, pricing 85, regulation 80, partnership 80, funding 75, layoffs 70, complaints 60, reviews 55. Credibility: official company host 90, tier-1 press 80, aggregator (incl. Google News) 60, community 50, internal 55. Evidence: 100 if the item links to a primary source, else 60.
- **Urgency** — `0.5 × recency + 0.5 × impact`; recency decays from 100 (today) to 10 (30+ days).
- **Priority = 0.4 × Relevance + 0.35 × Impact + 0.25 × Urgency** (spec formula, exact).
- **Type** — opportunity / threat / neutral from keyword sets (launches, funding, growth vs regulation, layoffs, breaches, bans…); `why_it_matters` and the recommended-action reason are generated from the type + the development's own title.

## 6. Monday Morning Brief (10 sections)

`backend/src/lib/brief.js` generates, for the Monday in the brief window (last 7 days of fetched developments): **1 Executive Summary (Top 5 by priority) · 2 Customer Signals · 3 Competitor Intelligence · 4 Market Intelligence · 5 Internal Business Intelligence · 6 Opportunities Identified · 7 Risks & Threats · 8 Recommended Actions for This Week (8, each with an evidence link + owner area, checkbox-tracked) · 9 What We Should Watch · 10 Source Appendix (every development, with link)**. Exportable as Markdown. Live briefs (Mon 30 Nov 2026): MeetUniversity 355 developments / 35 opportunities / 34 threats, Top 5 priorities 70–65; Apple 463 / 44 / 45; Zerodha 394 / 30 / 66. Full exports in `docs/sample-reports/`.

## 7. Scheduler & audit

`backend/src/server.js` (node-cron): **weekly brief Mondays 08:00 Asia/Kolkata** (per-company `briefing_time` honoured), **hourly crawl sweep** (only sources whose interval has elapsed), **monthly audit on day 1** of each month. Manual triggers: `POST /api/scheduler/run` (`kind: crawl | brief | audit`, optional `company_id`), visible in `GET /api/scheduler/status` (next runs + recent runs with full detail). **Monthly audit** (`backend/src/lib/audit.js`): re-checks every source URL, flags dead sources (non-2xx), duplicates, and sources whose recent average priority is declining, with recommendations. Live audit (MeetUniversity, 1 Dec 2026): 21 checked, 1 dead (LeapScholar, HTTP 403) with a pause/replace recommendation.

## 8. Context-change reassessment

`POST /api/companies/:id/context` — change the company's context (segments, keywords, description) and the system re-scores every source against the new terms, lists sources that fall below the relevance threshold, runs discovery for new sources under the new context, and records the whole change in `context_changes`. **Demonstrated live on Zerodha** (focus shifted from active traders to long-term mutual-fund investors): 5 sources flagged below threshold (TradingQ&A, SEBI news, ET Markets, Livemint Money, SEBI homepage) and 10 new sources proposed. Dropping/pausing is left to the user in the Source Manager — the system recommends, it does not silently delete monitoring.

## 9. Verified vs assumed (the honesty rule)

`seed/research.json` + `seed/research-notes.md`. Every research fact is labelled **verified** (checked against a live source, with URL + access date) or **assumed** (clearly labelled, basis stated). 9 + 3 (MeetUniversity), 7 + 3 (Apple), 7 + 3 (Zerodha) = **32 facts**. 13 candidate sources were dropped during research because they could not be verified (403s, 404s, connection failures) — listed in the notes, not silently kept. The UI shows the label on every fact; the brief never presents an assumption as a fact.

## 10. Limitations (stated, not hidden)

1. **Prose is templated, not LLM-written.** "Why it matters" and recommended-action text are deterministic templates driven by each development's type, scores and title. The system has no paid API keys by design; adding an optional free-tier Gemini key for richer brief prose is a documented next step, not a hidden dependency.
2. **Internal intelligence is 0** for all three companies — the internal sources are correctly-marked upload placeholders. Upload a real CSV/TXT/PDF/XLSX on the Internal page to make this section live.
3. **Render free tier:** SQLite resets on deploy/restart (re-seeds + re-crawls automatically), and the web service sleeps after inactivity (cold start ~30–60 s). A persistent disk or managed DB is the paid upgrade path; it is not needed for this assignment.
4. **Website-type sources** contribute one development per crawl (the page snapshot) — they are change monitors, not news feeds; their priorities are correspondingly modest.
5. **Two sources fail right now** (LeapScholar 403 — bot protection; Zerodha pricing page timeout). Both are shown as failed in the UI, the audit and the test evidence. Replacing them is a one-line source edit, not a code change.

## 11. API surface (all under `/api`)

Companies, research facts, interview (+transcript), competitors, sources (+discover / duplicates / approve / pause / history), crawl (+history), developments feed, brief (+generate / latest / list / Markdown export / action toggle), scheduler (+status / runs / run), audit (+run / latest), uploads (CSV/TXT/PDF/XLSX), settings, admin seed. Full route list: `backend/src/routes/`. Tests: `backend/test/` — **48/48 pass** (`npm test`).
