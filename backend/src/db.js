// Signal Stack — SQLite layer (node:sqlite, built into Node 24; zero native deps).
// DB file lives in backend/data/signalstack.db (gitignored).
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function defaultDbPath() {
  if (process.env.DB_PATH) return process.env.DB_PATH;
  return path.join(__dirname, '..', 'data', 'signalstack.db');
}

export function migrate(d) {
  d.exec('PRAGMA journal_mode = WAL;');
  d.exec('PRAGMA foreign_keys = ON;');
  d.exec(`
    CREATE TABLE IF NOT EXISTS companies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      key TEXT UNIQUE,
      name TEXT NOT NULL,
      website TEXT,
      industry TEXT,
      description TEXT,
      context_json TEXT DEFAULT '{}',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS facts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      fact TEXT NOT NULL,
      source_url TEXT,
      status TEXT NOT NULL DEFAULT 'verified' CHECK (status IN ('verified','assumed')),
      accessed_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS interview_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      ord INTEGER NOT NULL,
      text TEXT NOT NULL,
      qtype TEXT NOT NULL CHECK (qtype IN ('free-text','selection','ranking')),
      topic TEXT NOT NULL,
      options_json TEXT DEFAULT '[]'
    );
    CREATE TABLE IF NOT EXISTS interview_answers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      question_id INTEGER NOT NULL REFERENCES interview_questions(id) ON DELETE CASCADE,
      answer TEXT,
      skipped INTEGER NOT NULL DEFAULT 0,
      answered_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS competitors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      website TEXT,
      reason TEXT
    );
    CREATE TABLE IF NOT EXISTS sources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      stype TEXT NOT NULL CHECK (stype IN ('rss','news-search','website','internal')),
      category TEXT NOT NULL CHECK (category IN ('customer','competitor','market','internal')),
      url TEXT,
      reason TEXT,
      interval_hours INTEGER NOT NULL DEFAULT 24,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','dead','proposed')),
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS source_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_id INTEGER NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
      started_at TEXT NOT NULL,
      finished_at TEXT,
      status TEXT NOT NULL CHECK (status IN ('ok','failed','partial')),
      http_status INTEGER,
      items_found INTEGER NOT NULL DEFAULT 0,
      items_new INTEGER NOT NULL DEFAULT 0,
      error TEXT
    );
    CREATE TABLE IF NOT EXISTS developments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      source_id INTEGER REFERENCES sources(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      link TEXT,
      snippet TEXT,
      published_at TEXT,
      fetched_at TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('customer','competitor','market','internal')),
      competitor TEXT,
      dtype TEXT NOT NULL CHECK (dtype IN ('opportunity','threat','neutral')),
      relevance INTEGER NOT NULL DEFAULT 0,
      impact INTEGER NOT NULL DEFAULT 0,
      urgency INTEGER NOT NULL DEFAULT 0,
      priority INTEGER NOT NULL DEFAULT 0,
      credibility INTEGER NOT NULL DEFAULT 0,
      evidence_strength INTEGER NOT NULL DEFAULT 0,
      why_it_matters TEXT,
      business_area TEXT,
      suggested_action TEXT,
      status TEXT NOT NULL DEFAULT 'interpretation' CHECK (status IN ('verified','interpretation')),
      hash TEXT UNIQUE
    );
    CREATE INDEX IF NOT EXISTS idx_dev_company_priority ON developments(company_id, priority DESC);
    CREATE INDEX IF NOT EXISTS idx_dev_company_category ON developments(company_id, category);
    CREATE TABLE IF NOT EXISTS briefs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      generated_at TEXT NOT NULL,
      monday_date TEXT NOT NULL,
      title TEXT NOT NULL,
      content_json TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS scheduler_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER REFERENCES companies(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('crawl','brief','audit')),
      started_at TEXT NOT NULL,
      finished_at TEXT,
      status TEXT NOT NULL CHECK (status IN ('ok','failed')),
      detail_json TEXT DEFAULT '{}'
    );
    CREATE TABLE IF NOT EXISTS internal_uploads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      filename TEXT NOT NULL,
      kind TEXT NOT NULL,
      records_json TEXT NOT NULL,
      uploaded_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL UNIQUE REFERENCES companies(id) ON DELETE CASCADE,
      briefing_time TEXT NOT NULL DEFAULT '08:00',
      timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
      monitor_frequency_hours INTEGER NOT NULL DEFAULT 1,
      refresh_frequency_hours INTEGER NOT NULL DEFAULT 24,
      monthly_audit_day INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS context_changes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      changed_at TEXT NOT NULL,
      before_json TEXT NOT NULL,
      after_json TEXT NOT NULL,
      reassessment_json TEXT NOT NULL DEFAULT '{}'
    );
  `);
}

export function createDb(dbPath = defaultDbPath()) {
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const d = new DatabaseSync(dbPath);
  migrate(d);
  return d;
}

/** Default shared DB instance (file-backed). Tests use createDb(':memory:'). */
export const db = createDb();

export function nowIso() {
  return new Date().toISOString();
}

export function slugifyKey(name) {
  return String(name || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'company';
}

export function getCompany(d, id) {
  const row = d.prepare('SELECT * FROM companies WHERE id = ?').get(Number(id));
  if (!row) return null;
  try { row.context = JSON.parse(row.context_json || '{}'); } catch { row.context = {}; }
  return row;
}

export function getSettings(d, companyId) {
  let row = d.prepare('SELECT * FROM settings WHERE company_id = ?').get(Number(companyId));
  if (!row) {
    d.prepare(`INSERT INTO settings (company_id) VALUES (?)`).run(Number(companyId));
    row = d.prepare('SELECT * FROM settings WHERE company_id = ?').get(Number(companyId));
  }
  return row;
}
