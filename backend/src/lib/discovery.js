// Signal Stack — generic source discovery (BUILD_SPEC §discovery).
// NO hard-coded company / competitor / industry names anywhere here: every
// proposed source is derived from the company profile passed in.
import { fetchWithTimeout } from './crawler.js';

export function googleNewsRssUrl(query) {
  return `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-IN&gl=IN&ceid=IN:en`;
}

function resolveUrl(href, base) {
  try { return new URL(href, base).toString(); } catch { return null; }
}

function extractFeedLinks(html, baseUrl) {
  const out = [];
  const re = /<link[^>]+rel=["']alternate["'][^>]*>/gi;
  for (const m of String(html || '').matchAll(re)) {
    const tag = m[0];
    const type = /type=["'](application\/(?:rss|atom)\+xml)["']/i.exec(tag)?.[1] || '';
    const href = /href=["']([^"']+)["']/i.exec(tag)?.[1];
    const title = /title=["']([^"']+)["']/i.exec(tag)?.[1] || '';
    if (!href) continue;
    const url = resolveUrl(href, baseUrl);
    if (url) out.push({ url, title, type });
  }
  return out;
}

function extractBlogPressLinks(html, baseUrl) {
  const out = [];
  const re = /<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  for (const m of String(html || '').matchAll(re)) {
    const href = m[1];
    const text = m[2].replace(/<[^>]+>/g, '').trim();
    if (!/blog|press|news|media|stories|insights/i.test(href) && !/blog|press|news/i.test(text)) continue;
    const url = resolveUrl(href, baseUrl);
    if (!url) continue;
    try {
      const u = new URL(url);
      const base = new URL(baseUrl);
      if (u.hostname !== base.hostname) continue; // same-site only
      if (/\.(css|js|png|jpg|jpeg|svg|ico|pdf)$/i.test(u.pathname)) continue;
      out.push({ url, label: text || u.pathname });
    } catch { /* ignore */ }
  }
  // Dedupe by URL, keep first 3.
  const seen = new Set();
  return out.filter((o) => { if (seen.has(o.url)) return false; seen.add(o.url); return true; }).slice(0, 3);
}

/**
 * Discover candidate sources for a company.
 * @param {object} company - { name, website, industry, context: {products, segments, competitors, industry_keywords, ...} }
 * @param {Array} competitors - [{name, website}] (from the DB; may be empty)
 * @returns {Promise<{homepage: object|null, proposed: Array}>}
 * Proposed sources are NOT saved here; the caller stores them as status 'proposed'.
 */
export async function discoverSources(company, competitors = []) {
  const ctx = company.context || {};
  const proposed = [];
  const seenUrls = new Set();
  const push = (s) => {
    const key = (s.url || '').toLowerCase().replace(/\/$/, '');
    if (!s.url || seenUrls.has(key)) return;
    seenUrls.add(key);
    proposed.push({ ...s, status: 'proposed', interval_hours: 24 });
  };

  let homepage = null;
  if (company.website) {
    try {
      const res = await fetchWithTimeout(company.website, 8000);
      if (res.ok) {
        const html = await res.text();
        const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.trim() || '';
        const desc = /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i.exec(html)?.[1] || '';
        homepage = { url: company.website, title, description: desc };
        for (const feed of extractFeedLinks(html, company.website)) {
          push({
            name: `${company.name} — ${feed.title || 'site feed'}`,
            stype: 'rss', category: 'customer', url: feed.url,
            reason: `RSS/Atom feed declared on the ${company.name} homepage (${feed.type || 'feed'}).`,
          });
        }
        for (const page of extractBlogPressLinks(html, company.website)) {
          push({
            name: `${company.name} — ${page.label || 'blog / press page'}`,
            stype: 'website', category: 'customer', url: page.url,
            reason: `Blog/press page linked from the ${company.name} homepage — track announcements and product news.`,
          });
        }
      }
    } catch {
      homepage = { url: company.website, title: '', description: '', error: 'homepage fetch failed' };
    }
  }

  // Google News RSS search for the company itself.
  push({
    name: `${company.name} — Google News`,
    stype: 'news-search', category: 'market',
    url: googleNewsRssUrl(company.name),
    reason: `Google News RSS search for "${company.name}" — press coverage and announcements.`,
  });

  // Google News RSS search per competitor.
  for (const comp of competitors) {
    const name = typeof comp === 'string' ? comp : comp.name;
    if (!name) continue;
    push({
      name: `${name} — Google News`,
      stype: 'news-search', category: 'competitor',
      url: googleNewsRssUrl(name),
      reason: `Google News RSS search for competitor "${name}".`,
    });
  }

  // Industry-topic Google News searches from the profile's industry keywords.
  const topics = Array.isArray(ctx.industry_keywords) ? ctx.industry_keywords : [];
  const industry = company.industry || '';
  const topicQueries = [...new Set([industry, ...topics])].filter(Boolean).slice(0, 3);
  for (const topic of topicQueries) {
    push({
      name: `${topic} — Google News`,
      stype: 'news-search', category: 'market',
      url: googleNewsRssUrl(topic),
      reason: `Google News RSS search for industry topic "${topic}".`,
    });
  }

  return { homepage, proposed };
}
