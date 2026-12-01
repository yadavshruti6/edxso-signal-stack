import React, { useEffect, useState } from 'react';
import api from '../api.js';
import { Badge, Empty, ErrorBox, Loading, fmtDate, statusTone } from '../components.jsx';

export default function Sources({ activeCompany, activeId }) {
  const [sources, setSources] = useState([]);
  const [duplicates, setDuplicates] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [historyFor, setHistoryFor] = useState(null);
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const load = async () => {
    if (!activeId) return;
    setLoading(true);
    setError(null);
    try {
      const [data, dups] = await Promise.all([
        api.listSources(activeId),
        api.sourceDuplicates(activeId).catch(() => []),
      ]);
      setSources(Array.isArray(data) ? data : data.sources || []);
      setDuplicates(Array.isArray(dups) ? dups : dups.duplicates || dups.groups || []);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    setHistoryFor(null);
    setHistory([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  const viewHistory = async (s) => {
    setHistoryFor(s);
    setHistoryLoading(true);
    try {
      const data = await api.sourceHistory(s.id);
      setHistory(Array.isArray(data) ? data : data.runs || data.history || []);
    } catch (err) {
      setNotice(`Could not load history: ${err.message}`);
      setHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const doAction = async (fn, label) => {
    try {
      await fn();
      await load();
    } catch (err) {
      setNotice(`${label} failed: ${err.message}`);
    }
  };

  const crawlOne = async (s) => {
    setNotice(null);
    try {
      const res = await api.crawlSource(s.id);
      const items = res.items_new ?? res.new_items ?? res.items_found ?? 0;
      setNotice(`Crawled ${s.name}: ${items} new item(s).`);
      await load();
    } catch (err) {
      setNotice(`Crawl failed for ${s.name}: ${err.message}`);
    }
  };

  if (!activeCompany) {
    return (
      <div>
        <div className="page-head">
          <h1>Sources</h1>
        </div>
        <Empty title="No company selected">Add a company under Company Setup first.</Empty>
      </div>
    );
  }

  if (loading) return <Loading text="Loading sources…" />;
  if (error) return <ErrorBox error={error} onRetry={load} />;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Sources — {activeCompany.name}</h1>
          <div className="sub">
            Manage every monitored source: health, last check, run history and duplicates.
          </div>
        </div>
      </div>

      {notice && <div className="alert info">{notice}</div>}

      {sources.length === 0 ? (
        <Empty title="No sources yet">
          Add sources on the Signal Stack page — the discovery engine can propose feeds, news
          searches and company pages for you.
        </Empty>
      ) : (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Source</th>
                  <th>Category</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>Last check</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {sources.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <strong>{s.name}</strong>
                      <div className="small muted">
                        {s.url ? (
                          <a href={s.url} target="_blank" rel="noreferrer">
                            {s.url}
                          </a>
                        ) : (
                          '—'
                        )}
                      </div>
                      {s.reason && <div className="small">{s.reason}</div>}
                    </td>
                    <td>{s.category}</td>
                    <td>{s.stype}</td>
                    <td>
                      <Badge tone={statusTone(s.status)}>{s.status}</Badge>
                    </td>
                    <td>{fmtDate(s.last_check_at || s.last_run_at || s.updated_at)}</td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button className="small" onClick={() => viewHistory(s)}>
                          History
                        </button>
                        <button
                          className="small"
                          onClick={() => crawlOne(s)}
                          disabled={s.stype === 'internal'}
                        >
                          Crawl
                        </button>
                        {s.status === 'paused' ? (
                          <button
                            className="small"
                            onClick={() =>
                              doAction(
                                () => api.updateSource(s.id, { status: 'active' }),
                                'Resume'
                              )
                            }
                          >
                            Resume
                          </button>
                        ) : (
                          <button
                            className="small"
                            onClick={() => doAction(() => api.pauseSource(s.id), 'Pause')}
                          >
                            Pause
                          </button>
                        )}
                        <button
                          className="small danger"
                          onClick={() => {
                            if (window.confirm(`Remove source "${s.name}"?`)) {
                              doAction(() => api.deleteSource(s.id), 'Remove');
                            }
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {historyFor && (
        <div className="card">
          <h2>
            Run history — {historyFor.name}{' '}
            <button className="small" onClick={() => setHistoryFor(null)}>
              Close
            </button>
          </h2>
          {historyLoading ? (
            <Loading text="Loading history…" />
          ) : history.length === 0 ? (
            <Empty title="No runs recorded yet">
              This source has not been crawled yet. Use “Crawl” above or “Run crawl now” on the
              Dashboard.
            </Empty>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Started</th>
                    <th>Status</th>
                    <th>HTTP</th>
                    <th>Found</th>
                    <th>New</th>
                    <th>Error</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((r) => (
                    <tr key={r.id}>
                      <td>{fmtDate(r.started_at)}</td>
                      <td>
                        <Badge tone={statusTone(r.status)}>{r.status}</Badge>
                      </td>
                      <td>{r.http_status ?? '—'}</td>
                      <td>{r.items_found ?? '—'}</td>
                      <td>{r.items_new ?? '—'}</td>
                      <td className="small">{r.error || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <div className="card">
        <h2>Possible duplicates</h2>
        {duplicates.length === 0 ? (
          <p className="muted">
            No duplicate sources detected — sources are compared by normalised URL.
          </p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Sources</th>
                  <th>Why flagged</th>
                </tr>
              </thead>
              <tbody>
                {duplicates.map((d, i) => (
                  <tr key={i}>
                    <td>
                      {Array.isArray(d.sources)
                        ? d.sources.map((s) => s.name || s.url || s).join('  ·  ')
                        : d.names || d.url || JSON.stringify(d)}
                    </td>
                    <td>{d.reason || 'Same normalised URL'}</td>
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
