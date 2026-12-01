import React, { useEffect, useState } from 'react';
import api from '../api.js';
import { Badge, Empty, ErrorBox, Loading, fmtDate } from '../components.jsx';

function FactRow({ fact, onEdit, onDelete }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(fact.fact || '');
  const [url, setUrl] = useState(fact.source_url || '');
  const [status, setStatus] = useState(fact.status || 'assumed');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState(null);

  if (!editing) {
    return (
      <tr>
        <td>{fact.fact}</td>
        <td>
          {fact.source_url ? (
            <a href={fact.source_url} target="_blank" rel="noreferrer">
              Source
            </a>
          ) : (
            '—'
          )}
          <div className="small muted">Accessed {fmtDate(fact.accessed_at)}</div>
        </td>
        <td>
          <Badge tone={fact.status === 'verified' ? 'green' : 'amber'}>{fact.status}</Badge>
        </td>
        <td>
          <button className="small" onClick={() => setEditing(true)}>
            Edit
          </button>{' '}
          <button className="small danger" onClick={() => onDelete(fact)}>
            Delete
          </button>
        </td>
      </tr>
    );
  }

  const save = async () => {
    setSaving(true);
    setErr(null);
    try {
      await onEdit(fact, { fact: text, source_url: url, status });
      setEditing(false);
    } catch (e) {
      setErr(e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <tr>
      <td colSpan={4}>
        {err && <ErrorBox error={err} />}
        <label>Fact</label>
        <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} />
        <label>Source URL</label>
        <input value={url} onChange={(e) => setUrl(e.target.value)} />
        <label>Status</label>
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="verified">Verified</option>
          <option value="assumed">Assumed</option>
        </select>
        <div className="form-actions">
          <button className="primary small" onClick={save} disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button className="small" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </div>
      </td>
    </tr>
  );
}

export default function Research({ activeCompany, activeId }) {
  const [facts, setFacts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [newFact, setNewFact] = useState({ fact: '', source_url: '', status: 'assumed' });
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState(null);
  const [researching, setResearching] = useState(false);
  const [proposed, setProposed] = useState(null);
  const [notice, setNotice] = useState(null);

  const load = async () => {
    if (!activeId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.listFacts(activeId);
      setFacts(Array.isArray(data) ? data : data.facts || []);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    setProposed(null);
    setNotice(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  const add = async (e) => {
    e.preventDefault();
    setAdding(true);
    setAddError(null);
    try {
      await api.addFact(activeId, newFact);
      setNewFact({ fact: '', source_url: '', status: 'assumed' });
      await load();
    } catch (err) {
      setAddError(err);
    } finally {
      setAdding(false);
    }
  };

  const edit = async (fact, payload) => {
    await api.updateFact(fact.id, payload);
    await load();
  };

  const remove = async (fact) => {
    if (!window.confirm(`Delete this fact?\n\n${fact.fact}`)) return;
    await api.deleteFact(fact.id);
    await load();
  };

  const rerun = async () => {
    setResearching(true);
    setNotice(null);
    setProposed(null);
    try {
      const res = await api.runResearch(activeId);
      const list = res?.proposed || res?.facts || res?.proposed_facts || [];
      setProposed(Array.isArray(list) ? list : []);
      setNotice(
        'Research re-ran. Proposed facts below are suggestions from the homepage — confirm the ones that are correct before adding them.'
      );
    } catch (err) {
      setNotice(`Research failed: ${err.message}`);
    } finally {
      setResearching(false);
    }
  };

  const confirmProposed = async (p) => {
    await api.addFact(activeId, {
      fact: p.fact || p.text || '',
      source_url: p.source_url || p.url || '',
      status: p.status || 'assumed',
    });
    setProposed((prev) => prev.filter((x) => x !== p));
    await load();
  };

  if (!activeCompany) {
    return (
      <div>
        <div className="page-head">
          <h1>Research</h1>
        </div>
        <Empty title="No company selected">
          Add a company under Company Setup first.
        </Empty>
      </div>
    );
  }

  const verified = facts.filter((f) => f.status === 'verified');
  const assumed = facts.filter((f) => f.status !== 'verified');

  const column = (title, list, tone) => (
    <div className="card">
      <h2>
        {title} <span className="badge grey">{list.length}</span>
      </h2>
      {list.length === 0 ? (
        <Empty title={`No ${title.toLowerCase()} yet`}>
          {tone === 'verified'
            ? 'Nothing has been verified against a source yet. Add facts with a source link and mark them verified, or re-run research.'
            : 'No assumptions recorded. Assumptions are clearly labelled — never presented as verified facts.'}
        </Empty>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Fact</th>
                <th>Source</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {list.map((f) => (
                <FactRow key={f.id} fact={f} onEdit={edit} onDelete={remove} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Research — {activeCompany.name}</h1>
          <div className="sub">
            Verified facts are grounded in a source; assumptions are labelled as such and never
            presented as verified.
          </div>
        </div>
        <div className="actions">
          <button className="primary" onClick={rerun} disabled={researching}>
            {researching ? 'Re-running…' : 'Re-run research'}
          </button>
        </div>
      </div>

      {notice && <div className="alert info">{notice}</div>}
      {error && <ErrorBox error={error} onRetry={load} />}
      {loading && <Loading text="Loading facts…" />}

      {proposed && (
        <div className="card">
          <h2>Proposed facts from the latest research run</h2>
          {proposed.length === 0 ? (
            <p className="muted">No new facts were proposed — the homepage yielded nothing new.</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Proposed fact</th>
                    <th>Source</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {proposed.map((p, i) => (
                    <tr key={i}>
                      <td>{p.fact || p.text}</td>
                      <td>
                        {p.source_url || p.url ? (
                          <a href={p.source_url || p.url} target="_blank" rel="noreferrer">
                            Source
                          </a>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        <button className="small primary" onClick={() => confirmProposed(p)}>
                          Confirm &amp; add
                        </button>{' '}
                        <button
                          className="small"
                          onClick={() => setProposed((prev) => prev.filter((x) => x !== p))}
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
        </div>
      )}

      <div className="grid two">
        {column('Verified facts', verified, 'verified')}
        {column('Assumptions', assumed, 'assumed')}
      </div>

      <div className="card">
        <h2>Add a fact</h2>
        {addError && <ErrorBox error={addError} />}
        <form onSubmit={add}>
          <label htmlFor="fact-text">Fact *</label>
          <textarea
            id="fact-text"
            rows={2}
            value={newFact.fact}
            onChange={(e) => setNewFact({ ...newFact, fact: e.target.value })}
            required
            placeholder="e.g. MeetUniversity is a study-abroad counselling platform…"
          />
          <div className="form-row">
            <div>
              <label htmlFor="fact-url">Source URL</label>
              <input
                id="fact-url"
                value={newFact.source_url}
                onChange={(e) => setNewFact({ ...newFact, source_url: e.target.value })}
                placeholder="https://…"
              />
            </div>
            <div>
              <label htmlFor="fact-status">Status</label>
              <select
                id="fact-status"
                value={newFact.status}
                onChange={(e) => setNewFact({ ...newFact, status: e.target.value })}
              >
                <option value="verified">Verified</option>
                <option value="assumed">Assumed</option>
              </select>
            </div>
          </div>
          <div className="form-actions">
            <button type="submit" className="primary" disabled={adding}>
              {adding ? 'Adding…' : 'Add fact'}
            </button>
          </div>
          <p className="small muted">
            Mark a fact “verified” only when you have checked it against the linked source.
          </p>
        </form>
      </div>
    </div>
  );
}
