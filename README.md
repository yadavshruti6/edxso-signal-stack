# Signal Stack — Company Intelligence & Executive Briefing Engine

A working company-intelligence system built for the **edxso AI Engineer Intern — Assignment 1** (due 3 Dec 2026, 23:59 IST).

**What it does:** you set up a company, answer a 10-question adaptive interview about it,
the system builds a *Signal Stack* of real monitoring sources (RSS / news search / websites),
crawls them on a schedule, scores every development it finds, and produces a dated
**Monday Morning Brief** — executive summary, Top 5, four category sections, opportunities,
risks, recommended actions — every item backed by a real evidence link and timestamp.

**Live demo company:** [MeetUniversity](https://www.meetuniversity.com) (Indian study-abroad
platform). Also configured: **Apple** and **Zerodha**. The company is data, not code — any
company can be added from the UI without changing a line of code.

## Quick start (local, ₹0)

```bash
# Backend (Node 24+, no native deps)
cd backend && npm install && npm start        # http://localhost:4000 (seeds 3 companies on first boot)

# Frontend (React + Vite)
cd frontend && npm install && npm run dev     # http://localhost:5173 (proxies /api -> :4000)
```

Production frontend build: `cd frontend && npm run build` (set `VITE_API_URL` to the backend URL).

## Deploy (free tiers, no card)

- **Backend — Render Free:** `render.yaml` in this repo defines the web service
  (`npm install` → `npm start`, `SEED_ON_BOOT=true`). Set `PORT` (Render provides it).
  ⚠️ Render free has no persistent disk: the SQLite DB resets on deploy/restart, then
  re-seeds from `seed/research.json` and re-crawls on the hourly scheduler. Free web
  services also sleep after inactivity (first load after sleep takes ~30–60 s).
- **Frontend — Vercel:** import this repo, root directory `frontend`, build `npm run build`,
  output `dist`, env var `VITE_API_URL=<your Render backend URL>`.

## What is inside

| Path | Contents |
|---|---|
| `backend/` | Node 24 + Express + `node:sqlite` (built-in, zero native deps). 14 tables, full REST API, crawler, scorer, brief generator, scheduler, monthly audit. `npm test` — 48/48 pass. |
| `frontend/` | React 18 + Vite 5, plain CSS, no mock data. 11 pages: Dashboard, Company Setup, Research, Interview, Signal Stack, Sources, Feed, Brief, Scheduler, Settings, Internal. |
| `seed/research.json` | Verified research for the 3 companies: facts (verified vs assumed), competitors, sources, interview answers. |
| `seed/research-notes.md` | How each fact/source was verified; what was dropped and why. |
| `docs/architecture.md` | How the interview adapts, how crawling / scoring / scheduling work, verified vs assumed, limitations. **(max 5 pages)** |
| `docs/cost-statement.md` | ₹0 cost statement. |
| `docs/test-evidence.md` | What was verified live, with real numbers. |
| `docs/demo-video-script.md` | 5–10 min demo-video script (setup → interview → stack → crawl → brief → scheduler). |
| `docs/sample-reports/` | The three Monday Morning Briefs (MeetUniversity, Apple, Zerodha), exported from the live app. |

## Verified live (1 Dec 2026, local run — see `docs/test-evidence.md`)

- **MeetUniversity:** 21 sources, **20/21 crawled OK, 355 developments**, brief with 35 opportunities / 34 threats, Top 5 priorities 70/68/66/66/65.
- **Apple:** 14 sources, **14/14 OK, 463 developments**, 44 opportunities / 45 threats.
- **Zerodha:** 15 sources, **14/15 OK, 394 developments**, 30 opportunities / 66 threats.
- Interview: exactly 10 questions per company (6 free-text / 2 selection / 2 ranking), all answered, transcript exportable.
- Scheduler: weekly brief Mon 08:00 IST, hourly crawl sweep, monthly audit (day 1); manual triggers verified.
- Context-change reassessment demonstrated on Zerodha (active traders → long-term mutual-fund investors): 5 sources flagged below threshold, 10 new sources proposed.
- Failures are shown, never hidden: LeapScholar HTTP 403, Zerodha pricing page timeout — recorded in source runs and the audit.

## Honest limitations

- **No fabricated data, ever.** If a source fails, the UI shows the failure. "Why it matters" and
  recommended-action text are deterministic templates driven by each development's type and
  scores — not LLM-written analysis (no paid API keys; a free-tier Gemini key could be added
  later for richer prose, see `docs/architecture.md`).
- Internal Business Intelligence is 0 for all three companies: the "internal" sources are
  correctly-marked upload placeholders — there is no real internal data to monitor yet.
  Upload a CSV/TXT/PDF/XLSX on the Internal page and those become real internal sources.
- Scoring is deterministic keyword/evidence math (see `docs/architecture.md`), not a model.

## Author

Shruti Yadav — B.Tech ECE, IIIT Kota (graduating May 2027).
GitHub: https://github.com/yadavshruti6 · LinkedIn: https://www.linkedin.com/in/shruti-yadav-57108a2a3/
