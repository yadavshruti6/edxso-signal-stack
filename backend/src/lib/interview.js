// Signal Stack — adaptive 10-question interview engine (BUILD_SPEC §Interview).
// Template bank: 10 topics, exactly 10 questions per interview.
// Types: free-text x6 (topics 1,3,4,7,8,9), selection x2 (topics 2,5 — options
// from the profile's segments / competitor lists), ranking x2 (topics 6,10).
// Adaptivity: each next question is parameterised by previous answers
// (a competitor named in Q5 is referenced in Q6; a problem named in Q3 is
// referenced in Q7). Optional follow-ups are labelled and never counted.

const STOPWORDS = new Set(
  ('the a an and or of to in for on with is are was were be been it its this that ' +
   'we our us you your they their he she his her at by from as not no do does did ' +
   'will would can could should may might have has had i me my we').split(' '),
);

export const TOPICS = [
  {
    id: 1, topic: 'business lines / revenue', qtype: 'free-text',
    variants: [
      'What does {company} sell today, and which product or service brings in the most revenue?',
      'Describe {company}\'s main business lines. Which one matters most to revenue right now?',
    ],
  },
  {
    id: 2, topic: 'highest-value segments', qtype: 'selection',
    variants: [
      'Which customer segment is most valuable to {company} right now? (pick one)',
      'Of these segments, which should {company} prioritise most over the next year? (pick one)',
    ],
  },
  {
    id: 3, topic: 'customer problems / unmet needs', qtype: 'free-text',
    variants: [
      'What is the biggest unsolved problem your customers face that {company} could help with?',
      'What do customers complain about most — in your market, not just about {company}?',
    ],
  },
  {
    id: 4, topic: 'why customers choose us', qtype: 'free-text',
    variants: [
      'Why do customers choose {company} over the alternatives available to them?',
      'What is the single strongest reason a customer picks {company} instead of a competitor?',
    ],
  },
  {
    id: 5, topic: 'competitors / substitutes', qtype: 'selection',
    variants: [
      'Which competitor or substitute worries you most for {company}? (pick one)',
      'If {company} lost a customer tomorrow, which competitor would most likely win them? (pick one)',
    ],
  },
  {
    id: 6, topic: 'industry / market changes', qtype: 'ranking',
    variants: [
      'Rank these industry changes by how much they will affect {company} in the next 12 months (1 = biggest impact).',
      'Rank these market shifts by expected impact on {company} (1 = biggest impact).',
    ],
  },
  {
    id: 7, topic: 'material developments', qtype: 'free-text',
    variants: [
      'What kind of news — about competitors, regulation, pricing or technology — would materially change {company}\'s plans if it happened tomorrow?',
      'Which recent or expected development in your industry matters most to {company}, and why?',
    ],
  },
  {
    id: 8, topic: 'growth priorities 6–12m', qtype: 'free-text',
    variants: [
      'What are {company}\'s top growth priorities for the next 6–12 months?',
      'If {company} could only achieve one thing in the next year, what should it be?',
    ],
  },
  {
    id: 9, topic: 'internal information', qtype: 'free-text',
    variants: [
      'What internal information (sales, support tickets, usage data, hiring) should the weekly brief track for {company}?',
      'What internal signals would tell you early that something is going wrong at {company}?',
    ],
  },
  {
    id: 10, topic: 'decisions to support', qtype: 'ranking',
    variants: [
      'Rank these decisions by how much the weekly brief should help {company} with them (1 = most important).',
      'Rank what the Monday brief should help you decide first for {company} (1 = most important).',
    ],
  },
];

function fill(template, company, extra = {}) {
  const ctx = company.context || {};
  return template
    .replaceAll('{company}', company.name || 'the company')
    .replaceAll('{industry}', company.industry || 'your industry')
    .replaceAll('{product}', (ctx.products || [])[0] || 'your main product')
    .replaceAll('{segment}', (ctx.segments || [])[0] || 'your customers')
    .replaceAll('{competitor}', (ctx.competitors || [])[0] || 'your main competitor')
    .replaceAll('{problem}', extra.problem || 'the problem you mentioned')
    .replaceAll('{namedCompetitor}', extra.namedCompetitor || (ctx.competitors || [])[0] || 'that competitor');
}

