# Signal Stack — seed research notes (2026-12-01)

## Verification method

- Official company pages were read with `browser.open` (MeetUniversity home/about/immigration/blog/Ivy, Apple Newsroom + Services + Wikipedia, Zerodha home/about/pricing/Varsity) and every fact in `research.json` is checkable on its cited source page.
- Every source URL was verified with `curl -s -L` (Mozilla UA, 15s timeout): an `rss` source had to return HTTP 200 with an XML document starting `<?xml` and containing `<rss` or `<feed`; a `website` source had to return HTTP 200 with HTML; a `news-search` source is a Google News RSS search URL that returned HTTP 200 with RSS XML.
- `internal` sources are placeholders with an empty URL (user-provided uploads). They were deliberately NOT fetched and are marked as such in the JSON reason field.
- All facts/URLs were accessed 2026-12-01.

## Sources tried but NOT verified (dropped)

| URL | Result | Action |
|---|---|---|
| https://techcrunch.com/feed/ | HTTP 403 (bot block) | Dropped; used FeedBurner mirror https://feeds.feedburner.com/TechCrunch/ (200, RSS) for Apple |
| https://zerodha.com/blog/feed/ | HTTP 404 | Dropped; Z-Connect feed used instead |
| https://investor.apple.com/investor-relations/default.aspx | HTTP 403 (Cloudflare "Just a moment") | Dropped; no Apple investor-relations source included |
| https://leverageedu.com/blog/feed/ | HTTP 200 but returns HTML, not an RSS feed | Dropped as RSS; https://leverageedu.com/blog/ kept as a `website` source |
| https://yocket.com/blog/feed/ | HTTP 404 | Dropped; https://yocket.com/ kept as a `website` source |
| https://www.theverge.com/apple/rss/index.xml | HTTP 404 | Dropped |
| https://www.nseindia.com/ | HTTP 403 (Access Denied) | Dropped; SEBI homepage and ET/Livemint RSS used instead |
| https://www.microsoft.com/en-us/surface and https://www.microsoft.com/ | HTTP 403 (bot block) | Dropped; Microsoft NOT listed as an Apple competitor — replaced by Xiaomi (https://www.mi.com/, 200) |
| https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=0000320193&type=10-K… | HTTP 403 | Dropped; no SEC source included |
| https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada.html | curl exit 000 (connection failure) | Dropped; replaced by the Google News RSS search for Canada study permits |
| https://www.kc-edu.com/ and https://www.tcglobal.com/ | curl exit 000 (connection failure) | Dropped; KC Overseas and TC Global NOT listed as competitors |
| https://www.kcoversseas.com/ | curl exit 000 (connection failure) | Dropped |
| https://leapscholar.com/ | HTTP 403 via curl, BUT verified 200 via browser.open | KEPT as a `website` source and competitor (browser fetch succeeded) |

## Facts I could NOT verify (not listed as verified)

- MeetUniversity revenue, revenue mix, student/user counts, counsellor headcount and conversion rates — not published on any page opened. An old SlideShare deck claims 106,452 aspirants counselled and 13,484 university connects, but it was not opened/verified in this task and is dated, so it was NOT used.
- MeetUniversity About page claims a "100% SUCCESS RATE" — a marketing claim with no auditable basis; NOT used as a verified fact.
- Apple current CEO: Wikipedia's infobox lists John Ternus as CEO (Tim Cook as chairman), which appears to reflect a 2026 leadership transition. This was NOT used as a verified fact because it could not be corroborated from any Apple page opened in this task.
- Zerodha profit/revenue figures reported in the press (e.g. ~Rs.4,283 crore profit in 2025-26) — not opened/verified; NOT used. Only the homepage's own claims (1.8+ crore clients, ~Rs.9 lakh crore equity investments, ~15% of daily retail volumes) are listed, as published by Zerodha itself.
- Apple revenue: the US$479 billion (2026) figure is Wikipedia's infobox value and is labelled as such in the fact text; Apple's own investor-relations page could not be fetched (403).

## Counts (from research.json)

- MeetUniversity: 9 verified facts, 3 assumptions, 8 products, 5 segments, 8 competitors, 10 interview answers, 23 sources (customer 5, competitor 9, market 7, internal 2).
- Apple: 7 verified facts, 3 assumptions, 19 products, 8 segments, 4 competitors, 10 interview answers, 16 sources (customer 2, competitor 4, market 8, internal 2).
- Zerodha: 7 verified facts, 3 assumptions, 9 products, 6 segments, 4 competitors, 10 interview answers, 17 sources (customer 3, competitor 4, market 8, internal 2).
- All interview answers avoid invented numbers; where a figure is not published the answer says so (e.g. "we do not publish this").
