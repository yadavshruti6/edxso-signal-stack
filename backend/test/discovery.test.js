// Discovery unit tests: Google News URL builder + no hard-coded names.
// (Live homepage fetching is exercised in the smoke test, not here.)
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { googleNewsRssUrl } from '../src/lib/discovery.js';

describe('googleNewsRssUrl', () => {
  it('builds a Google News RSS search URL for any query', () => {
    const url = googleNewsRssUrl('Acme Corp');
    assert.ok(url.startsWith('https://news.google.com/rss/search?q=Acme%20Corp'));
    assert.ok(url.includes('hl=en-IN') && url.includes('ceid=IN:en'));
  });
  it('encodes special characters', () => {
    assert.ok(googleNewsRssUrl('A&B / C').includes('A%26B%20%2F%20C'));
  });
  it('differs per company — nothing is hard-coded to one company', () => {
    assert.notEqual(googleNewsRssUrl('Acme'), googleNewsRssUrl('Zerodha'));
  });
});
