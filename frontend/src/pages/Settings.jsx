import React, { useEffect, useState } from 'react';
import api from '../api.js';
import { Empty, ErrorBox, Loading } from '../components.jsx';

const DEFAULTS = {
  briefing_time: '08:00',
  timezone: 'Asia/Kolkata',
  monitor_frequency_hours: 24,
  refresh_frequency_hours: 24,
  monthly_audit_day: 1,
};

export default function Settings({ activeCompany, activeId }) {
  const [form, setForm] = useState(DEFAULTS);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    if (!activeId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.getSettings(activeId);
      setForm({ ...DEFAULTS, ...(data.settings || data) });
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    setNotice(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      await api.updateSettings(activeId, {
        briefing_time: form.briefing_time,
        timezone: form.timezone,
        monitor_frequency_hours: Number(form.monitor_frequency_hours),
        refresh_frequency_hours: Number(form.refresh_frequency_hours),
        monthly_audit_day: Number(form.monthly_audit_day),
      });
      setNotice('Settings saved for ' + activeCompany.name + '.');
    } catch (err) {
      setNotice(`Save failed: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  if (!activeCompany) {
    return (
      <div>
        <div className="page-head">
          <h1>Settings</h1>
        </div>
        <Empty title="No company selected">Add a company under Company Setup first.</Empty>
      </div>
    );
  }

  if (loading) return <Loading text="Loading settings…" />;
  if (error) return <ErrorBox error={error} onRetry={load} />;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Settings — {activeCompany.name}</h1>
          <div className="sub">
            Briefing schedule and monitoring frequencies. Saved per company.
          </div>
        </div>
      </div>

      {notice && <div className="alert info">{notice}</div>}

      <div className="card">
        <form onSubmit={save}>
          <div className="form-row">
            <div>
              <label htmlFor="set-time">Briefing time (Monday brief)</label>
              <input
                id="set-time"
                type="time"
                value={form.briefing_time}
                onChange={(e) => setForm({ ...form, briefing_time: e.target.value })}
              />
              <p className="small muted">The weekly brief is generated on Mondays at this time.</p>
            </div>
            <div>
              <label htmlFor="set-tz">Timezone</label>
              <input
                id="set-tz"
                value={form.timezone}
                onChange={(e) => setForm({ ...form, timezone: e.target.value })}
                placeholder="Asia/Kolkata"
              />
            </div>
          </div>

          <div className="form-row">
            <div>
              <label htmlFor="set-monitor">Monitoring frequency (hours)</label>
              <input
                id="set-monitor"
                type="number"
                min={1}
                value={form.monitor_frequency_hours}
                onChange={(e) =>
                  setForm({ ...form, monitor_frequency_hours: e.target.value })
                }
              />
              <p className="small muted">How often the crawl sweep checks due sources.</p>
            </div>
            <div>
              <label htmlFor="set-refresh">Source refresh frequency (hours)</label>
              <input
                id="set-refresh"
                type="number"
                min={1}
                value={form.refresh_frequency_hours}
                onChange={(e) =>
                  setForm({ ...form, refresh_frequency_hours: e.target.value })
                }
              />
              <p className="small muted">How often each source&apos;s content is refreshed.</p>
            </div>
            <div>
              <label htmlFor="set-audit-day">Monthly audit day (1–28)</label>
              <input
                id="set-audit-day"
                type="number"
                min={1}
                max={28}
                value={form.monthly_audit_day}
                onChange={(e) => setForm({ ...form, monthly_audit_day: e.target.value })}
              />
              <p className="small muted">The audit runs at 09:00 on this day each month.</p>
            </div>
          </div>

          <div className="form-actions">
            <button type="submit" className="primary" disabled={saving}>
              {saving ? 'Saving…' : 'Save settings'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
