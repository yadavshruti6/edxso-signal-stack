# Cost Statement — Signal Stack (edxso Assignment 1)

**Total cost: ₹0. No card, no paid service, no paid API.**

| Item | Service / plan | Cost |
|---|---|---|
| Backend hosting | Render Free tier (web service, 512 MB RAM) | ₹0 |
| Frontend hosting | Vercel Hobby (free) | ₹0 |
| Database | SQLite file inside the backend (`node:sqlite`, built into Node 24) | ₹0 |
| Source code hosting | GitHub public repo (free) | ₹0 |
| News / RSS fetching | Public RSS feeds + Google News public RSS endpoints (no key) | ₹0 |
| Company websites | Plain HTTP fetch of public pages | ₹0 |
| Libraries | express, cors, multer, fast-xml-parser, node-cron, pdf-parse, xlsx — all open-source (MIT/Apache) | ₹0 |
| AI / LLM APIs | None used | ₹0 |
| Domains / SSL | Render + Vercel subdomains with their free TLS | ₹0 |

**What would cost money (not used, not needed for this assignment):**
- Render persistent disk (keeps the SQLite DB across deploys) — paid add-on. Without it the DB
  re-seeds from `seed/research.json` and re-crawls on the hourly scheduler after any restart.
- A managed Postgres/MySQL instance — not needed; SQLite is sufficient for 3 companies / ~1,200 developments.
- Any LLM API (e.g. Gemini) for richer brief prose — optional future improvement; the system
  is fully functional without it and uses deterministic template prose today.

**Verified:** no API keys exist anywhere in this repo (`.env.example` lists only `PORT`, `DB_PATH`, `SEED_ON_BOOT`).
No secrets are committed; the crawler's user-agent identifies itself and gives a contact email.
