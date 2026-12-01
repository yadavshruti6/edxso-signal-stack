import React, { useEffect, useState } from 'react';
import api from '../api.js';
import { Empty, ErrorBox, Loading, fmtDate } from '../components.jsx';

function parseContent(brief) {
  if (!brief) return null;
  if (typeof brief.content_json === 'string') {
    try {
      return JSON.parse(brief.content_json);
    } catch {
      return null;
    }
  }
  return brief.content_json || brief.content || null;
}

function renderList(items) {
  if (!items) return <p className="muted">Nothing recorded for this section.</p>;
  if (typeof items === 'string') return <p>{items}</p>;
  if (Array.isArray(items)) {
    if (items.length === 0) return <p className="muted">No items in this section.</p>;
    return (
      <ul className="brief-list">
        {items.map((it, i) => (
          <li key={i}>
            {typeof it === 'string' ? (
              it
            ) : (
              <>
                {(it.title || it.line) && <strong>{it.title || it.line}. </strong>}
                {it.text || it.summary || it.description || ''}
                {it.why_it_matters && <> — {it.why_it_matters}</>}
                {it.link && (
                  <>
                    {' '}
                    <a href={it.link} target="_blank" rel="noreferrer">
                      Evidence ↗
                    </a>
                  </>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
    );
  }
  return <p>{JSON.stringify(items)}</p>;
}

const SECTIONS = [
  { n: 1, key: 'executive_summary', title: '1. Executive Summary', alt: 'summary' },
  { n: 2, key: 'customer_signals', title: '2. Customer Signals', alt: 'customer' },
  { n: 3, key: 'competitor_intelligence', title: '3. Competitor Intelligence', alt: 'competitor' },
  { n: 4, key: 'market_intelligence', title: '4. Market Intelligence', alt: 'market' },
  { n: 5, key: 'internal_intelligence', title: '5. Internal Business Intelligence', alt: 'internal' },
  { n: 6, key: 'opportunities', title: '6. Opportunities Identified', alt: 'opportunity' },
  { n: 7, key: 'risks', title: '7. Risks & Threats', alt: 'threats' },
  { n: 8, key: 'recommended_actions', title: '8. Recommended Actions for This Week', alt: 'actions' },
  { n: 9, key: 'watch_list', title: '9. What We Should Watch', alt: 'watch' },
  { n: 10, key: 'source_appendix', title: '10. Source Appendix', alt: 'appendix' },
];

export default function Brief({ activeCompany, activeId }) {
  const [brief, setBrief] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [checkedActions, setCheckedActions] = useState({});

  const load = async () => {
    if (!activeId) return;
    setLoading(true);
    setError(null);
    try {
      const [latest, hist] = await Promise.all([
        api.latestBrief(activeId).catch(() => null),
        api.listBriefs(activeId).catch(() => []),
      ]);
      setBrief(latest && latest.id ? latest : latest?.brief || null);
      const list = Array.isArray(hist) ? hist : hist.briefs || [];
      setHistory(list);
      if (!latest && list.length > 0) setBrief(list[0]);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    setCheckedActions({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  const generate = async () => {
    setGenerating(true);
    setNotice(null);
    try {
      const res = await api.generateBrief(activeId);
      setBrief(res.brief || res);
      await load();
      setNotice('Brief regenerated from the current developments.');
    } catch (err) {
      setNotice(`Brief generation failed: ${err.message}`);
    } finally {
      setGenerating(false);
    }
  };

  const toggleAction = async (idx, action) => {
    if (!brief?.id) return;
    const next = { ...checkedActions, [idx]: !checkedActions[idx] };
    setCheckedActions(next);
    try {
      await api.toggleBriefAction(brief.id, idx);
    } catch (err) {
      setNotice(`Could not save action tracking: ${err.message}`);
      setCheckedActions({ ...checkedActions, [idx]: !next[idx] });
    }
  };

  const exportMd = async () => {
    if (!brief?.id) return;
    try {
      await api.downloadBriefMd(brief.id);
    } catch (err) {
      setNotice(`Export failed: ${err.message}`);
    }
  };

  if (!activeCompany) {
    return (
      <div>
        <div className="page-head">
          <h1>Monday Brief</h1>
        </div>
        <Empty title="No company selected">Add a company under Company Setup first.</Empty>
      </div>
    );
  }

  if (loading) return <Loading text="Loading brief…" />;
  if (error) return <ErrorBox error={error} onRetry={load} />;

  const content = parseContent(brief);
  // The API returns content.sections as an ARRAY of {n, title, items, note} —
  // there are no keyed fields like content.executive_summary. Index the array
  // by section number; fall back to the keyed shape only if it ever appears.
  const sectionsByNum = new Map(
    (Array.isArray(content?.sections) ? content.sections : []).map((s) => [s.n, s])
  );
  const actions = content?.recommended_actions || content?.actions || [];
  const appendix = content?.source_appendix || content?.appendix || [];

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Monday Morning Brief — {activeCompany.name}</h1>
          <div className="sub">
            The weekly executive briefing, built from ranked developments with evidence links.
          </div>
        </div>
        <div className="actions no-print">
          <button className="primary" onClick={generate} disabled={generating}>
            {generating ? 'Generating…' : 'Regenerate brief'}
          </button>
          <button onClick={exportMd} disabled={!brief}>
            Export Markdown
          </button>
          <button onClick={() => window.print()} disabled={!brief}>
            Print
          </button>
        </div>
      </div>

      {notice && <div className="alert info no-print">{notice}</div>}

      {!brief ? (
        <Empty title="No brief yet">
          Generate the first brief from the current developments. The brief needs crawled
          developments — run a crawl first if the feed is empty.
        </Empty>
      ) : (
        <div className="card">
          <h2 style={{ fontSize: 22 }}>{brief.title || 'Monday Morning Brief'}</h2>
          <p className="brief-meta">
            Generated {fmtDate(brief.generated_at)} · Week of {fmtDate(brief.monday_date)}
          </p>

          {content ? (
            SECTIONS.map((s) => {
              const section = sectionsByNum.get(s.n) || null;
              const value = section
                ? section.items
                : content[s.key] ?? content[s.alt] ?? null;
              const sectionNote = section?.note || null;
              const emptyText =
                sectionNote ||
                'No developments in this category for the brief window — the section is intentionally empty rather than invented.';
              if (s.key === 'recommended_actions') {
                const list = Array.isArray(value) ? value : [];
                return (
                  <div className="brief-section" key={s.key}>
                    <h3>{s.title}</h3>
                    {list.length === 0 ? (
                      <p className="muted">{sectionNote || 'No recommended actions in this brief.'}</p>
                    ) : (
                      list.map((a, i) => (
                        <div className={`check-row ${checkedActions[i] ? 'done' : ''}`} key={i}>
                          <input
                            type="checkbox"
                            checked={!!checkedActions[i]}
                            onChange={() => toggleAction(i, a)}
                          />
                          <span>
                            {typeof a === 'string' ? (
                              a
                            ) : (
                              <>
                                <strong>{a.title || a.action || ''}</strong>
                                {a.reason ? ` — ${a.reason}` : ''}
                                {(a.owner_area || a.owner)
                                  ? ` (Owner: ${a.owner_area || a.owner})`
                                  : ''}
                                {(a.evidence_link || a.link) && (
                                  <>
                                    {' '}
                                    <a
                                      href={a.evidence_link || a.link}
                                      target="_blank"
                                      rel="noreferrer"
                                    >
                                      Evidence ↗
                                    </a>
                                  </>
                                )}
                              </>
                            )}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                );
              }
              if (s.key === 'source_appendix') {
                const list = Array.isArray(value) ? value : [];
                return (
                  <div className="brief-section" key={s.key}>
                    <h3>{s.title}</h3>
                    {list.length === 0 ? (
                      <p className="muted">{sectionNote || "No sources in this brief's window."}</p>
                    ) : (
                      <div className="table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>Development</th>
                              <th>Source</th>
                              <th>Published</th>
                              <th>Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {list.map((it, i) => (
                              <tr key={i}>
                                <td>
                                  {it.link ? (
                                    <a href={it.link} target="_blank" rel="noreferrer">
                                      {it.title || it.text || '—'}
                                    </a>
                                  ) : (
                                    it.title || it.text || '—'
                                  )}
                                  {it.snippet && (
                                    <div className="small muted">{it.snippet.slice(0, 160)}</div>
                                  )}
                                </td>
                                <td>{it.source || it.source_name || '—'}</td>
                                <td>{fmtDate(it.published_at)}</td>
                                <td>{it.status || it.verification || '—'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              }
              const isEmpty =
                value === undefined ||
                value === null ||
                (Array.isArray(value) && value.length === 0);
              return (
                <div className="brief-section" key={s.key}>
                  <h3>{s.title}</h3>
                  {isEmpty ? (
                    <p className="muted">{emptyText}</p>
                  ) : (
                    renderList(value)
                  )}
                </div>
              );
            })
          ) : (
            <p className="muted">
              This brief has no structured content to render. Try the Markdown export to see the
              raw brief.
            </p>
          )}
        </div>
      )}

      <div className="card no-print">
        <h2>Brief history</h2>
        {history.length === 0 ? (
          <Empty title="No previous briefs">
            Briefs are generated weekly (Mondays at the configured briefing time) or on demand
            with “Regenerate brief”.
          </Empty>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Week of</th>
                  <th>Title</th>
                  <th>Generated</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {history.map((b) => (
                  <tr key={b.id} style={brief?.id === b.id ? { background: 'var(--teal-light)' } : {}}>
                    <td>{fmtDate(b.monday_date)}</td>
                    <td>{b.title || 'Monday Morning Brief'}</td>
                    <td>{fmtDate(b.generated_at)}</td>
                    <td>
                      <button className="small" onClick={() => setBrief(b)}>
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
