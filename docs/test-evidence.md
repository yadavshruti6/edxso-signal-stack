# Test Evidence — Signal Stack (edxso Assignment 1)

**Verified live 1 Dec 2026 (local run: backend on :4000, frontend built + served).** All numbers below are from real HTTP fetches and real SQLite rows, not estimates. The deployed URLs are verified separately after deploy (see "Still to verify after deploy").

## 1. Unit tests — 48/48 pass

`cd backend && npm test` — 14 suites, 48 tests, 0 failures (run again after the seed-loader fix of 1 Dec 2026; still 48/48). Covers scoring (exact spec formula), crawler (sample RSS fixture), brief generation, interview generation, discovery.

## 2. Backend — 3 companies seeded from verified research

| Company | Facts | Competitors | Sources | Interview Qs | Answers |
|---|---|---|---|---|---|
| MeetUniversity | 12 (9 verified + 3 assumed) | 8 | 21 | 10 | 10 |
| Apple | 10 (7 + 3) | 4 | 14 | 10 | 10 |
| Zerodha | 10 (7 + 3) | 4 | 15 | 10 | 10 |
| **Total** | **32** | **16** | **50** | **30** | **30** |

Interview mix per company: **6 free-text / 2 selection / 2 ranking** (spec: ≥4 / ≥2 / ≥1). Transcript endpoint verified (`GET /api/companies/1/interview/transcript`).

## 3. Live crawls (via `POST /api/scheduler/run {kind:"crawl"}`)

| Company | Sources OK | Failed | New developments |
|---|---|---|---|
| MeetUniversity | 20/21 | 1 — LeapScholar, HTTP 403 | 355 |
| Apple | 14/14 | 0 | 463 |
| Zerodha | 14/15 | 1 — pricing page, fetch timed out after 10 s | 394 |
| **Total** | **48/50** | **2, both recorded honestly** | **1,212** |

Failures are stored in `source_runs` and surfaced in the dashboard source-health list and the monthly audit. Nothing was fabricated to fill the gaps.

## 4. Monday Morning Briefs (Mon 30 Nov 2026, generated via `POST /api/companies/:id/brief/generate`)

| Company | Developments | Opportunities | Threats | Top 5 priorities | Sections |
|---|---|---|---|---|---|
| MeetUniversity | 355 | 35 | 34 | 70, 68, 66, 66, 65 | 10/10 |
| Apple | 463 | 44 | 45 | 88, 88, 88, 88, 88 | 10/10 |
| Zerodha | 394 | 30 | 66 | 75, 72, 71, 70, 70 | 10/10 |

All 10 sections present in each brief (§1 Executive Summary with Top 5, §2 Customer, §3 Competitor, §4 Market, §5 Internal, §6 Opportunities, §7 Risks, §8 Recommended Actions, §9 Watch, §10 Appendix). Every development carries an evidence link; §8 actions each carry an `evidence_link` + owner area. Markdown export verified (`GET /api/briefs/:id?format=md`). Full exports: `docs/sample-reports/`.

**§5 Internal is 0 items for all three companies** — correct: the internal sources are marked upload placeholders with no real internal data yet.

## 5. Scheduler, audit, context change

- **Scheduler status** (`GET /api/scheduler/status`): next brief Mon 7 Dec 2026 08:00 IST per company, monthly audit day 1, hourly crawl sweep; recent runs listed with full per-source detail.
- **Monthly audit** (`POST /api/companies/1/audit/run`): 21 sources checked, 1 dead (LeapScholar, HTTP 403) with a pause/replace recommendation; per-source recent average priority reported.
- **Context-change reassessment** (`POST /api/companies/3/context`, Zerodha: active traders → long-term mutual-fund investors): 5 sources flagged below relevance threshold, 10 new sources proposed, change recorded in `context_changes`.
- **Duplicates:** `GET /api/companies/1/sources/duplicates` → none.

## 6. Frontend

- `npm run build` passes with zero errors (44 modules, dist emitted, 218.88 kB JS / 63.80 kB gzip).
- Preview server serves the SPA (HTTP 200, bundle resolves).
- `src/api.js` covers every backend route used by the 11 pages; production base URL comes from `VITE_API_URL` (set to the Render backend URL on Vercel); local dev proxies `/api` → `http://localhost:4000`.
- In-browser render check (clicking through all 11 pages against the deployed backend) is still to be done after deploy — see below.

## 7. Bugs found and fixed during integration (1 Dec 2026)

1. **`fast-xml-parser@^4.5.8` does not exist** — pinned to `^5.12.1`; adapted to v5's `stopNodes` TagPath syntax so RSS descriptions stay raw text.
2. **Company routes 404'd** (`/api/companies` vs mounted `/api`) — routes now use full `/companies…` paths.
3. **Seed/research schema mismatch (found by me during integration)** — `seed.js` expected `facts` / `interview_answers` / `stype` / `interval_hours` / `context`, but `research.json` uses `verifiedFacts` / `assumptions` / `interviewAnswers` (with `topic` = question ord) / `type` / `intervalHours` / top-level `products` + `segments`. Result before the fix: **0 facts and 0 interview answers loaded**, empty scoring context, Top 5 priorities only 41–48. After the fix: 32 facts + 30 answers loaded, context built (products/segments/competitors/industry keywords/problem keywords via the app's own `extractTerms`), Top 5 priorities 65–70. Re-crawl re-scored everything from live fetches.
4. **Dead Ivy source URL** — `app.meetuniversity.com/ivyleague?src=metaads` is unreachable (connection failure). Replaced with the verified working programme page `https://www.meetuniversity.com/ivy` (HTTP 200, "Ivy Profile Building | Meet University"); the duplicate row created by the re-seed was removed; all 50 sources now carry correct `stype` + `interval_hours`.
5. **My own wrong endpoint guesses during testing** (`/brief` instead of `/brief/generate`; brief item keys are `title`/`evidence_link`, not `line`/`link`) — no code changes needed; the API was correct.

## 8. Still to verify after deploy

- [ ] Public repo exists at `github.com/yadavshruti6/edxso-signal-stack` with all files (repo creation needs the browser — GitHub App cannot create repos).
- [ ] Render Free backend live, `/health` returns `{"ok":true,"service":"signal-stack-api"}`, seed loads, one crawl runs.
- [ ] Vercel frontend live with `VITE_API_URL` set to the Render URL; click through all 11 pages in a real browser (Dashboard, Research, Interview, Sources, Feed, Brief, Scheduler).
- [ ] Demo video recorded by Shruti from `docs/demo-video-script.md` (5–10 min, unedited, mic on).
- [ ] Shruti submits the Google Form herself with live URL + repo URL + video link (never submitted by the agent).