/** Fallback options built from the description keywords when the profile has no list. */
function descriptionKeywords(company, n = 4) {
  const words = String(company.description || '')
    .toLowerCase().replace(/[^a-z\s]/g, ' ')
    .split(/\s+/).filter((w) => w.length >= 5 && !STOPWORDS.has(w));
  const freq = new Map();
  for (const w of words) freq.set(w, (freq.get(w) || 0) + 1);
  return [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([w]) => w);
}

export function optionsForTopic(topicId, company) {
  const ctx = company.context || {};
  const segments = (ctx.segments || []).map(String).filter(Boolean);
  const competitors = (ctx.competitors || []).map((c) => (typeof c === 'string' ? c : c.name)).filter(Boolean);
  const industryKeywords = (ctx.industry_keywords || []).map(String).filter(Boolean);
  const products = (ctx.products || []).map(String).filter(Boolean);

  switch (topicId) {
    case 2: {
      if (segments.length) return segments;
      const kw = descriptionKeywords(company);
      return kw.length ? kw.map((k) => `${k} customers`) : ['New customers', 'Existing customers', 'Enterprise customers', 'Small-business customers'];
    }
    case 5: {
      if (competitors.length) return [...competitors, 'A new entrant / startup', 'Doing nothing (customers stay put)'];
      return ['The largest incumbent in the market', 'A fast-growing startup', 'A low-cost substitute', 'Customers doing nothing'];
    }
    case 6: {
      const base = industryKeywords.slice(0, 3);
      const opts = base.map((k) => `Changes in ${k}`);
      opts.push('New regulation or compliance requirements', 'A major competitor launch or price change');
      while (opts.length < 4) opts.push('Shifts in customer buying behaviour');
      return [...new Set(opts)].slice(0, 5);
    }
    case 10: {
      const opts = [
        products[0] ? `Where to invest in ${products[0]}` : 'Where to invest in the core product',
        'Which customer segment to prioritise',
        'How to respond to the biggest competitor move',
        'Whether to change pricing',
        'What to build or launch next',
      ];
      return opts.slice(0, 5);
    }
    default:
      return [];
  }
}

/**
 * Adaptivity: parameterise the next question with previous answers.
 * - If Q5 (competitors) named a competitor not in the profile, Q6 references it.
 * - If Q3 (customer problems) named a problem, Q7 references it.
 * - If Q2 named a segment, Q8 references it.
 */
export function adaptivityContext(company, answeredSoFar) {
  const extra = {};
  const byOrd = new Map(answeredSoFar.map((a) => [a.ord, a.answer || '']));
  const q5 = byOrd.get(5) || '';
  const knownCompetitors = (company.context?.competitors || []).map((c) => String(typeof c === 'string' ? c : c.name).toLowerCase());
  const named = q5.split(/[,;]/).map((s) => s.trim()).find((s) => s.length > 2 && !knownCompetitors.some((k) => k && s.toLowerCase().includes(k)));
  if (named) extra.namedCompetitor = named;
  const q3 = byOrd.get(3) || '';
  if (q3.trim().length > 8) extra.problem = q3.trim().split(/[.;]/)[0].slice(0, 80);
  const q2 = byOrd.get(2) || '';
  if (q2.trim().length > 2) extra.segment = q2.trim().slice(0, 60);
  return extra;
}

/** Generate the full set of exactly 10 questions for a company. */
export function generateQuestions(company, answeredSoFar = []) {
  const extra = adaptivityContext(company, answeredSoFar);
  return TOPICS.map((t, i) => {
    const variant = t.variants[i % t.variants.length];
    let text = fill(variant, company, extra);
    // Adaptive references: Q6 names the competitor from Q5, Q7 the problem from Q3.
    if (t.id === 6 && extra.namedCompetitor) {
      text += ` (In particular: how would a move by ${extra.namedCompetitor} change your ranking?)`;
    }
    if (t.id === 7 && extra.problem) {
      text += ` (For example, a development that makes "${extra.problem}" worse — or solves it.)`;
    }
    return {
      ord: t.id,
      text,
      qtype: t.qtype,
      topic: t.topic,
      options: t.qtype === 'free-text' ? [] : optionsForTopic(t.id, company),
    };
  });
}

