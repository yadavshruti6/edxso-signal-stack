// Interview engine unit tests: exactly 10, type counts, company-specific options.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  generateQuestions, nextQuestion, followUpFor, extractTerms, transcriptToMarkdown, TOPICS,
} from '../src/lib/interview.js';

const company = {
  name: 'Acme',
  industry: 'EdTech',
  website: 'https://acme.example',
  context: {
    products: ['Acme Learn'],
    segments: ['undergraduate students', 'working professionals'],
    competitors: ['RivalEdu', 'StudyHub'],
    industry_keywords: ['edtech', 'online learning'],
    problem_keywords: ['expensive counselling'],
  },
};

describe('generateQuestions', () => {
  it('returns exactly 10 questions, one per topic', () => {
    const qs = generateQuestions(company);
    assert.equal(qs.length, 10);
    assert.deepEqual(qs.map((q) => q.ord), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    assert.deepEqual(qs.map((q) => q.topic), TOPICS.map((t) => t.topic));
  });
  it('type counts: 6 free-text, 2 selection, 2 ranking', () => {
    const qs = generateQuestions(company);
    const counts = qs.reduce((m, q) => { m[q.qtype] = (m[q.qtype] || 0) + 1; return m; }, {});
    assert.equal(counts['free-text'], 6);
    assert.equal(counts.selection, 2);
    assert.equal(counts.ranking, 2);
  });
  it('selection options come from the profile segments / competitor lists', () => {
    const qs = generateQuestions(company);
    const q2 = qs.find((q) => q.ord === 2);
    assert.deepEqual(q2.options, ['undergraduate students', 'working professionals']);
    const q5 = qs.find((q) => q.ord === 5);
    assert.ok(q5.options.includes('RivalEdu') && q5.options.includes('StudyHub'));
  });
  it('ranking questions have 4–5 options', () => {
    const qs = generateQuestions(company);
    for (const ord of [6, 10]) {
      const q = qs.find((x) => x.ord === ord);
      assert.ok(q.options.length >= 4 && q.options.length <= 5, `Q${ord} options ${q.options.length}`);
    }
  });
  it('falls back to company-framed generic options when the profile has no lists', () => {
    const bare = { name: 'NewCo', industry: 'FinTech', description: 'NewCo builds payments infrastructure for merchants and lenders.' };
    const qs = generateQuestions(bare);
    assert.equal(qs.length, 10);
    const q2 = qs.find((q) => q.ord === 2);
    assert.ok(q2.options.length >= 2, 'Q2 still has options');
    const q5 = qs.find((q) => q.ord === 5);
    assert.ok(q5.options.length >= 2, 'Q5 still has options');
    // No other company's name leaks into the questions.
    assert.ok(!JSON.stringify(qs).includes('Acme'));
  });
  it('questions are parameterised with the company name', () => {
    const qs = generateQuestions(company);
    assert.ok(qs.every((q) => q.text.includes('Acme')));
  });
});

describe('nextQuestion (one-at-a-time + adaptivity)', () => {
  it('returns Q1 first, then Q2, and null after 10', () => {
    assert.equal(nextQuestion(company, []).ord, 1);
    assert.equal(nextQuestion(company, [{ ord: 1, answer: 'x' }]).ord, 2);
    const ten = Array.from({ length: 10 }, (_, i) => ({ ord: i + 1, answer: 'a' }));
    assert.equal(nextQuestion(company, ten), null);
  });
  it('Q6 references a competitor named in Q5 that is not in the profile', () => {
    const answered = [
      { ord: 1, answer: 'Acme Learn' }, { ord: 2, answer: 'undergraduate students' },
      { ord: 3, answer: 'counselling is expensive' }, { ord: 4, answer: 'trust' },
      { ord: 5, answer: 'NewRival' },
    ];
    const q6 = nextQuestion(company, answered);
    assert.equal(q6.ord, 6);
    assert.ok(q6.text.includes('NewRival'), 'Q6 references the newly named competitor');
  });
  it('Q7 references the problem named in Q3', () => {
    const answered = [
      { ord: 1, answer: 'Acme Learn' }, { ord: 2, answer: 'undergraduate students' },
      { ord: 3, answer: 'students cannot find trustworthy counsellors' },
      { ord: 4, answer: 'trust' }, { ord: 5, answer: 'RivalEdu' }, { ord: 6, answer: '1,2,3' },
    ];
    const q7 = nextQuestion(company, answered);
    assert.equal(q7.ord, 7);
    assert.ok(q7.text.includes('trustworthy counsellors'), 'Q7 references the Q3 problem');
  });
});

describe('follow-ups and transcript', () => {
  it('followUpFor returns a labelled optional follow-up, or null for empty answers', () => {
    const qs = generateQuestions(company);
    const fu = followUpFor(qs[0], 'Acme Learn is the main product');
    assert.ok(fu.startsWith('Optional follow-up'));
    assert.equal(followUpFor(qs[0], ''), null);
  });
  it('extractTerms finds mentioned competitors and problem keywords', () => {
    const qa = [
      { ord: 3, answer: 'counselling is expensive and agents are unverified' },
      { ord: 5, answer: 'RivalEdu' },
    ];
    const terms = extractTerms(company, qa);
    assert.ok(terms.competitors_mentioned.includes('RivalEdu'));
    assert.ok(terms.problem_keywords.includes('counselling') || terms.problem_keywords.includes('expensive'));
  });
  it('transcriptToMarkdown renders all 10 Q&As', () => {
    const qs = generateQuestions(company);
    const qa = qs.map((q) => ({ ...q, answer: q.qtype === 'free-text' ? 'sample answer' : q.options[0] || '', skipped: false }));
    const md = transcriptToMarkdown(company, qa);
    assert.ok(md.includes('# Interview transcript — Acme'));
    assert.ok(md.includes('## Q10.'));
    assert.ok(md.includes('sample answer'));
  });
});
