// Signal Stack — crawler (BUILD_SPEC §Crawler).
// Real fetching only. NEVER fabricates an item when a fetch fails: failures are
// recorded in source_runs (status failed + http_status/error) and shown in the UI.
import { createHash } from 'node:crypto';
import { XMLParser } from 'fast-xml-parser';
import { nowIso } from '../db.js';
import { scoreDevelopment } from './scoring.js';

export const USER_AGENT = 'SignalStackBot/1.0 (edu demo; contact shrutiyadav7861@gmail.com)';
export const FETCH_TIMEOUT_MS = 10000;
export const GAP_MS = 500;
export const MAX_RETRIES = 2;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function fetchWithTimeout(url, timeoutMs = FETCH_TIMEOUT_MS) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': USER_AGENT, Accept: '*/*' },
      redirect: 'follow',
    });
    return res;
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------- robots.txt
// One fetch per host, cached for the process lifetime. Parse Disallow lines
// for the "*" group and for our own UA group; skip disallowed URLs and log it.
const robotsCache = new Map(); // host -> { disallow: string[], fetchedAt }

export function parseRobotsTxt(txt) {
  const groups = []; // { agents: string[], disallow: string[] }
  let current = null;
  for (const raw of String(txt || '').split(/\r?\n/)) {
    const line = raw.split('#')[0].trim();
    if (!line) continue;
    const [keyRaw, ...rest] = line.split(':');
    const key = (keyRaw || '').trim().toLowerCase();
    const value = rest.join(':').trim();
    if (key === 'user-agent') {
      if (!current || current.disallow.length > 0) {
        current = { agents: [], disallow: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
    } else if (key === 'disallow' && current) {
      if (value) current.disallow.push(value);
    }
  }
  const out = [];
  for (const g of groups) {
    if (g.agents.includes('*') || g.agents.includes('signalstackbot')) out.push(...g.disallow);
  }
  return [...new Set(out)];
}

export async function robotsAllows(url) {
  let host;
  try { host = new URL(url).hostname.toLowerCase(); } catch { return { allowed: true, reason: null }; }
  if (!robotsCache.has(host)) {
    let disallow = [];
    try {
      const res = await fetchWithTimeout(`https://${host}/robots.txt`, 5000);
      if (res.ok) disallow = parseRobotsTxt(await res.text());
    } catch {
      disallow = []; // robots.txt unreachable -> allow (fail open, per convention)
    }
    robotsCache.set(host, { disallow, fetchedAt: Date.now() });
  }
  const { disallow } = robotsCache.get(host);
  let path;
  try { path = new URL(url).pathname + new URL(url).search; } catch { path = '/'; }
  const hit = disallow.find((d) => d !== '/' ? path.startsWith(d) : path === '/');
  if (hit) return { allowed: false, reason: `robots.txt disallows path prefix "${hit}" for this host` };
  return { allowed: true, reason: null };
}

export function clearRobotsCache() { robotsCache.clear(); }

// ------------------------------------------------------------------ parsing
const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  isArray: (name) => ['item', 'entry', 'link'].includes(name),
  trimValues: true,
  // v5 stopNodes use TagPath syntax: "..tag" = tag anywhere. Keeps HTML-bearing
  // fields (description/content/summary/title) as raw strings so stripHtml()
  // can clean them, instead of v5 parsing nested HTML tags into objects.
  stopNodes: ['..description', '..content:encoded', '..content', '..summary', '..title'],
});

export function stripHtml(s) {
  return String(s || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function asText(v) {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return v.map(asText).join(' ');
  if (typeof v === 'object') {
    // fast-xml-parser v5 parses nested HTML tags (e.g. <description><p>…</p></description>)
    // as child objects; walk them in document order and join all text nodes.
    return Object.entries(v)
      .filter(([k]) => !k.startsWith('@_'))
      .map(([, val]) => asText(val))
      .filter(Boolean)
      .join(' ');
  }
  return String(v);
}

function linkOf(item) {
  const raw = item.link;
  if (typeof raw === 'string') return raw.trim();
  if (Array.isArray(raw)) {
    const alt = raw.find((l) => l && (l['@_rel'] === 'alternate' || !l['@_rel']));
    const picked = alt || raw[0];
    if (typeof picked === 'string') return picked.trim();
    if (picked && picked['@_href']) return String(picked['@_href']).trim();
  }
  if (raw && typeof raw === 'object' && raw['@_href']) return String(raw['@_href']).trim();
  return '';
}

function dateOf(item) {
  const raw = item.pubDate || item.published || item.updated || item['dc:date'] || '';
  const d = new Date(String(raw).trim());
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Parse an RSS 2.0 / Atom feed string into normalised items. Pure function. */
export function parseRss(xml) {
  const doc = xmlParser.parse(String(xml || ''));
  const channel = doc.rss?.channel || doc.feed || {};
  const rawItems = channel.item || channel.entry || [];
  const items = [];
  for (const it of rawItems) {
    const title = stripHtml(asText(it.title));
    const link = linkOf(it);
    if (!title && !link) continue;
    const desc = asText(it['content:encoded'] || it['content'] || it.description || it.summary || '');
    items.push({
      title,
      link,
      published_at: dateOf(it),
      snippet: stripHtml(desc).slice(0, 400),
    });
  }
  return items;
}

