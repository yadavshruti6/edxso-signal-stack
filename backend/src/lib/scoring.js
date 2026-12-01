// Signal Stack — deterministic scoring (BUILD_SPEC §Scoring).
// Every score is a pure, documented function of the item text + profile terms.
// Scores are signals, never proof of truth: credibility / evidence_strength are
// stored separately and shown in the brief appendix.
//
//   priority = round(0.4*relevance + 0.35*impact + 0.25*urgency)
//   impact   = 0.5*typeSignal + 0.3*credibility + 0.2*evidence
//   urgency  = 0.5*recency + 0.5*impact

const OPPORTUNITY_KEYWORDS = [
  'launch', 'launches', 'launched', 'partnership', 'partners with', 'funding',
  'raises', 'raised', 'growth', 'grows', 'expansion', 'expands', 'new feature',
  'new product', 'new programme', 'new program', 'opens new', 'record growth',
  'surge', 'milestone', 'wins', 'award', 'hiring spree',
];
const THREAT_KEYWORDS = [
  'price cut', 'price drop', 'cuts price', 'regulation', 'regulatory', 'regulator',
  'layoffs', 'lays off', 'job cuts', 'outage', 'downtime', 'breach', 'data leak',
  'negative', 'complaint', 'complaints', 'slump', 'decline', 'falls', 'plunge',
  'fine', 'fined', 'penalty', 'ban', 'banned', 'lawsuit', 'sues', 'sued',
  'fraud', 'scam', 'probe', 'investigation', 'shutdown', 'shuts down', 'crisis',
  'backlash', 'criticism', 'warning', 'recall',
];

// Title-keyword -> typeSignal (0-100). Highest matching signal wins.
const TYPE_SIGNALS = [
  [/launch|launches|launched|unveil|introduc/i, 90],
  [/acqui|merger|merges with/i, 85],
  [/pricing|price|discount|fee hike|raises price/i, 85],
  [/funding|raises \$|raised \$|investment|invests/i, 75],
  [/partnership|partners with|collaborat|tie-up|alliance/i, 80],
  [/regulation|regulatory|regulator|new rule|compliance|ban/i, 80],
  [/layoff|job cut|fires|workforce cut/i, 70],
  [/complaint|complaints|backlash|criticism|negative/i, 60],
  [/review|rated|rating/i, 55],
];

// Tier-1 press hosts (credibility 80). Official company hosts score 90,
// aggregators (incl. Google News) 60, community/forums 50, internal 55.
const TIER1_HOSTS = [
  'reuters.com', 'bloomberg.com', 'economictimes.indiatimes.com',
  'timesofindia.indiatimes.com', 'livemint.com', 'moneycontrol.com',
  'techcrunch.com', 'theverge.com', 'forbes.com', 'ft.com', 'wsj.com',
  'nytimes.com', 'thehindu.com', 'indianexpress.com', 'businesstoday.in',
  'inc42.com', 'yourstory.com', 'entrackr.com', 'cnbc.com', 'bbc.com',
  'hindustantimes.com', 'ndtv.com', 'theguardian.com', 'wired.com',
  'techinasia.com', 'dealstreetasia.com', 'analyticsindiamag.com',
];
const COMMUNITY_HOSTS = [
  'reddit.com', 'quora.com', 'medium.com', 'dev.to', 'hackernews',
  'news.ycombinator.com', 'x.com', 'twitter.com', 'linkedin.com',
];

export function hostOf(url) {
  try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; }
}

export function containsAny(text, keywords) {
  const t = (text || '').toLowerCase();
  return keywords.some((k) => t.includes(k.toLowerCase()));
}

/** Build the term profile used for relevance, from the company profile + context. */
export function buildTerms(profile = {}) {
  const ctx = profile.context || {};
  const list = (v) => (Array.isArray(v) ? v : v ? [v] : []).map((s) => String(s)).filter(Boolean);
  return {
    companyName: profile.name || '',
    products: list(ctx.products || ctx.product_names),
    segments: list(ctx.segments),
    competitors: list(ctx.competitors || []).map((c) => (typeof c === 'string' ? c : c.name)).filter(Boolean),
    industryKeywords: list(ctx.industry_keywords || ctx.industryKeywords),
    problemKeywords: list(ctx.problem_keywords || ctx.problemKeywords),
    industry: profile.industry || '',
  };
}

function countMatches(text, keywords) {
  const t = (text || '').toLowerCase();
  let n = 0;
  for (const k of keywords) {
    if (k && t.includes(String(k).toLowerCase())) n += 1;
  }
  return n;
}

/**
 * relevance 0-100: 40 if the item matches the company/industry domain at all,
 * + up to 60 from term overlap (company name 25, product 15 each max 30,
 * competitor 15, industry keyword 5 each max 15, customer-problem keywords 10).
 */
export function scoreRelevance(item, terms) {
  const text = `${item.title || ''} ${item.snippet || ''}`;
  const t = text.toLowerCase();
  const domainHit =
    (terms.companyName && t.includes(terms.companyName.toLowerCase())) ||
    (terms.industry && t.includes(terms.industry.toLowerCase())) ||
    countMatches(text, terms.industryKeywords) > 0 ||
    countMatches(text, terms.competitors) > 0 ||
    countMatches(text, terms.products) > 0;
  if (!domainHit) return 0;
  let score = 40;
  if (terms.companyName && t.includes(terms.companyName.toLowerCase())) score += 25;
  score += Math.min(30, countMatches(text, terms.products) * 15);
  if (countMatches(text, terms.competitors) > 0) score += 15;
  score += Math.min(15, countMatches(text, terms.industryKeywords) * 5);
  if (countMatches(text, terms.problemKeywords) > 0) score += 10;
  return Math.min(100, score);
}

