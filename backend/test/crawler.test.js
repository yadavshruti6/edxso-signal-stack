// Crawler parsing + dedupe unit tests (sample RSS fixture; no network).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseRss, parseHtml, normalizeUrl, itemHash, parseRobotsTxt,
} from '../src/lib/crawler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sampleRss = fs.readFileSync(path.join(__dirname, 'fixtures', 'sample-rss.xml'), 'utf-8');

describe('parseRss', () => {
  it('parses all 3 items with title/link/date/snippet', () => {
    const items = parseRss(sampleRss);
    assert.equal(items.length, 3);
    assert.equal(items[0].title, 'Acme launches new AI tutoring feature for students');
    assert.equal(items[0].link, 'https://example.com/news/acme-launches-ai-tutoring');
    assert.equal(items[0].published_at, '2026-12-01T08:00:00.000Z');
    assert.ok(items[0].snippet.includes('AI tutoring feature'));
    assert.ok(items[0].snippet.length <= 400);
  });
  it('strips HTML from descriptions', () => {
    const items = parseRss(`<rss version="2.0"><channel><item><title>T</title><link>https://x.test/1</link><description><p>Hello <b>world</b></p></description></item></channel></rss>`);
    assert.equal(items[0].snippet, 'Hello world');
  });
  it('handles Atom entries with link @href', () => {
    const items = parseRss(`<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Atom post</title><link href="https://x.test/atom/1"/><updated>2026-12-01T09:00:00Z</updated><summary>Atom summary</summary></entry></feed>`);
    assert.equal(items.length, 1);
    assert.equal(items[0].link, 'https://x.test/atom/1');
    assert.equal(items[0].published_at, '2026-12-01T09:00:00.000Z');
  });
  it('returns [] for empty/invalid feeds without throwing', () => {
    assert.deepEqual(parseRss(''), []);
    assert.deepEqual(parseRss('<rss version="2.0"><channel></channel></rss>'), []);
  });
});

describe('parseHtml', () => {
  it('extracts title, meta description, published_time and first paragraph', () => {
    const html = `<html><head><title>Acme Blog Post</title>
      <meta name="description" content="A post about Acme.">
      <meta property="article:published_time" content="2026-11-30T10:00:00Z"></head>
      <body><p>Short.</p><p>This is the first meaningful paragraph of the article body, with enough words to pass the length filter.</p></body></html>`;
    const page = parseHtml(html, 'https://acme.example/blog/post');
    assert.equal(page.title, 'Acme Blog Post');
    assert.equal(page.description, 'A post about Acme.');
    assert.equal(page.published_at, '2026-11-30T10:00:00.000Z');
    assert.ok(page.snippet.startsWith('This is the first meaningful paragraph'));
  });
  it('published_at is null when no date is present', () => {
    const page = parseHtml('<html><head><title>No date</title></head><body><p>This paragraph is long enough to be used as a snippet for the page.</p></body></html>', 'https://x.test/p');
    assert.equal(page.published_at, null);
    assert.equal(page.title, 'No date');
  });
});

describe('normalizeUrl / itemHash', () => {
  it('strips tracking params, fragments and trailing slash', () => {
    assert.equal(
      normalizeUrl('https://Example.com/news/a/?utm_source=x&fbclid=1#frag'),
      'https://example.com/news/a',
    );
  });
  it('same item under different tracking params hashes identically', () => {
    const a = itemHash({ title: 'Hello World', link: 'https://x.test/a?utm_source=google' });
    const b = itemHash({ title: 'hello world', link: 'https://x.test/a' });
    assert.equal(a, b);
  });
  it('different titles hash differently', () => {
    assert.notEqual(
      itemHash({ title: 'One', link: 'https://x.test/a' }),
      itemHash({ title: 'Two', link: 'https://x.test/a' }),
    );
  });
});

describe('parseRobotsTxt', () => {
  it('collects Disallow for * and for SignalStackBot, ignores others', () => {
    const txt = `User-agent: *\nDisallow: /private/\n\nUser-agent: Googlebot\nDisallow: /no-google/\n\nUser-agent: SignalStackBot\nDisallow: /bot-free/`;
    assert.deepEqual(parseRobotsTxt(txt).sort(), ['/bot-free/', '/private/']);
  });
  it('ignores comments and empty Disallow', () => {
    assert.deepEqual(parseRobotsTxt('# comment\nUser-agent: *\nDisallow: \n'), []);
  });
});
