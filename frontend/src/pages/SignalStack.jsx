import React, { useEffect, useState } from 'react';
import api from '../api.js';
import { Badge, Empty, ErrorBox, Loading, statusTone } from '../components.jsx';

const CATEGORIES = ['customer', 'competitor', 'market', 'internal'];
const CATEGORY_TITLES = {
  customer: 'Customers',
  competitor: 'Competitors',
  market: 'Market',
  internal: 'Internal',
};

export default function SignalStack({ activeCompany, activeId }) {
  const [sources, setSources] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [discovering, setDiscovering] = useState(false);
  const [proposed, setProposed] = useState([]);
  const [form, setForm] = useState({
    name: '',
    stype: 'rss',
    category: 'market',
    url: '',
    reason: '',
    interval_hours: 24,
  });
  const [adding, setAdding] = useState(false);

  const load = async () => {
    if (!activeId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.listSources(activeId);
      setSources(Array.isArray(data) ? data : data.sources || []);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    setProposed([]);
    setNotice(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  const discover = async () => {
    setDiscovering(true);
    setNotice(null);
    try {
      const res = await api.discoverSources(activeId);
      const list = Array.isArray(res) ? res : res.proposed || res.sources || [];
      setProposed(list);
      setNotice(
        list.length
          ? `Discovery proposed ${list.length} new source(s). Review and approve the ones that belong in the stack.`
          : 'Discovery found no new sources beyond the ones already in the stack.'
      );
    } catch (err) {
      setNotice(`Discovery failed: ${err.message}`);
    } finally {
      setDiscovering(false);
    }
  };

  const approve = async (s) => {
    try {
      await api.approveSource(s.id);
      setProposed((prev) => prev.filter((x) => x.id !== s.id));
      await load();
    } catch (err) {
      setNotice(`Approval failed: ${err.message}`);
    }
  };

  const addSource = async (e) => {
    e.preventDefault();
    setAdding(true);
    setNotice(null);
    try {
      await api.addSource(activeId, {
        ...form,
        interval_hours: Number(form.interval_hours) || 24,
      });
      setForm({ name: '', stype: 'rss', category: 'market', url: '', reason: '', interval_hours: 24 });
      await load();
      setNotice('Source added to the stack.');
    } catch (err) {
      setNotice(`Could not add source: ${err.message}`);
    } finally {
      setAdding(false);
    }
  };

  if (!activeCompany) {
    return (
      <div>
        <div className="page-head">
          <h1>Signal Stack</h1>
        </div>
        <Empty title="No company selected">Add a company under Company Setup first.</Empty>
      </div>
    );
  }

  if (loading) return <Loading text="Loading sources…" />;
  if (error) return <ErrorBox error={error} onRetry={load} />;

  const byCategory = (cat) => sources.filter((s) => s.category === cat);

  const sourceLine = (s) => (
    <div key={s.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--slate-200)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <div>
          <strong>{s.name}</strong>{' '}
          <Badge tone={statusTone(s.status)}>{s.status}</Badge>{' '}
          <Badge tone="grey">{s.stype}</Badge>
          <div className="small muted">
            {s.url ? (
              <a href={s.url} target="_blank" rel="noreferrer">
                {s.url}
              </a>
            ) : (
              'No URL'
            )}
          </div>
          {s.reason && <div className="small">Why: {s.reason}</div>}
        </div>
        <div className="small muted">
          every {s.interval_hours || 24}h
        </div>
      </div>
    </div>
  );

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Signal Stack — {activeCompany.name}</h1>
          <div className="sub">
            The four categories of signal that feed the Monday brief. Every source carries a
            reason for inclusion and a health status.
          </div>
        </div>
        <div className="actions">
          <button className="primary" onClick={discover} disabled={discovering}>
            {discovering ? 'Discovering…' : 'Discover new sources'}
          </button>
        </div>
      </div>

      {notice && <div className="alert info">{notice}</div>}

      {proposed.length > 0 && (
        <div className="card">
          <h2>Proposed sources — awaiting approval</h2>
          <p className="small muted">
            Proposed by the discovery engine from the company profile and interview answers.
            Nothing is monitored until you approve it.
          </p>
          <table>
            <thead>
              <tr>
                <th>Source</th>
                <th>Category</th>
                <th>Type</th>
                <th>Reason</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {proposed.map((s) => (
                <tr key={s.id || s.url}>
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
                  </td>
                  <td>{s.category}</td>
                  <td>{s.stype}</td>
                  <td>{s.reason || '—'}</td>
                  <td>
                    <button className="small primary" onClick={() => approve(s)}>
                      Approve
                    </button>{' '}
                    <button
                      className="small"
                      onClick={() => setProposed((prev) => prev.filter((x) => x !== s))}
                    >
                      Dismiss
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {sources.length === 0 ? (
        <Empty title="The stack is empty">
          Add sources with the form below, or run “Discover new sources” to let the discovery
          engine propose feeds, news searches and company pages from the profile and interview
          answers.
        </Empty>
      ) : (
        <div className="grid two">
          {CATEGORIES.map((cat) => (
            <div className="card" key={cat}>
              <h2>
                {CATEGORY_TITLES[cat]}{' '}
                <span className="badge grey">{byCategory(cat).length}</span>
              </h2>
              {byCategory(cat).length === 0 ? (
                <p className="muted small">
                  No {cat} sources yet. Add one below or run discovery.
                </p>
              ) : (
                byCategory(cat).map(sourceLine)
              )}
            </div>
          ))}
        </div>
      )}

      <div className="card">
        <h2>Add a source</h2>
        <form onSubmit={addSource}>
          <div className="form-row">
            <div>
              <label htmlFor="src-name">Name *</label>
              <input
                id="src-name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. TechCrunch — EdTech"
                required
              />
            </div>
            <div>
              <label htmlFor="src-type">Type</label>
              <select
                id="src-type"
                value={form.stype}
                onChange={(e) => setForm({ ...form, stype: e.target.value })}
              >
                <option value="rss">RSS / Atom feed</option>
                <option value="news-search">News search</option>
                <option value="website">Website</option>
                <option value="internal">Internal</option>
              </select>
            </div>
            <div>
              <label htmlFor="src-cat">Category</label>
              <select
                id="src-cat"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_TITLES[c]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="src-interval">Check every (hours)</label>
              <input
                id="src-interval"
                type="number"
                min={1}
                value={form.interval_hours}
                onChange={(e) => setForm({ ...form, interval_hours: e.target.value })}
              />
            </div>
          </div>
          <label htmlFor="src-url">URL *</label>
          <input
            id="src-url"
            value={form.url}
            onChange={(e) => setForm({ ...form, url: e.target.value })}
            placeholder="https://… (feed URL, site URL, or Google News RSS URL)"
            required
          />
          <label htmlFor="src-reason">Reason for inclusion *</label>
          <textarea
            id="src-reason"
            rows={2}
            value={form.reason}
            onChange={(e) => setForm({ ...form, reason: e.target.value })}
            placeholder="Why this source belongs in the stack — what signal does it give us?"
            required
          />
          <div className="form-actions">
            <button type="submit" className="primary" disabled={adding}>
              {adding ? 'Adding…' : 'Add source'}
            </button>
          </div>
          <p className="small muted">
            Internal sources are never fetched — they are fed by uploads on the Internal Data
            page.
          </p>
        </form>
      </div>
    </div>
  );
}