/** Parse an HTML page: title, meta description, published date, first paragraph. Pure function. */
export function parseHtml(html, url) {
  const src = String(html || '');
  const pick = (re) => { const m = src.match(re); return m ? m[1].trim() : ''; };
  const title = stripHtml(
    pick(/<title[^>]*>([\s\S]*?)<\/title>/i) ||
    pick(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i),
  );
  const description = stripHtml(
    pick(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
    pick(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i),
  );
  const dateRaw =
    pick(/<meta[^>]+property=["']article:published_time["'][^>]+content=["']([^"']+)["']/i) ||
    pick(/<time[^>]+datetime=["']([^"']+)["']/i);
  let published_at = null;
  if (dateRaw) {
    const d = new Date(dateRaw);
    if (!Number.isNaN(d.getTime())) published_at = d.toISOString();
  }
  // First meaningful paragraph as the snippet.
  let snippet = '';
  const paras = [...src.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((m) => stripHtml(m[1]))
    .filter((p) => p.length > 40);
  if (paras.length) snippet = paras[0].slice(0, 400);
  if (!snippet) snippet = description.slice(0, 400);
  return { title, link: url, published_at, snippet, description };
}

// ------------------------------------------------------------------- dedupe
export function normalizeUrl(url) {
  try {
    const u = new URL(String(url || '').trim());
    u.hash = '';
    u.hostname = u.hostname.toLowerCase();
    const drop = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'fbclid', 'gclid'];
    for (const p of drop) u.searchParams.delete(p);
    let s = u.toString();
    if (s.endsWith('/') && u.pathname !== '/') s = s.slice(0, -1);
    return s;
  } catch {
    return String(url || '').trim().toLowerCase();
  }
}

export function itemHash(item) {
  const norm = normalizeUrl(item.link || '');
  const title = (item.title || '').toLowerCase().trim();
  return createHash('sha256').update(`${norm}|${title}`).digest('hex');
}

// ------------------------------------------------------------------ crawling
function recordRun(db, sourceId, startedAt, patch) {
  db.prepare(
    `INSERT INTO source_runs (source_id, started_at, finished_at, status, http_status, items_found, items_new, error)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    sourceId, startedAt, nowIso(), patch.status,
    patch.http_status ?? null, patch.items_found ?? 0, patch.items_new ?? 0,
    patch.error ?? null,
  );
}

function fetchWithRetries(url) {
  return (async () => {
    let lastErr = null;
    let lastStatus = null;
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
      if (attempt > 0) await sleep(GAP_MS);
      try {
        const res = await fetchWithTimeout(url);
        lastStatus = res.status;
        if (res.ok) return { res, status: res.status };
        if (res.status >= 500 && attempt < MAX_RETRIES) continue; // retry server errors
        return { res, status: res.status };
      } catch (e) {
        lastErr = e;
        if (attempt < MAX_RETRIES) continue;
      }
    }
    throw lastErr || new Error(`fetch failed (HTTP ${lastStatus ?? 'unknown'})`);
  })();
}

/**
 * Crawl one source end-to-end: robots check, fetch, parse, score, store.
 * Internal sources are never fetched. Returns a per-source result object.
 */
export async function crawlSource(db, source, company) {
  const startedAt = nowIso();
  const base = { source_id: source.id, source_name: source.name, stype: source.stype };
  if (source.stype === 'internal') {
    return { ...base, status: 'skipped', items_found: 0, items_new: 0, note: 'internal sources are never fetched (uploads only)' };
  }
  if (!source.url) {
    recordRun(db, source.id, startedAt, { status: 'failed', error: 'source has no URL' });
    return { ...base, status: 'failed', items_found: 0, items_new: 0, error: 'source has no URL' };
  }

  const robots = await robotsAllows(source.url);
  if (!robots.allowed) {
    recordRun(db, source.id, startedAt, { status: 'failed', error: robots.reason });
    return { ...base, status: 'failed', items_found: 0, items_new: 0, error: robots.reason };
  }

  let res;
  let status;
  try {
    ({ res, status } = await fetchWithRetries(source.url));
  } catch (e) {
    const msg = e?.name === 'AbortError' ? `fetch timed out after ${FETCH_TIMEOUT_MS}ms` : `fetch error: ${e?.message || e}`;
    recordRun(db, source.id, startedAt, { status: 'failed', error: msg });
    return { ...base, status: 'failed', items_found: 0, items_new: 0, error: msg };
  }
  if (!res.ok) {
    const msg = `HTTP ${status} fetching ${source.url}`;
    recordRun(db, source.id, startedAt, { status: 'failed', http_status: status, error: msg });
    return { ...base, status: 'failed', http_status: status, items_found: 0, items_new: 0, error: msg };
  }

  const body = await res.text();
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  let items = [];
  let parseNote = null;
  try {
    if (source.stype === 'website' || contentType.includes('text/html')) {
      const page = parseHtml(body, source.url);
      if (page.title) items = [{ ...page, status_note: page.published_at ? null : 'date not stated' }];
    } else {
      items = parseRss(body);
    }
  } catch (e) {
    parseNote = `parse error: ${e?.message || e}`;
  }

  const isOfficial = (() => {
    try {
      const h = new URL(source.url).hostname.toLowerCase().replace(/^www\./, '');
      const ch = new URL(company.website || '').hostname.toLowerCase().replace(/^www\./, '');
      return ch && (h === ch || h.endsWith(`.${ch}`));
    } catch { return false; }
  })();

  let itemsNew = 0;
  let duplicates = 0;
  const now = new Date();
  for (const item of items) {
    const hash = itemHash(item);
    const exists = db.prepare('SELECT id FROM developments WHERE hash = ?').get(hash);
    if (exists) { duplicates += 1; continue; }
    const scored = scoreDevelopment(
      { title: item.title, snippet: item.snippet, published_at: item.published_at },
      company, source, now,
    );
    db.prepare(
      `INSERT INTO developments
        (company_id, source_id, title, link, snippet, published_at, fetched_at, category,
         dtype, relevance, impact, urgency, priority, credibility, evidence_strength,
         why_it_matters, business_area, suggested_action, status, hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      company.id, source.id, item.title, normalizeUrl(item.link || source.url),
      item.snippet || '', item.published_at || null, nowIso(), source.category,
      scored.dtype, scored.relevance, scored.impact, scored.urgency, scored.priority,
      scored.credibility, scored.evidence_strength, scored.why_it_matters,
      scored.business_area, scored.suggested_action,
      isOfficial ? 'verified' : 'interpretation', hash,
    );
    itemsNew += 1;
  }

  const runStatus = parseNote ? 'partial' : (items.length === 0 ? 'partial' : 'ok');
  recordRun(db, source.id, startedAt, {
    status: runStatus, http_status: status,
    items_found: items.length, items_new: itemsNew,
    error: parseNote || (items.length === 0 ? 'fetch succeeded but no items parsed' : null),
  });
  return {
    ...base, status: runStatus, http_status: status,
    items_found: items.length, items_new: itemsNew, duplicates_skipped: duplicates,
    error: parseNote || undefined,
  };
}

/** Crawl all due + active sources for a company, sequentially with a 500ms gap. */
export async function crawlCompany(db, company, { force = false } = {}) {
  const sources = db.prepare(
    `SELECT * FROM sources WHERE company_id = ? AND status = 'active' ORDER BY id`,
  ).all(company.id);
  const results = [];
  for (const source of sources) {
    if (!force) {
      const last = db.prepare(
        `SELECT started_at FROM source_runs WHERE source_id = ? ORDER BY id DESC LIMIT 1`,
      ).get(source.id);
      if (last) {
        const dueAt = new Date(last.started_at).getTime() + (source.interval_hours || 24) * 3600 * 1000;
        if (Date.now() < dueAt) {
          results.push({ source_id: source.id, source_name: source.name, status: 'not-due', items_found: 0, items_new: 0 });
          continue;
        }
      }
    }
    const r = await crawlSource(db, source, company);
    results.push(r);
    await sleep(GAP_MS);
  }
  return results;
}
