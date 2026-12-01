import React, { useEffect, useState } from 'react';
import api from '../api.js';
import { Badge, Empty, ErrorBox, Loading, fmtDate } from '../components.jsx';

const DEMO_STEPS = [
  'Set up the company (name, website, industry, description) — research runs and interview questions are generated.',
  'Review verified facts vs assumptions on the Research page; confirm or correct them.',
  'Complete the 10-question adaptive interview — answers shape the monitoring terms.',
  'Curate the Signal Stack: approve discovered sources across Customers, Competitors, Market and Internal.',
  'Run a crawl to fetch the latest developments from every active source.',
  'Review the Feed — developments scored by relevance, impact and urgency, highest priority first.',
  'Generate the Monday Morning Brief and track its recommended actions.',
  'Check the Scheduler for next runs, failures and the monthly source-health audit.',
];

export default function Dashboard({ activeCompany, activeId, go }) {
  const [data, setData] = useState(null);
  const [recent, setRecent] = useState([]);
  const [sched, setSched] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [crawling, setCrawling] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    if (!activeId) {
      setData(null);
      setRecent([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const [dash, devs, status] = await Promise.all([
          api.getDashboard(activeId),
          api.listDevelopments(activeId, { limit: 5 }),
          api.schedulerStatus().catch(() => null),
        ]);
        if (cancelled) return;
        setData(dash);
        const list = Array.isArray(devs) ? devs : devs.developments || devs.items || [];
        setRecent(list.slice(0, 5));
        setSched(status);
      } catch (err) {
        if (!cancelled) setError(err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeId]);

  const runCrawl = async () => {
    setCrawling(true);
    setNotice(null);
    try {
      const res = await api.crawlCompany(activeId);
      const results = res.results || res.sources || [];
      const ok = Array.isArray(results) ? results.filter((r) => r.status === 'ok').length : 0;
      setNotice(
        `Crawl finished: ${ok} source(s) OK` +
          (Array.isArray(results) && results.length > ok
            ? `, ${results.length - ok} with problems (see Sources).`
            : '.')
      );
      const dash = await api.getDashboard(activeId);
      setData(dash);
      const devs = await api.listDevelopments(activeId, { limit: 5 });
      setRecent(Array.isArray(devs) ? devs : devs.developments || devs.items || []);
    } catch (err) {
      setNotice(`Crawl failed: ${err.message}`);
    } finally {
      setCrawling(false);
    }
  };

  if (!activeCompany) {
    return (
      <div>
        <div className="page-head">
          <div>
            <h1>Dashboard</h1>
            <div className="sub">Company intelligence at a glance.</div>
          </div>
        </div>
        <Empty title="No company selected yet">
          Add your first company under <strong>Company Setup</strong> — research and interview
          questions are generated automatically when you create it.
        </Empty>
        <div className="card">
          <h2>Demo guide</h2>
          <ol className="steps">
            {DEMO_STEPS.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        </div>
      </div>
    );
  }

  const counts = data?.counts || data || {};
  // by_category arrives as an ARRAY of {category, n} rows (sources per category);
  // convert it to a map — indexing the array by category name always yields 0.
  const byCategoryRows = data?.by_category || data?.byCategory || [];
  const byCategory = Array.isArray(byCategoryRows)
    ? Object.fromEntries(byCategoryRows.map((r) => [r.category, r.n]))
    : byCategoryRows;
  const top5 = data?.top5 || data?.top_5 || [];
  // source_health arrives as an ARRAY of per-source rows {id, name, status,
  // last_run_at, last_run_status}; aggregate it into the counts this KPI reads
  // (the backend never sends an {ok, active, failed} object).
  const healthRows = Array.isArray(data?.source_health)
    ? data.source_health
    : Array.isArray(data?.sourceHealth)
      ? data.sourceHealth
      : [];
  const health = {
    ok: healthRows.filter((h) => h.last_run_status === 'ok').length,
    failed: healthRows.filter((h) => h.last_run_status === 'failed').length,
    partial: healthRows.filter((h) => h.last_run_status === 'partial').length,
    never: healthRows.filter((h) => !h.last_run_at).length,
  };
  // last_crawl is a source_runs row {started_at, finished_at, source_id, ...} —
  // it has no .at or .source fields. Resolve the source name from the health rows.
  const lastCrawl = data?.last_crawl || data?.lastCrawl || null;
  const lastCrawlAt = lastCrawl?.started_at || lastCrawl?.finished_at || lastCrawl?.at || null;
  const lastCrawlSource =
    (lastCrawl?.source_id != null
      ? healthRows.find((h) => h.id === lastCrawl.source_id)?.name
      : null) || lastCrawl?.source || null;
  // scheduler status returns one row per company {company_name, next_brief,
  // briefing_time, timezone, ...}; on this per-company dashboard show only
  // this company's next brief.
  const allNextRuns = sched?.next_runs || sched?.nextRuns || data?.next_runs || data?.nextRuns || [];
  const nextRuns = Array.isArray(allNextRuns)
    ? allNextRuns.filter((r) => r.company_id == null || Number(r.company_id) === Number(activeId))
    : [];

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Dashboard — {activeCompany.name}</h1>
          <div className="sub">
            {activeCompany.industry ? `${activeCompany.industry} · ` : ''}
            {activeCompany.website ? (
              <a href={activeCompany.website} target="_blank" rel="noreferrer">
                {activeCompany.website}
              </a>
            ) : (
              'No website recorded'
            )}
          </div>
        </div>
        <div className="actions">
          <button className="primary" onClick={runCrawl} disabled={crawling}>
            {crawling ? 'Crawling…' : 'Run crawl now'}
          </button>
          <button onClick={() => go('brief')}>Generate brief</button>
          <button onClick={() => go('interview')}>Continue interview</button>
        </div>
      </div>

      {notice && <div className="alert info">{notice}</div>}
      {error && <ErrorBox error={error} />}
      {loading && <Loading text="Loading dashboard…" />}

      {!loading && data && (
        <>
          <div className="grid kpis">
            <div className="card kpi">
              <div className="label">Sources</div>
              <div className="value">{counts.sources ?? counts.total_sources ?? 0}</div>
              <div className="detail">
                {['customer', 'competitor', 'market', 'internal']
                  .map((c) => `${c}: ${byCategory[c] ?? 0}`)
                  .join(' · ')}
              </div>
            </div>
            <div className="card kpi">
              <div className="label">Developments</div>
              <div className="value">{counts.developments ?? counts.total_developments ?? 0}</div>
              <div className="detail">Ranked by priority (relevance, impact, urgency)</div>
            </div>
            <div className="card kpi">
              <div className="label">Source health</div>
              <div className="value">
                {health.ok}
                <span style={{ fontSize: 16, color: 'var(--slate-500)' }}>
                  {' '}
                  / {counts.sources ?? 0}
                </span>
              </div>
              <div className="detail">
                {health.failed > 0
                  ? `${health.failed} failing — see Sources.`
                  : health.never > 0
                    ? `${health.never} never checked yet.`
                    : health.partial > 0
                      ? `${health.partial} partially checked — see Sources.`
                      : 'All tracked sources healthy.'}
              </div>
            </div>
            <div className="card kpi">
              <div className="label">Last crawl</div>
              <div className="value" style={{ fontSize: 18, paddingTop: 8 }}>
                {lastCrawlAt ? fmtDate(lastCrawlAt) : 'Never'}
              </div>
              <div className="detail">
                {lastCrawlSource
                  ? `Last source checked: ${lastCrawlSource}`
                  : 'No crawl has run yet — use “Run crawl now”.'}
              </div>
            </div>
          </div>

          <div className="grid two">
            <div className="card">
              <h2>Top 5 developments</h2>
              {top5.length === 0 ? (
                <Empty title="No developments yet">
                  Run a crawl from this page or the Scheduler to fetch the latest signals from
                  your sources.
                </Empty>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Development</th>
                      <th>Priority</th>
                    </tr>
                  </thead>
                  <tbody>
                    {top5.map((d) => (
                      <tr key={d.id}>
                        <td>
                          <a href={d.link} target="_blank" rel="noreferrer">
                            {d.title}
                          </a>
                          <div className="small muted">
                            {d.category}
                            {d.competitor ? ` · ${d.competitor}` : ''} · {fmtDate(d.published_at)}
                          </div>
                        </td>
                        <td>
                          <Badge tone={d.priority >= 70 ? 'red' : d.priority >= 50 ? 'amber' : 'teal'}>
                            {d.priority}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="card">
              <h2>Recent developments</h2>
              {recent.length === 0 ? (
                <Empty title="Nothing in the feed yet">
                  Add sources on the Signal Stack page, then run a crawl.
                </Empty>
              ) : (
                <table>
                  <tbody>
                    {recent.map((d) => (
                      <tr key={d.id}>
                        <td>
                          <a href={d.link} target="_blank" rel="noreferrer">
                            {d.title}
                          </a>
                          <div className="small muted">
                            {d.category} · {d.dtype || d.type || 'neutral'} · {fmtDate(d.published_at)}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <button className="linklike" onClick={() => go('feed')}>
                View full feed →
              </button>
            </div>
          </div>

          <div className="grid two">
            <div className="card">
              <h2>Next scheduled runs</h2>
              {Array.isArray(nextRuns) && nextRuns.length > 0 ? (
                <table>
                  <tbody>
                    {nextRuns.map((r, i) => (
                      <tr key={i}>
                        <td>
                          {r.company_name
                            ? `Weekly brief — ${r.company_name}`
                            : r.kind || r.name || '—'}
                        </td>
                        <td>{fmtDate(r.next_brief || r.next_at || r.at || r.next_run)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <Empty title="No scheduled runs computed yet">
                  Configure briefing time and frequencies in Settings; the scheduler computes the
                  next crawl, brief and audit runs from them.
                </Empty>
              )}
              <button className="linklike" onClick={() => go('scheduler')}>
                Open Scheduler →
              </button>
            </div>

            <div className="card">
              <h2>Demo guide</h2>
              <ol className="steps">
                {DEMO_STEPS.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
