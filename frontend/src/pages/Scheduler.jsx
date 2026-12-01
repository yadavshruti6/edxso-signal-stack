import React, { useEffect, useState } from 'react';
import api from '../api.js';
import { Badge, Empty, ErrorBox, Loading, fmtDate, statusTone } from '../components.jsx';

export default function Scheduler({ activeCompany, activeId }) {
  const [status, setStatus] = useState(null);
  const [runs, setRuns] = useState([]);
  const [audit, setAudit] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [runningKind, setRunningKind] = useState(null);
  const [auditRunning, setAuditRunning] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [st, runList, latestAudit] = await Promise.all([
        api.schedulerStatus(),
        api.schedulerRuns().catch(() => []),
        activeId ? api.latestAudit(activeId).catch(() => null) : Promise.resolve(null),
      ]);
      setStatus(st);
      setRuns(Array.isArray(runList) ? runList : runList.runs || []);
      setAudit(latestAudit);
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

  const trigger = async (kind) => {
    setRunningKind(kind);
    setNotice(null);
    try {
      const res = await api.schedulerRun(kind, activeId);
      setNotice(
        `Manual ${kind} run finished: ${res?.status || 'ok'}.` +
          (res?.detail ? ` ${typeof res.detail === 'string' ? res.detail : ''}` : '')
      );
      await load();
    } catch (err) {
      setNotice(`Manual ${kind} run failed: ${err.message}`);
    } finally {
      setRunningKind(null);
    }
  };

  const runAudit = async () => {
    setAuditRunning(true);
    setNotice(null);
    try {
      const res = await api.runAudit(activeId);
      setAudit(res.audit || res);
      setNotice('Monthly audit complete — see the report below.');
      await load();
    } catch (err) {
      setNotice(`Audit failed: ${err.message}`);
    } finally {
      setAuditRunning(false);
    }
  };

  if (loading) return <Loading text="Loading scheduler…" />;
  if (error) return <ErrorBox error={error} onRetry={load} />;

  const nextRuns = status?.next_runs || status?.nextRuns || [];
  const recentRuns = runs.length ? runs : status?.recent_runs || status?.recentRuns || [];

  const renderAudit = () => {
    if (!audit) return null;
    const data = audit.audit || audit.report || audit;
    const dead = data.dead_urls || data.dead || [];
    const dups = data.duplicates || [];
    const declining = data.declining_relevance || data.declining || [];
    const recs = data.recommendations || [];
    return (
      <div className="card">
        <h2>Monthly audit report</h2>
        <p className="small muted">
          Run {fmtDate(audit.generated_at || audit.run_at || audit.created_at)}
        </p>
        <div className="grid two">
          <div>
            <h3>Dead URLs ({dead.length})</h3>
            {dead.length === 0 ? (
              <p className="muted small">No dead URLs found.</p>
            ) : (
              <ul className="brief-list">
                {dead.map((d, i) => (
                  <li key={i}>{typeof d === 'string' ? d : d.name || d.url || JSON.stringify(d)}</li>
                ))}
              </ul>
            )}
            <h3>Duplicates ({dups.length})</h3>
            {dups.length === 0 ? (
              <p className="muted small">No duplicate sources found.</p>
            ) : (
              <ul className="brief-list">
                {dups.map((d, i) => (
                  <li key={i}>{typeof d === 'string' ? d : d.url || JSON.stringify(d)}</li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h3>Declining relevance ({declining.length})</h3>
            {declining.length === 0 ? (
              <p className="muted small">No source is losing relevance.</p>
            ) : (
              <ul className="brief-list">
                {declining.map((d, i) => (
                  <li key={i}>{typeof d === 'string' ? d : d.name || d.url || JSON.stringify(d)}</li>
                ))}
              </ul>
            )}
            <h3>Recommendations ({recs.length})</h3>
            {recs.length === 0 ? (
              <p className="muted small">No recommendations — the stack looks healthy.</p>
            ) : (
              <ul className="brief-list">
                {recs.map((r, i) => (
                  <li key={i}>{typeof r === 'string' ? r : r.text || JSON.stringify(r)}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Scheduler</h1>
          <div className="sub">
            Weekly briefs, crawl sweeps and the monthly audit — computed from each company&apos;s
            settings. All runs are logged, including failures.
          </div>
        </div>
        <div className="actions">
          <button
            className="primary"
            onClick={() => trigger('crawl')}
            disabled={runningKind === 'crawl' || !activeId}
          >
            {runningKind === 'crawl' ? 'Running…' : 'Run crawl now'}
          </button>
          <button
            onClick={() => trigger('brief')}
            disabled={runningKind === 'brief' || !activeId}
          >
            {runningKind === 'brief' ? 'Running…' : 'Generate brief now'}
          </button>
          <button
            onClick={() => trigger('audit')}
            disabled={runningKind === 'audit' || !activeId}
          >
            {runningKind === 'audit' ? 'Running…' : 'Run monthly audit now'}
          </button>
        </div>
      </div>

      {notice && <div className="alert info">{notice}</div>}

      <div className="card">
        <h2>Next runs</h2>
        {Array.isArray(nextRuns) && nextRuns.length > 0 ? (
          <table>
            <thead>
              <tr>
                <th>Job</th>
                <th>Next run</th>
                <th>Schedule</th>
              </tr>
            </thead>
            <tbody>
              {nextRuns.map((r, i) => (
                <tr key={i}>
                  {/* The status endpoint returns one row per company
                      {company_name, next_brief, briefing_time, timezone, ...} —
                      not job-shaped {kind, next_at, schedule} rows. Render the
                      fields it actually sends. */}
                  <td>
                    {r.company_name
                      ? `Weekly brief — ${r.company_name}`
                      : r.kind || r.name || '—'}
                  </td>
                  <td>{fmtDate(r.next_brief || r.next_at || r.at || r.next_run)}</td>
                  <td>
                    {r.briefing_time
                      ? `Mondays ${r.briefing_time}${r.timezone ? ` ${r.timezone}` : ''}`
                      : r.schedule || r.cron || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty title="No next runs computed">
            The scheduler computes next runs from each company&apos;s settings (briefing time,
            monitoring frequency, audit day). Configure them in Settings.
          </Empty>
        )}
        <p className="small muted">
          Crawl sweeps run hourly for sources whose check interval is due. The weekly brief runs
          on Mondays at the configured briefing time; the audit runs monthly on the configured
          day at 09:00.
        </p>
      </div>

      <div className="card">
        <h2>Recent runs</h2>
        {recentRuns.length === 0 ? (
          <Empty title="No runs recorded yet">
            No scheduled or manual run has been logged. Use the manual trigger buttons above to
            run a crawl, brief or audit now.
          </Empty>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Kind</th>
                  <th>Started</th>
                  <th>Finished</th>
                  <th>Status</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {recentRuns.map((r) => (
                  <tr key={r.id}>
                    <td>{r.kind}</td>
                    <td>{fmtDate(r.started_at)}</td>
                    <td>{fmtDate(r.finished_at)}</td>
                    <td>
                      <Badge tone={statusTone(r.status)}>{r.status}</Badge>
                    </td>
                    <td className="small">
                      {r.detail
                        ? typeof r.detail === 'string'
                          ? r.detail
                          : JSON.stringify(r.detail)
                        : r.detail_json
                          ? typeof r.detail_json === 'string'
                            ? r.detail_json
                            : JSON.stringify(r.detail_json)
                          : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {activeCompany && (
        <div className="card">
          <h2>Monthly source-health audit — {activeCompany.name}</h2>
          <p className="small muted">
            Checks for dead URLs, duplicate sources and sources whose relevance is declining, and
            recommends pauses or removals.
          </p>
          <button onClick={runAudit} disabled={auditRunning}>
            {auditRunning ? 'Running audit…' : 'Run audit now'}
          </button>
        </div>
      )}

      {renderAudit()}
    </div>
  );
}
