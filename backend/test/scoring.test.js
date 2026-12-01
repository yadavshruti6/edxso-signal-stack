// Scoring unit tests — deterministic formula from BUILD_SPEC §Scoring.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  scoreRelevance, scoreImpact, scoreUrgency, scoreDevelopment,
  classifyDtype, typeSignal, credibilityFor, recencyScore, buildTerms,
} from '../src/lib/scoring.js';

const profile = {
  name: 'Acme',
  industry: 'EdTech',
  context: {
    products: ['Acme Learn', 'Acme Mentor'],
    segments: ['undergraduate students', 'working professionals'],
    competitors: ['RivalEdu', 'StudyHub'],
    industry_keywords: ['edtech', 'online learning', 'higher education'],
    problem_keywords: ['expensive counselling', 'unverified agents'],
  },
};

describe('relevance', () => {
  it('scores 0 when the item matches no domain term at all', () => {
    assert.equal(scoreRelevance({ title: 'Local football club wins derby', snippet: 'a great match' }, buildTerms(profile)), 0);
  });
  it('gives 40 base + 25 for the company name', () => {
    const s = scoreRelevance({ title: 'Acme reports quarterly results', snippet: '' }, buildTerms(profile));
    assert.equal(s, 65);
  });
  it('caps at 100 with heavy term overlap', () => {
    const s = scoreRelevance({
      title: 'Acme launches Acme Learn for undergraduate students',
      snippet: 'edtech online learning higher education RivalEdu expensive counselling Acme Mentor',
    }, buildTerms(profile));
    assert.equal(s, 100);
  });
  it('adds competitor +15 and industry keyword +5 each (max 15)', () => {
    const s = scoreRelevance({ title: 'RivalEdu enters edtech online learning', snippet: 'higher education' }, buildTerms(profile));
    assert.equal(s, 40 + 15 + 15);
  });
});

describe('impact / urgency / priority', () => {
  it('typeSignal: launch = 90, else 40', () => {
    assert.equal(typeSignal({ title: 'Acme launches new feature', snippet: '' }), 90);
    assert.equal(typeSignal({ title: 'A quiet Tuesday note', snippet: '' }), 40);
  });
  it('impact = 0.5*type + 0.3*credibility + 0.2*evidence', () => {
    // launch (90), credibility 80, evidence 60 -> 45+24+12 = 81
    assert.equal(scoreImpact({ title: 'Acme launches X', snippet: '' }, 80, 60), 81);
  });
  it('recency: <24h 95, <7d 70, <30d 40, older 20, unknown 30', () => {
    const now = new Date('2026-12-01T12:00:00Z');
    assert.equal(recencyScore('2026-12-01T06:00:00Z', now), 95);
    assert.equal(recencyScore('2026-11-28T12:00:00Z', now), 70);
    assert.equal(recencyScore('2026-11-15T12:00:00Z', now), 40);
    assert.equal(recencyScore('2026-09-01T12:00:00Z', now), 20);
    assert.equal(recencyScore(null, now), 30);
    assert.equal(recencyScore('not-a-date', now), 30);
  });
  it('urgency = 0.5*recency + 0.5*impact', () => {
    const u = scoreUrgency({ published_at: '2026-12-01T06:00:00Z' }, 80, new Date('2026-12-01T12:00:00Z'));
    assert.equal(u, Math.round(0.5 * 95 + 0.5 * 80));
  });
  it('priority = round(0.4*relevance + 0.35*impact + 0.25*urgency), all in 0..100', () => {
    const r = scoreDevelopment(
      { title: 'Acme launches Acme Learn', snippet: 'edtech expansion for undergraduate students', published_at: new Date().toISOString() },
      profile, { stype: 'rss', url: 'https://techcrunch.com/acme' }, new Date(),
    );
    assert.equal(r.dtype, 'opportunity');
    assert.equal(r.priority, Math.round(0.4 * r.relevance + 0.35 * r.impact + 0.25 * r.urgency));
    for (const k of ['relevance', 'impact', 'urgency', 'priority', 'credibility', 'evidence_strength']) {
      assert.ok(r[k] >= 0 && r[k] <= 100, `${k} in range`);
    }
    assert.ok(r.why_it_matters.length > 0 && r.suggested_action.length > 0);
  });
});

describe('dtype classification', () => {
  it('opportunity on launch/partnership/funding/growth', () => {
    assert.equal(classifyDtype({ title: 'Acme announces funding round', snippet: '' }), 'opportunity');
    assert.equal(classifyDtype({ title: 'Acme partnership with university', snippet: '' }), 'opportunity');
  });
  it('threat on regulation/layoffs/complaint', () => {
    assert.equal(classifyDtype({ title: 'Regulator fines Acme', snippet: '' }), 'threat');
    assert.equal(classifyDtype({ title: 'Acme lays off staff', snippet: '' }), 'threat');
  });
  it('neutral otherwise', () => {
    assert.equal(classifyDtype({ title: 'Acme office opens in a new city', snippet: 'routine update' }), 'neutral');
  });
});

describe('credibility', () => {
  it('official company host = 90', () => {
    assert.equal(credibilityFor({ stype: 'website', url: 'https://acme.example/blog' }, { website: 'https://acme.example' }), 90);
  });
  it('tier-1 press = 80, aggregator (Google News) = 60, internal = 55', () => {
    assert.equal(credibilityFor({ stype: 'rss', url: 'https://www.reuters.com/x' }, profile), 80);
    assert.equal(credibilityFor({ stype: 'news-search', url: 'https://news.google.com/rss/search?q=x' }, profile), 60);
    assert.equal(credibilityFor({ stype: 'internal' }, profile), 55);
  });
});
