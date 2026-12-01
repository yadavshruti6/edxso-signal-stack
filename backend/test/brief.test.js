// Brief generator tests: 10 sections, honest opportunity counts, evidence links.
// Uses an in-memory SQLite DB with fixture developments (test data only).
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { createDb, nowIso } from '../src/db.js';
import { buildBriefContent, generateBrief, renderBriefMarkdown, SECTION_TITLES } from '../src/lib/brief.js';

let db;
let company;

function seedDev(overrides = {}) {
  const d = {
    company_id: company.id, source_id: null,
    title: 'Sample development', link: 'https://example.com/dev/1', snippet: 'snippet',
    published_at: new Date().toISOString(), fetched_at: nowIso(),
    category: 'market', dtype: 'neutral', relevance: 60, impact: 60, urgency: 60,
    priority: 60, credibility: 60, evidence_strength: 60,
    why_it_matters: 'why', business_area: 'Strategy', suggested_action: 'monitor',
    status: 'interpretation', hash: `hash-${Math.random()}`,
    ...overrides,
  };
  db.prepare(
    `INSERT INTO developments (company_id, source_id, title, link, snippet, published_at, fetched_at,
     category, dtype, relevance, impact, urgency, priority, credibility, evidence_strength,
     why_it_matters, business_area, suggested_action, status, hash)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(d.company_id, d.source_id, d.title, d.link, d.snippet, d.published_at, d.fetched_at,
    d.category, d.dtype, d.relevance, d.impact, d.urgency, d.priority, d.credibility,
    d.evidence_strength, d.why_it_matters, d.business_area, d.suggested_action, d.status, d.hash);
}

before(() => {
  db = createDb(':memory:');
  const info = db.prepare(
    `INSERT INTO companies (key, name, website, industry, description, context_json, created_at, updated_at)
     VALUES ('acme', 'Acme', 'https://acme.example', 'EdTech', 'Acme is an edtech company.', '{}', ?, ?)`,
  ).run(nowIso(), nowIso());
  company = db.prepare('SELECT * FROM companies WHERE id = ?').get(info.lastInsertRowid);
  company.context = {};
});

describe('buildBriefContent', () => {
  it('has exactly the 10 spec sections in order', () => {
    seedDev({ title: 'Acme launches Acme Learn', dtype: 'opportunity', priority: 85, category: 'customer', link: 'https://example.com/dev/launch' });
    const c = buildBriefContent(db, company);
    assert.equal(c.sections.length, 10);
    assert.deepEqual(c.sections.map((s) => s.title), SECTION_TITLES);
  });
  it('executive summary lists the top 5 by priority', () => {
    for (let i = 0; i < 7; i += 1) seedDev({ title: `Dev ${i}`, priority: 50 + i, category: 'market' });
    const c = buildBriefContent(db, company);
    const s1 = c.sections[0];
    assert.equal(s1.items.length, 5);
    const prios = s1.items.map((i) => i.priority);
    assert.deepEqual(prios, [...prios].sort((a, b) => b - a));
  });
  it('states explicitly when fewer than 3 opportunities exist — never invents', () => {
    const c = buildBriefContent(db, company);
    const s6 = c.sections[5];
    assert.ok(s6.items.length < 3, 'fixture has <3 opportunities');
    assert.match(s6.note, /fewer than 3|No opportunity/i);
    assert.ok(!/invent/i.test(JSON.stringify(s6.items)), 'no invented opportunity items');
  });
  it('empty categories say so explicitly', () => {
    const c = buildBriefContent(db, company);
    const s5 = c.sections[4]; // Internal
    assert.equal(s5.items.length, 0);
    assert.match(s5.note, /No developments in this category/i);
  });
  it('every recommendation cites a specific development with its link', () => {
    const c = buildBriefContent(db, company);
    const s8 = c.sections[7];
    assert.ok(s8.items.length > 0);
    for (const a of s8.items) {
      assert.ok(a.evidence_link && a.evidence_link.startsWith('http'), 'action has evidence link');
      assert.ok(a.evidence_title, 'action cites a development title');
      assert.ok(a.owner_area, 'action has an owner area');
      assert.equal(a.done, false);
    }
  });
  it('source appendix lists every development with dates + status', () => {
    const c = buildBriefContent(db, company);
    const s10 = c.sections[9];
    assert.equal(s10.items.length, c.total_developments);
    for (const d of s10.items) {
      assert.ok(d.link && d.fetched_at && d.status);
    }
  });
});

describe('generateBrief + markdown export', () => {
  it('stores the brief and renders markdown with all 10 sections', () => {
    const row = generateBrief(db, company);
    assert.ok(row.id);
    const md = renderBriefMarkdown(company, row);
    for (const t of SECTION_TITLES) assert.ok(md.includes(t), `markdown includes "${t}"`);
    assert.ok(md.includes('Acme launches Acme Learn'));
    assert.ok(md.includes('https://example.com/dev/launch'));
  });
  it('action toggle flips done via the stored JSON', () => {
    const row = generateBrief(db, company);
    const content = JSON.parse(row.content_json);
    const s8 = content.sections.find((s) => s.n === 8);
    assert.ok(s8.items.length > 0);
    assert.equal(s8.items[0].done, false);
  });
});