/**
 * One-at-a-time generation: given the company + answers so far, return the
 * NEXT question (ord = answered count + 1), parameterised by previous answers.
 * Returns null when all 10 have been asked.
 */
export function nextQuestion(company, answeredSoFar = []) {
  const asked = answeredSoFar.length;
  if (asked >= 10) return null;
  const all = generateQuestions(company, answeredSoFar);
  return all[asked];
}

/** One optional follow-up prompt after an answer (labelled; never counted). */
export function followUpFor(question, answer) {
  if (!answer || String(answer).trim().length < 3) return null;
  const map = {
    1: 'Optional follow-up — does not count toward the 10: which of those business lines is growing fastest, and why?',
    2: 'Optional follow-up — does not count toward the 10: what makes that segment more valuable than the others?',
    3: 'Optional follow-up — does not count toward the 10: have customers tried to solve this themselves? How?',
    4: 'Optional follow-up — does not count toward the 10: is that advantage getting stronger or weaker?',
    5: 'Optional follow-up — does not count toward the 10: what would that competitor have to do to win decisively?',
    6: 'Optional follow-up — does not count toward the 10: which of these changes are you least prepared for?',
    7: 'Optional follow-up — does not count toward the 10: how quickly would you need to know if that happened?',
    8: 'Optional follow-up — does not count toward the 10: what would block that priority?',
    9: 'Optional follow-up — does not count toward the 10: who inside the company owns that information today?',
    10: 'Optional follow-up — does not count toward the 10: what information would make that decision easier?',
  };
  return map[question.ord] || null;
}

/**
 * Extract terms from completed interview answers into company context:
 * competitor names mentioned, problem keywords, segment names.
 * Merged into context_json by the caller.
 */
export function extractTerms(company, qaPairs) {
  const ctx = company.context || {};
  const knownCompetitors = (ctx.competitors || []).map((c) => (typeof c === 'string' ? c : c.name)).filter(Boolean);
  const allText = qaPairs.map((p) => p.answer || '').join(' ');
  const mentionedCompetitors = knownCompetitors.filter((c) => allText.toLowerCase().includes(String(c).toLowerCase()));
  // Named competitor from Q5 that is not yet in the profile.
  const q5 = qaPairs.find((p) => p.ord === 5)?.answer || '';
  const extra = q5.split(/[,;]/).map((s) => s.trim()).filter((s) => s.length > 2 && !mentionedCompetitors.some((m) => s.toLowerCase().includes(String(m).toLowerCase())));
  const words = allText.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 5 && !STOPWORDS.has(w));
  const freq = new Map();
  for (const w of words) freq.set(w, (freq.get(w) || 0) + 1);
  const problemKeywords = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([w]) => w);
  return {
    competitors_mentioned: mentionedCompetitors,
    new_competitors_named: extra.slice(0, 3),
    problem_keywords: problemKeywords,
  };
}

/** Transcript export: JSON structure + Markdown rendering. */
export function transcriptToMarkdown(company, qaPairs) {
  const lines = [
    `# Interview transcript — ${company.name}`,
    '',
    `Company: ${company.name}${company.website ? ` (${company.website})` : ''}`,
    `Industry: ${company.industry || '—'}`,
    `Exported: ${new Date().toISOString()}`,
    '',
  ];
  for (const p of qaPairs) {
    lines.push(`## Q${p.ord}. ${p.text}`);
    lines.push('');
    lines.push(`**Topic:** ${p.topic} · **Type:** ${p.qtype}`);
    lines.push('');
    if (p.skipped) lines.push('_Skipped._');
    else lines.push(String(p.answer || '').trim() || '_No answer recorded._');
    if (p.follow_up) { lines.push(''); lines.push(`> Optional follow-up: ${p.follow_up}`); }
    lines.push('');
  }
  return lines.join('\n');
}