/** typeSignal 0-100 from title keywords (highest matching signal wins). */
export function typeSignal(item) {
  const text = `${item.title || ''} ${item.snippet || ''}`;
  let best = 40;
  for (const [re, val] of TYPE_SIGNALS) {
    if (re.test(text) && val > best) best = val;
  }
  return best;
}

/** credibility 0-100 from the source: official 90, tier-1 press 80, aggregator 60, community 50, internal 55. */
export function credibilityFor(source = {}, company = {}) {
  if (source.stype === 'internal') return 55;
  const host = hostOf(source.url || '');
  if (!host) return 60;
  const companyHost = hostOf(company.website || '');
  if (companyHost && (host === companyHost || host.endsWith(`.${companyHost}`))) return 90;
  if (host.includes('news.google.com')) return 60; // aggregator
  if (TIER1_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) return 80;
  if (COMMUNITY_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) return 50;
  return 60; // other press / aggregator default
}

/** evidence_strength 0-100: full text 90, snippet 60. */
export function evidenceStrength(item) {
  const len = (item.snippet || '').length;
  return len >= 900 ? 90 : 60;
}

/** impact 0-100 = 0.5*typeSignal + 0.3*credibility + 0.2*evidence. */
export function scoreImpact(item, credibility, evidence) {
  return Math.round(0.5 * typeSignal(item) + 0.3 * credibility + 0.2 * evidence);
}

export function recencyScore(publishedAt, now = new Date()) {
  if (!publishedAt) return 30; // unknown date
  const d = new Date(publishedAt);
  if (Number.isNaN(d.getTime())) return 30;
  const ageMs = now.getTime() - d.getTime();
  if (ageMs < 0) return 95; // future-dated (clock skew) — treat as fresh
  const day = 24 * 60 * 60 * 1000;
  if (ageMs < day) return 95;
  if (ageMs < 7 * day) return 70;
  if (ageMs < 30 * day) return 40;
  return 20;
}

/** urgency 0-100 = 0.5*recency + 0.5*impact. */
export function scoreUrgency(item, impact, now = new Date()) {
  return Math.round(0.5 * recencyScore(item.published_at || item.publishedAt, now) + 0.5 * impact);
}

export function classifyDtype(item) {
  const text = `${item.title || ''} ${item.snippet || ''}`;
  if (containsAny(text, THREAT_KEYWORDS)) return 'threat';
  if (containsAny(text, OPPORTUNITY_KEYWORDS)) return 'opportunity';
  return 'neutral';
}

function businessAreaFor(item) {
  const text = `${item.title || ''} ${item.snippet || ''}`.toLowerCase();
  if (/pricing|price|fee|cost|discount/.test(text)) return 'Pricing';
  if (/hiring|jobs|layoff|workforce|talent/.test(text)) return 'People';
  if (/regulation|regulatory|compliance|legal|fine|ban/.test(text)) return 'Legal & Compliance';
  if (/product|feature|launch|app|platform/.test(text)) return 'Product';
  if (/funding|revenue|profit|valuation|ipo|market share/.test(text)) return 'Finance & Growth';
  if (/customer|user|review|complaint|support/.test(text)) return 'Customer Experience';
  if (/competitor|rival/.test(text)) return 'Competitive Strategy';
  return 'Strategy';
}

export function whyItMatters(item, dtype, companyName) {
  const title = (item.title || '').trim();
  if (dtype === 'opportunity') {
    return `Signals a positive development relevant to ${companyName || 'the company'}: "${title}". Worth evaluating for a fast response.`;
  }
  if (dtype === 'threat') {
    return `Signals a risk relevant to ${companyName || 'the company'}: "${title}". Exposure should be assessed before it spreads.`;
  }
  return `A development in ${companyName || 'the company'}'s space: "${title}". Relevant context for planning, even if no immediate action is needed.`;
}

export function suggestedAction(item, dtype, businessArea) {
  if (dtype === 'opportunity') {
    return `Evaluate within 3 days and draft a response or position; assign an owner in ${businessArea}.`;
  }
  if (dtype === 'threat') {
    return `Assess exposure and prepare a mitigation within 48 hours; assign an owner in ${businessArea}.`;
  }
  return `Monitor and log for the next brief; no immediate action in ${businessArea}.`;
}

/**
 * Full deterministic scoring for one crawled/uploaded item.
 * Returns everything the developments row needs (except identity fields).
 */
export function scoreDevelopment(item, profile = {}, source = {}, now = new Date()) {
  const terms = buildTerms(profile);
  const dtype = classifyDtype(item);
  const relevance = scoreRelevance(item, terms);
  const credibility = credibilityFor(source, profile);
  const evidence = evidenceStrength(item);
  const impact = scoreImpact(item, credibility, evidence);
  const urgency = scoreUrgency(item, impact, now);
  const priority = Math.round(0.4 * relevance + 0.35 * impact + 0.25 * urgency);
  const businessArea = businessAreaFor(item);
  return {
    dtype,
    relevance,
    impact,
    urgency,
    priority,
    credibility,
    evidence_strength: evidence,
    business_area: businessArea,
    why_it_matters: whyItMatters(item, dtype, profile.name),
    suggested_action: suggestedAction(item, dtype, businessArea),
  };
}
