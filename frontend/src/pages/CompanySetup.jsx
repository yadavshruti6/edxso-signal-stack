import React, { useState } from 'react';
import api from '../api.js';
import { Empty, ErrorBox, Loading } from '../components.jsx';

export default function CompanySetup({
  companies,
  activeCompany,
  activeId,
  setActiveId,
  reloadCompanies,
}) {
  const [form, setForm] = useState({ name: '', website: '', industry: '', description: '' });
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState(null);
  const [createMsg, setCreateMsg] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [editError, setEditError] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [contextMsg, setContextMsg] = useState(null);
  const [contextForm, setContextForm] = useState({ description: '', segments: '', products: '' });

  const create = async (e) => {
    e.preventDefault();
    setCreateError(null);
    setCreateMsg(null);
    setCreating(true);
    try {
      const created = await api.createCompany({
        name: form.name.trim(),
        website: form.website.trim(),
        industry: form.industry.trim(),
        description: form.description.trim(),
      });
      setForm({ name: '', website: '', industry: '', description: '' });
      await reloadCompanies();
      const newId = created?.id || created?.company?.id;
      if (newId) setActiveId(newId);
      setCreateMsg(
        'Company created. Research has run on its homepage and 10 interview questions were generated — review them on the Research and Interview pages.'
      );
    } catch (err) {
      setCreateError(err);
    } finally {
      setCreating(false);
    }
  };

  const startEdit = (c) => {
    setEditingId(c.id);
    setEditForm({
      name: c.name || '',
      website: c.website || '',
      industry: c.industry || '',
      description: c.description || '',
    });
    setEditError(null);
  };

  const saveEdit = async (e) => {
    e.preventDefault();
    setSavingEdit(true);
    setEditError(null);
    try {
      await api.updateCompany(editingId, editForm);
      setEditingId(null);
      setEditForm(null);
      await reloadCompanies();
    } catch (err) {
      setEditError(err);
    } finally {
      setSavingEdit(false);
    }
  };

  const submitContext = async (e) => {
    e.preventDefault();
    setContextMsg(null);
    try {
      const res = await api.updateContext(activeId, {
        description: contextForm.description || undefined,
        segments: contextForm.segments
          ? contextForm.segments.split(',').map((s) => s.trim()).filter(Boolean)
          : undefined,
        products: contextForm.products
          ? contextForm.products.split(',').map((s) => s.trim()).filter(Boolean)
          : undefined,
      });
      const summary = res?.summary || res?.what_changed || res;
      setContextMsg(
        typeof summary === 'string'
          ? summary
          : 'Context updated. Sources were reassessed against the new context — check the Signal Stack page for sources flagged to pause or remove and newly proposed sources.'
      );
      await reloadCompanies();
    } catch (err) {
      setContextMsg(`Context update failed: ${err.message}`);
    }
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Company Setup</h1>
          <div className="sub">
            Companies under monitoring. Creating a company runs homepage research and generates
            its 10 interview questions.
          </div>
        </div>
      </div>

      {companies.length === 0 ? (
        <Empty title="No companies yet">
          Create your first company below. The demo company is MeetUniversity
          (https://www.meetuniversity.com).
        </Empty>
      ) : (
        <div className="card">
          <h2>Companies</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Website</th>
                  <th>Industry</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {companies.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <strong>{c.name}</strong>
                      {c.description && (
                        <div className="small muted">{c.description.slice(0, 140)}</div>
                      )}
                    </td>
                    <td>
                      {c.website ? (
                        <a href={c.website} target="_blank" rel="noreferrer">
                          {c.website}
                        </a>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>{c.industry || '—'}</td>
                    <td>
                      {String(c.id) === String(activeId) ? (
                        <span className="badge teal">Active</span>
                      ) : (
                        <button className="small" onClick={() => setActiveId(c.id)}>
                          Set active
                        </button>
                      )}
                    </td>
                    <td>
                      <button className="small" onClick={() => startEdit(c)}>
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {editingId && editForm && (
        <div className="card">
          <h2>Edit company profile</h2>
          {editError && <ErrorBox error={editError} />}
          <form onSubmit={saveEdit}>
            <div className="form-row">
              <div>
                <label htmlFor="edit-name">Name</label>
                <input
                  id="edit-name"
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  required
                />
              </div>
              <div>
                <label htmlFor="edit-website">Website</label>
                <input
                  id="edit-website"
                  value={editForm.website}
                  onChange={(e) => setEditForm({ ...editForm, website: e.target.value })}
                />
              </div>
              <div>
                <label htmlFor="edit-industry">Industry</label>
                <input
                  id="edit-industry"
                  value={editForm.industry}
                  onChange={(e) => setEditForm({ ...editForm, industry: e.target.value })}
                />
              </div>
            </div>
            <label htmlFor="edit-description">Description</label>
            <textarea
              id="edit-description"
              rows={3}
              value={editForm.description}
              onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
            />
            <div className="form-actions">
              <button type="submit" className="primary" disabled={savingEdit}>
                {savingEdit ? 'Saving…' : 'Save changes'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setEditForm(null);
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="card">
        <h2>Add a new company</h2>
        {createError && <ErrorBox error={createError} />}
        {createMsg && <div className="alert success">{createMsg}</div>}
        <form onSubmit={create}>
          <div className="form-row">
            <div>
              <label htmlFor="new-name">Name *</label>
              <input
                id="new-name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. MeetUniversity"
                required
              />
            </div>
            <div>
              <label htmlFor="new-website">Website</label>
              <input
                id="new-website"
                value={form.website}
                onChange={(e) => setForm({ ...form, website: e.target.value })}
                placeholder="https://www.meetuniversity.com"
              />
            </div>
            <div>
              <label htmlFor="new-industry">Industry</label>
              <input
                id="new-industry"
                value={form.industry}
                onChange={(e) => setForm({ ...form, industry: e.target.value })}
                placeholder="e.g. EdTech — study abroad"
              />
            </div>
          </div>
          <label htmlFor="new-description">Description</label>
          <textarea
            id="new-description"
            rows={3}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="What the company does, its products and who its customers are."
          />
          <div className="form-actions">
            <button type="submit" className="primary" disabled={creating}>
              {creating ? 'Creating & researching…' : 'Create company'}
            </button>
          </div>
          <p className="small muted" style={{ marginTop: 10 }}>
            Creating a company fetches its homepage, proposes verified facts, and generates the
            10-question interview.
          </p>
        </form>
      </div>

      {activeCompany && (
        <div className="card">
          <h2>Context change — reassessment</h2>
          <p className="small muted">
            If {activeCompany.name}&apos;s focus changes (for example, Zerodha shifting from
            active traders to long-term mutual-fund investors), update the context here. The
            system stores the before/after, recomputes every source&apos;s relevance, flags
            sources that dropped below threshold, and runs discovery for new sources.
          </p>
          {contextMsg && <div className="alert info">{contextMsg}</div>}
          <form onSubmit={submitContext}>
            <label htmlFor="ctx-description">New description</label>
            <textarea
              id="ctx-description"
              rows={3}
              value={contextForm.description}
              onChange={(e) => setContextForm({ ...contextForm, description: e.target.value })}
              placeholder="Describe the new focus…"
            />
            <div className="form-row">
              <div>
                <label htmlFor="ctx-segments">Segments (comma-separated)</label>
                <input
                  id="ctx-segments"
                  value={contextForm.segments}
                  onChange={(e) => setContextForm({ ...contextForm, segments: e.target.value })}
                  placeholder="long-term investors, mutual fund buyers"
                />
              </div>
              <div>
                <label htmlFor="ctx-products">Products (comma-separated)</label>
                <input
                  id="ctx-products"
                  value={contextForm.products}
                  onChange={(e) => setContextForm({ ...contextForm, products: e.target.value })}
                  placeholder="Coin, mutual funds"
                />
              </div>
            </div>
            <div className="form-actions">
              <button type="submit" className="primary">
                Update context &amp; reassess sources
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
