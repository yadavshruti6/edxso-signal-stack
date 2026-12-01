import React, { useEffect, useState } from 'react';
import api from '../api.js';
import { Empty, ErrorBox, Loading, fmtDate } from '../components.jsx';

const ACCEPTED = '.csv,.txt,.pdf,.xlsx';

export default function Internal({ activeCompany, activeId }) {
  const [uploads, setUploads] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);

  const load = async () => {
    if (!activeId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.listUploads(activeId);
      setUploads(Array.isArray(data) ? data : data.uploads || []);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  const upload = async (e) => {
    e.preventDefault();
    if (!file) {
      setNotice('Choose a file first (.csv, .txt, .pdf or .xlsx).');
      return;
    }
    setUploading(true);
    setNotice(null);
    try {
      const res = await api.uploadInternal(activeId, file);
      const count = res?.records?.length ?? res?.records_created ?? res?.count;
      setNotice(
        `Uploaded ${file.name}` +
          (count != null ? ` — ${count} internal record(s) created.` : ' — records parsed into internal developments.')
      );
      setFile(null);
      e.target.reset();
      await load();
    } catch (err) {
      setNotice(`Upload failed: ${err.message}`);
    } finally {
      setUploading(false);
    }
  };

  const recordsOf = (u) => {
    if (Array.isArray(u.records_json)) return u.records_json;
    if (typeof u.records_json === 'string') {
      try {
        const parsed = JSON.parse(u.records_json);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    if (Array.isArray(u.records)) return u.records;
    return [];
  };

  if (!activeCompany) {
    return (
      <div>
        <div className="page-head">
          <h1>Internal Data</h1>
        </div>
        <Empty title="No company selected">Add a company under Company Setup first.</Empty>
      </div>
    );
  }

  if (loading) return <Loading text="Loading uploads…" />;
  if (error) return <ErrorBox error={error} onRetry={load} />;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Internal Data — {activeCompany.name}</h1>
          <div className="sub">
            Upload internal documents (sales notes, support tickets, meeting notes). They are
            parsed into internal developments, labelled user-provided, and feed the Internal
            section of the brief.
          </div>
        </div>
      </div>

      {notice && <div className="alert info">{notice}</div>}

      <div className="card">
        <h2>Upload a file</h2>
        <form onSubmit={upload}>
          <label htmlFor="internal-file">File (.csv, .txt, .pdf, .xlsx)</label>
          <input
            id="internal-file"
            type="file"
            accept={ACCEPTED}
            onChange={(e) => setFile(e.target.files?.[0] || null)}
          />
          <div className="form-actions">
            <button type="submit" className="primary" disabled={uploading || !file}>
              {uploading ? 'Uploading & parsing…' : 'Upload & parse'}
            </button>
          </div>
          <p className="small muted">
            Internal sources are never fetched from the web — uploads are the only way internal
            signal enters the stack.
          </p>
        </form>
      </div>

      <div className="card">
        <h2>Uploads</h2>
        {uploads.length === 0 ? (
          <Empty title="No uploads yet">
            Upload a .csv, .txt, .pdf or .xlsx file above. Each upload is parsed into internal
            records that appear in the Feed under the Internal category.
          </Empty>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>File</th>
                  <th>Type</th>
                  <th>Uploaded</th>
                  <th>Records produced</th>
                </tr>
              </thead>
              <tbody>
                {uploads.map((u) => {
                  const records = recordsOf(u);
                  return (
                    <tr key={u.id}>
                      <td>
                        <strong>{u.filename}</strong>
                      </td>
                      <td>{u.kind || '—'}</td>
                      <td>{fmtDate(u.uploaded_at)}</td>
                      <td>
                        {records.length > 0 ? (
                          <ul className="brief-list" style={{ marginBottom: 0 }}>
                            {records.map((r, i) => (
                              <li key={i}>
                                {typeof r === 'string' ? r : r.title || r.text || r.summary || JSON.stringify(r)}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <span className="muted">No records parsed</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
