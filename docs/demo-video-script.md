# Demo Video Script — Signal Stack (5–10 minutes)

**Presenter:** Shruti Yadav · **Record with:** screen recording + microphone (live browser walkthrough).
**Demo company:** MeetUniversity (https://www.meetuniversity.com) — already set up, crawled and briefed.
Also configured: Apple, Zerodha. **Do not edit anything live during the recording** — the data is already real;
just navigate and point. If Render has slept, open the backend URL first and wait ~30–60 s for the cold start.

**Total target: ~8 minutes.** Speak naturally; the timings are a guide, not a script to read word-for-word.

---

## 0:00–0:45 — What this is (Dashboard)

- Open the app. "This is Signal Stack, a company-intelligence and executive-briefing engine I built for the edxso assignment."
- Point at the Dashboard for **MeetUniversity**: 21 sources, 355 developments, 35 opportunities, 34 threats.
- "Every number here comes from real fetches of real sources — nothing is typed in by hand."
- Point at the Top 5 list: the Australia AUD $1,500 onshore visa charge is the top item (priority 70), with its evidence link to The PIE News.
- Mention the other two companies in the switcher: Apple (463 developments) and Zerodha (394).

## 0:45–2:00 — Company setup + verified vs assumed (Research page)

- Open Company Setup / Research for MeetUniversity.
- "The company profile is stored with its description, products and segments."
- Show the facts list: **12 facts — 9 verified, 3 assumed, each labelled**. Open one verified fact to show its source URL.
- "Verified means I checked it against a live source; assumed means it is clearly labelled as an assumption with its basis. The brief never presents an assumption as a fact."
- Show the 8 competitors (Leverage Edu, Yocket, IDP, LeapScholar, ApplyBoard, UniScholars, Edwise, CollegeDekho) — "these come from research, not from code; nothing about competitors is hard-coded."

## 2:00–3:15 — The adaptive interview (Interview page)

- Open the Interview page for MeetUniversity. "Ten questions — and they are tailored to this company."
- Read Q2 aloud: the segment options are MeetUniversity's own segments. Read Q5: the competitor options are its real competitors.
- "Six free-text, two structured selection, two priority-ranking — the mix the assignment asks for."
- Show that all 10 are answered (the answers came from the verified research), and open the **transcript export** (JSON/Markdown) briefly.
- "The answers feed the system: they build the keyword profile the scorer uses, and they surface competitors the research missed."

## 3:15–4:30 — Signal Stack + a live crawl (Sources / Feed pages)

- Open the Signal Stack / Sources page: 21 sources across Customer, Competitor, Market and Internal, each with name, type, URL, reason, interval and last-checked status.
- Point at the two honest failures: **LeapScholar — failed, HTTP 403** and note the Zerodha pricing page timeout on Zerodha's stack. "Failures are shown, never hidden or faked."
- Click **Run crawl now** (manual trigger) on one source — or trigger the scheduler crawl — and show the run finishing with items found.
- Open the Feed: developments ranked by priority, each with relevance / impact / urgency scores, evidence link and fetched timestamp. Open one link to prove it is a real article.

## 4:30–6:15 — The Monday Morning Brief (Brief page)

- Open the Brief page: **Monday Morning Brief — MeetUniversity, Monday 30 Nov 2026, 355 developments.**
- Walk the 10 sections quickly: Executive Summary (Top 5) → Customer Signals → Competitor Intelligence → Market Intelligence → Internal (0 items — "there is no real internal data yet; the internal sources are marked upload placeholders") → Opportunities (35) → Risks (34) → Recommended Actions (8, each with an evidence link and an owner area — tick one to show tracking) → What We Should Watch → Source Appendix.
- Open the **Markdown export** briefly to show the same brief as a shareable document.
- Switch to the Apple brief for 10 seconds: "same engine, different company, no code changes — 463 developments, Top 5 priorities in the 80s."

## 6:15–7:15 — Scheduler + audit + context change (Scheduler / Audit pages)

- Open the Scheduler page: next brief **Monday 08:00 IST**, hourly crawl sweep, monthly audit on day 1 — and the recent-runs list showing the crawls and briefs that actually ran.
- Open the monthly audit for MeetUniversity: 21 sources checked, 1 dead (LeapScholar, HTTP 403) with the recommendation to pause or replace it.
- "And if the business changes its mind…" — open the Zerodha context change: focus shifted from active traders to long-term mutual-fund investors. Show the reassessment: 5 sources flagged below the relevance threshold, 10 new sources proposed. "The system recommends; I decide."

## 7:15–8:00 — Close (Dashboard)

- Back to the Dashboard. "Three companies, 50 sources, over 1,200 real developments, three dated briefs — all on free tiers, no paid APIs, no fabricated data."
- Show the repo link (github.com/yadavshruti6/edxso-signal-stack) and the architecture doc in the repo.
- End: "The code, the research notes, the test evidence and the three sample briefs are all in the repo linked in the submission form."

---

## Recording checklist

- [ ] Backend awake before recording (open the Render URL, wait for the health response).
- [ ] Use the MeetUniversity company for the whole walkthrough; Apple/Zerodha only as a 10-second switch.
- [ ] Do not submit the Google Form on camera; the video is for the form, the form is submitted separately.
- [ ] Keep the video unedited, 5–10 minutes, microphone on (assignment requirement).
- [ ] After recording, upload to Loom or unlisted YouTube and paste the link into the submission form with the live app URL + repo URL.
