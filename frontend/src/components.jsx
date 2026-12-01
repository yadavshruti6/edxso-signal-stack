import React from 'react';

export function Loading({ text = 'Loading…' }) {
  return <div className="loading">{text}</div>;
}

export function ErrorBox({ error, onRetry }) {
  if (!error) return null;
  return (
    <div className="alert error">
      <strong>Couldn&apos;t load this data.</strong> {String(error.message || error)}
      {onRetry ? (
        <>
          {' '}
          <button className="small" onClick={onRetry}>Retry</button>
        </>
      ) : null}
    </div>
  );
}

export function Empty({ title, children }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      <div style={{ marginTop: 6 }}>{children}</div>
    </div>
  );
}

export function Badge({ tone = 'grey', children }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

export function statusTone(status) {
  switch ((status || '').toLowerCase()) {
    case 'active':
    case 'verified':
    case 'ok':
      return 'green';
    case 'paused':
    case 'interpretation':
    case 'partial':
      return 'amber';
    case 'dead':
    case 'failed':
      return 'red';
    case 'proposed':
      return 'navy';
    default:
      return 'grey';
  }
}

export function fmtDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

export function fmtDay(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-IN', { dateStyle: 'medium' });
}

export function ScoreBar({ label, value }) {
  const v = Number(value) || 0;
  const cls = v >= 70 ? '' : v >= 40 ? 'low' : 'crit';
  return (
    <div className="score-row">
      <span>{label}</span>
      <div className="score-bar">
        <div className={cls} style={{ width: `${Math.max(0, Math.min(100, v))}%` }} />
      </div>
      <strong>{v}</strong>
    </div>
  );
}

export function Score({ label, value }) {
  return <ScoreBar label={label} value={value} />;
}
