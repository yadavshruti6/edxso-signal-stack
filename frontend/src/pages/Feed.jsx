import React, { useEffect, useMemo, useState } from 'react';
import api from '../api.js';
import { Badge, Empty, ErrorBox, Loading, ScoreBar, fmtDate } from '../components.jsx';

export default function Feed({ activeCompany, activeId }) {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(null);
  const [filters, setFilters] = useState({
    category: '',
    competitor: '',
    from: '',
    to: '',
    min_relevance: '',
    min_impact: '',
    status: '',
    q: '',
  });

  const load = async () => {
    if (!activeId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.listDevelopments(activeId, filters);
      const list = Array.isArray(data) ? data : data.developments || data.items || [];
      setItems(list);
      setTotal(data.total ?? data.count ?? null);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    setSelected(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  const competitors = useMemo(() => {
    const set = new Set(items.map((d) => d.competitor).filter(Boolean));
    return [...set].sort();
  }, [items]);

  const setFilter = (key, value) => setFilters((f) => ({ ...f, [key]: value }));

  if (!activeCompany) {
    return (
      <div>
        <div className="page-head">
          <h1>Feed</h1>
        </div>
        <Empty title="No company selected">Add a company under Company Setup first.</Empty>
      </div>
    );
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Feed — {activeCompany.name}</h1>
          <div className="sub">
            Developments ranked by priority (highest first). Scores are deterministic — relevance,
            impact and urgency — never presented as proof of truth.
          </div>
        </div>
      </div>

      <div className="card">
        <h2>Filters</h2>
        <div className="form-row">
          <div>
            <label htmlFor="f-category">Category</label>
            <select
              id="f-category"
              value={filters.category}
              onChange={(e) => setFilter('category', e.target.value)}
            >
              <option value="">All categories</option>
              <option value="customer">Customer</option>
              <option value="competitor">Competitor</option>
              <option value="market">Market</option>
              <option value="internal">Internal</option>
            </select>
          </div>
          <div>
            <label htmlFor="f-competitor">Competitor</label>
            <select
              id="f-competitor"
              value={filters.competitor}
              onChange={(e) => setFilter('competitor', e.target.value)}
            >
              <option value="">All competitors</option>
              {competitors.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="f-status">Verification status</label>
            <select
              id="f-status"
              value={filters.status}
              onChange={(e) => setFilter('status', e.target.value)}
            >
              <option value="">All</option>
              <option value="verified">Verified</option>
              <option value="interpretation">Interpretation</option>
            </select>
          </div>
          <div>
            <label htmlFor="f-q">Text search</label>
            <input
              id="f-q"
              value={filters.q}
              onChange={(e) => setFilter('q', e.target.value)}
              placeholder="Search title or snippet…"
            />
          </div>
          <div>
            <label htmlFor="f-from">From</label>
            <input
              id="f-from"
              type="date"
              value={filters.from}
              onChange={(e) => setFilter('from', e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="f-to">To</label>
            <input
              id="f-to"
              type="date"
              value={filters.to}
              onChange={(e) => setFilter('to', e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="f-rel">Min relevance</label>
            <input
              id="f-rel"
              type="number"
              min={0}
              max={100}
              value={filters.min_relevance}
              onChange={(e) => setFilter('min_relevance', e.target.value)}
              placeholder="0–100"
            />
          </div>
          <div>
            <label htmlFor="f-imp">Min impact</label>
            <input
              id="f-imp"
              type="number"
              min={0}
              max={100}
              value={filters.min_impact}
              onChange={(e) => setFilter('min_impact', e.target.value)}
              placeholder="0–100"
            />
          </div>
        </div>
        <div className="form-actions">
          <button className="primary" onClick={load}>
            Apply filters
          </button>
          <button
            onClick={() => {
              setFilters({
                category: '',
                competitor: '',
                from: '',
                to: '',
                min_relevance: '',
                min_impact: '',
                status: '',
                q: '',
              });
            }}
          >
            Clear
          </button>
        </div>
      </div>

      {error && <ErrorBox error={error} onRetry={load} />}
      {loading && <Loading text="Loading developments…" />}

      {!loading && items.length === 0 && (
        <Empty title="No developments match">
          {total === 0 || items.length === 0
            ? 'Nothing has been crawled yet, or nothing matches these filters. Run a crawl from the Dashboard or Scheduler, add sources on the Signal Stack page, or loosen the filters.'
            : 'Try loosening the filters.'}
        </Empty>
      )}

      {!loading && items.length > 0 && (
        <div className="card">
          <p className="small muted">
            {total != null ? `${total} development(s)` : `${items.length} development(s)`} · sorted
            by priority, highest first
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Development</th>
                  <th>Category</th>
                  <th>Type</th>
                  <th>Priority</th>
                  <th>Rel.</th>
                  <th>Imp.</th>
                  <th>Urg.</th>
                  <th>Published</th>
                </tr>
              </thead>
              <tbody>
                {items.map((d) => (
                  <tr
                    key={d.id}
                    onClick={() => setSelected(d)}
                    style={{ cursor: 'pointer' }}
                    title="Click for detail"
                  >
                    <td>
                      <strong>{d.title}</strong>
                      <div className="small muted">
                        {(d.snippet || '').slice(0, 140)}
                        {(d.snippet || '').length > 140 ? '…' : ''}
                      </div>
                      <div className="small">
                        <Badge tone={d.status === 'verified' ? 'green' : 'amber'}>
                          {d.status || 'interpretation'}
                        </Badge>{' '}
                        {d.competitor && <span className="muted">vs {d.competitor}</span>}
                      </div>
                    </td>
                    <td>{d.category}</td>
                    <td>
                      <Badge
                        tone={
                          d.dtype === 'threat'
                            ? 'red'
                            : d.dtype === 'opportunity'
                              ? 'green'
                              : 'grey'
                        }
                      >
                        {d.dtype || 'neutral'}
                      </Badge>
                    </td>
                    <td>
                      <strong>{d.priority}</strong>
                    </td>
                    <td>{d.relevance}</td>
                    <td>{d.impact}</td>
                    <td>{d.urgency}</td>
                    <td>{fmtDate(d.published_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="small muted">Click a row for the full breakdown, evidence and suggested action.</p>
        </div>
      )}

      {selected && (
        <div className="drawer-overlay" onClick={() => setSelected(null)}>
          <div className="drawer" onClick={(e) => e.stopPropagation()}>
            <div className="actions" style={{ justifyContent: 'space-between' }}>
              <h2 style={{ margin: 0 }}>{selected.title}</h2>
              <button onClick={() => setSelected(null)}>Close ✕</button>
            </div>
            <p className="brief-meta">
              {selected.category}
              {selected.competitor ? ` · vs ${selected.competitor}` : ''} · Published{' '}
              {fmtDate(selected.published_at)} · Fetched {fmtDate(selected.fetched_at)}
            </p>
            <p>
              <Badge tone={selected.dtype === 'threat' ? 'red' : selected.dtype === 'opportunity' ? 'green' : 'grey'}>
                {selected.dtype || 'neutral'}
              </Badge>{' '}
              <Badge tone={selected.status === 'verified' ? 'green' : 'amber'}>
                {selected.status || 'interpretation'}
              </Badge>
            </p>

            <h3>Scores</h3>
            <ScoreBar label="Priority" value={selected.priority} />
            <ScoreBar label="Relevance" value={selected.relevance} />
            <ScoreBar label="Impact" value={selected.impact} />
            <ScoreBar label="Urgency" value={selected.urgency} />
            <ScoreBar label="Credibility" value={selected.credibility} />
            <ScoreBar label="Evidence strength" value={selected.evidence_strength} />
            <p className="small muted">
              Priority = 0.4 × relevance + 0.35 × impact + 0.25 × urgency. Scores rank attention —
              they are not proof of truth.
            </p>

            <h3>Why it matters</h3>
            <p>{selected.why_it_matters || 'No explanation recorded for this item.'}</p>

            {selected.business_area && (
              <>
                <h3>Business area</h3>
                <p>{selected.business_area}</p>
              </>
            )}

            <h3>Suggested action</h3>
            <p>{selected.suggested_action || 'No suggested action recorded.'}</p>

            <h3>Evidence</h3>
            <p>{selected.snippet || 'No snippet stored.'}</p>
            {selected.link ? (
              <p>
                <a href={selected.link} target="_blank" rel="noreferrer">
                  Open evidence link ↗
                </a>
              </p>
            ) : (
              <p className="muted">No evidence link stored for this item.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
