// Signal Stack — Monday Morning Brief generator (BUILD_SPEC §Brief).
// 10 sections, rule-based, evidence-grounded. Opportunities >=3 only from real
// opportunity developments — if fewer exist, the brief says so explicitly and
// never invents. Every recommendation cites a specific development + its link.
import { nowIso } from '../db.js';

export const SECTION_TITLES = [
  'Executive Summary',
  'Customer Signals',
  'Competitor Intelligence',
  'Market Intelligence',
  'Internal Business Intelligence',
  'Opportunities Identified',
  'Risks & Threats',
  'Recommended Actions for This Week',
  'What We Should Watch',
  'Source Appendix',
];

export function mondayOf(date = new Date()) {
  const d = new Date(date);
  const day = d.getDay(); // 0 Sun .. 6 Sat
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d.toISOString().slice(0, 10);
}

function devLine(d) {
  return {
    id: d.id,
    title: d.title,
    link: d.link,
    snippet: d.snippet,
    published_at: d.published_at,
    fetched_at: d.fetched_at,
    category: d.category,
    competitor: d.competitor,
    dtype: d.dtype,
    relevance: d.relevance,
    impact: d.impact,
    urgency: d.urgency,
    priority: d.priority,
    credibility: d.credibility,
    evidence_strength: d.evidence_strength,
    status: d.status,
    why_it_matters: d.why_it_matters,
    business_area: d.business_area,
    suggested_action: d.suggested_action,
    source_name: d.source_name,
  };
}

function emptyNote(section, companyName) {
  return `No developments in this category for ${companyName} in the brief window. Nothing to report here — check the Source Appendix for what was monitored.`;
}

/**
 * Build the brief content object (not yet stored). Window defaults to 7 days
 * of fetched developments; falls back to "all developments so far" if the
 * window is empty, and says so in the brief.
 */
export function buildBriefContent(db, company, { windowDays = 7 } = {}) {
  const since = new Date(Date.now() - windowDays * 24 * 3600 * 1000).toISOString();
  let rows = db.prepare(
    `SELECT d.*, s.name AS source_name FROM developments d
     LEFT JOIN sources s ON s.id = d.source_id
     WHERE d.company_id = ? AND d.fetched_at >= ?
     ORDER BY d.priority DESC, d.fetched_at DESC`,
  ).all(company.id, since);
  let windowNote = `Developments fetched in the last ${windowDays} days.`;
  if (rows.length === 0) {
    rows = db.prepare(
      `SELECT d.*, s.name AS source_name FROM developments d
       LEFT JOIN sources s ON s.id = d.source_id
       WHERE d.company_id = ?
       ORDER BY d.priority DESC, d.fetched_at DESC`,
    ).all(company.id);
    windowNote = `No developments were fetched in the last ${windowDays} days, so this brief covers all developments recorded so far.`;
  }

  const byCat = (cat) => rows.filter((r) => r.category === cat).map(devLine);
  const opps = rows.filter((r) => r.dtype === 'opportunity').map(devLine);
  const threats = rows.filter((r) => r.dtype === 'threat').map(devLine);
  const top5 = rows.slice(0, 5).map(devLine);

  const sections = [];

  // 1. Executive Summary — top 5 by priority, one line each + why it matters.
  sections.push({
    n: 1, title: 'Executive Summary',
    window_note: windowNote,
    items: top5.map((d) => ({
      line: d.title,
      why_it_matters: d.why_it_matters,
      link: d.link, priority: d.priority, dtype: d.dtype,
    })),
    note: top5.length === 0 ? `No developments recorded for ${company.name} yet. Run a crawl first, then regenerate the brief.` : null,
  });

  // 2–5. Category sections.
  for (const [n, title, cat] of [
    [2, 'Customer Signals', 'customer'],
    [3, 'Competitor Intelligence', 'competitor'],
    [4, 'Market Intelligence', 'market'],
    [5, 'Internal Business Intelligence', 'internal'],
  ]) {
    const items = byCat(cat);
    sections.push({
      n, title, items,
      note: items.length === 0 ? emptyNote(title, company.name) : null,
    });
  }

  // 6. Opportunities — >=3 only from real opportunity developments.
  sections.push({
    n: 6, title: 'Opportunities Identified',
    items: opps.map((d) => ({
      ...d,
      evidence_link: d.link,
      next_step: d.suggested_action,
    })),
    note: opps.length === 0
      ? `No opportunity developments were found for ${company.name} in this window. No opportunities are claimed — run more crawls or add sources to surface them.`
      : opps.length < 3
        ? `Only ${opps.length} opportunity development${opps.length === 1 ? '' : 's'} found in this window (fewer than 3). Listed below as-is; no additional opportunities have been invented.`
        : null,
  });

  // 7. Risks & Threats.
  sections.push({
    n: 7, title: 'Risks & Threats',
    items: threats.map((d) => ({ ...d, evidence_link: d.link })),
    note: threats.length === 0 ? `No threat developments were found for ${company.name} in this window.` : null,
  });

  // 8. Recommended Actions — prioritised, reason, suggested owner by business area, checkbox tracking.
  const actionPool = [...opps, ...threats, ...top5].filter(
    (d, i, arr) => arr.findIndex((x) => x.id === d.id) === i,
  ).slice(0, 8);
  sections.push({
    n: 8, title: 'Recommended Actions for This Week',
    items: actionPool.map((d, i) => ({
      action_idx: i,
      action: d.suggested_action,
      reason: d.why_it_matters,
      owner_area: d.business_area || 'Strategy',
      evidence_title: d.title,
      evidence_link: d.link,
      priority: d.priority,
      done: false,
    })),
    note: actionPool.length === 0 ? 'No actions can be recommended yet — no developments in the brief window.' : null,
  });

  // 9. What We Should Watch — priority 40–60, or novel neutral items.
  const watch = rows
    .filter((r) => (r.priority >= 40 && r.priority <= 60) || (r.dtype === 'neutral' && r.relevance >= 60))
    .filter((r) => !top5.some((t) => t.id === r.id))
    .slice(0, 8)
    .map(devLine);
  sections.push({
    n: 9, title: 'What We Should Watch',
    items: watch,
    note: watch.length === 0 ? 'Nothing in the 40–60 priority band this week. All developments are either in the top 5 or below the watch threshold.' : null,
  });

  // 10. Source Appendix — every development in the window.
  sections.push({
    n: 10, title: 'Source Appendix',
    items: rows.map(devLine),
    note: rows.length === 0 ? 'No developments in the brief window.' : null,
  });

  return {
    title: `Monday Morning Brief — ${company.name}`,
    monday_date: mondayOf(),
    generated_at: nowIso(),
    window_note: windowNote,
    total_developments: rows.length,
    opportunities_count: opps.length,
    threats_count: threats.length,
    sections,
  };
}

/** Generate + store a brief for a company. Returns the stored row (content parsed). */
export function generateBrief(db, company, opts = {}) {
  const content = buildBriefContent(db, company, opts);
  const res = db.prepare(
    `INSERT INTO briefs (company_id, generated_at, monday_date, title, content_json)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(company.id, content.generated_at, content.monday_date, content.title, JSON.stringify(content));
  const row = db.prepare('SELECT * FROM briefs WHERE id = ?').get(res.lastInsertRowid);
  row.content = JSON.parse(row.content_json);
  return row;
}

/** Render a stored brief as Markdown (for ?format=md export). */
export function renderBriefMarkdown(company, briefRow) {
  const c = typeof briefRow.content_json === 'string' ? JSON.parse(briefRow.content_json) : briefRow.content_json;
  const lines = [
    `# ${c.title}`,
    '',
    `**Monday:** ${c.monday_date} · **Generated:** ${c.generated_at}`,
    '',
    `_${c.window_note}_`,
    '',
  ];
  for (const s of c.sections) {
    lines.push(`## ${s.n}. ${s.title}`);
    lines.push('');
    if (s.note) lines.push(`${s.note}`, '');
    if (s.n === 1) {
      for (const it of s.items) {
        lines.push(`- **${it.line}** (priority ${it.priority}, ${it.dtype})`);
        lines.push(`  - Why it matters: ${it.why_it_matters}`);
        if (it.link) lines.push(`  - Evidence: ${it.link}`);
      }
      lines.push('');
    } else if (s.n === 6) {
      for (const it of s.items) {
        lines.push(`- **${it.title}** (priority ${it.priority}, impact ${it.impact})`);
        lines.push(`  - ${it.why_it_matters}`);
        lines.push(`  - Next step: ${it.next_step}`);
        if (it.evidence_link) lines.push(`  - Evidence: ${it.evidence_link}`);
      }
      lines.push('');
    } else if (s.n === 7) {
      for (const it of s.items) {
        lines.push(`- **${it.title}** (priority ${it.priority}, urgency ${it.urgency})`);
        lines.push(`  - ${it.why_it_matters}`);
        if (it.evidence_link) lines.push(`  - Evidence: ${it.evidence_link}`);
      }
      lines.push('');
    } else if (s.n === 8) {
      for (const it of s.items) {
        lines.push(`- [${it.done ? 'x' : ' '}] **${it.action}** (owner area: ${it.owner_area}, priority ${it.priority})`);
        lines.push(`  - Reason: ${it.reason}`);
        if (it.evidence_link) lines.push(`  - Evidence: ${it.evidence_title} — ${it.evidence_link}`);
      }
      lines.push('');
    } else if (s.n === 10) {
      for (const it of s.items) {
        lines.push(`- **${it.title}** — ${it.source_name || 'unknown source'}`);
        lines.push(`  - Link: ${it.link || '—'} · Published: ${it.published_at || 'date not stated'} · Discovered: ${it.fetched_at}`);
        lines.push(`  - Status: ${it.status} · Credibility ${it.credibility} · Evidence ${it.evidence_strength}`);
        if (it.snippet) lines.push(`  - Snippet: ${it.snippet}`);
      }
      lines.push('');
    } else {
      for (const it of s.items) {
        lines.push(`- **${it.title}** (priority ${it.priority}, ${it.dtype})`);
        lines.push(`  - ${it.why_it_matters}`);
        if (it.link) lines.push(`  - Evidence: ${it.link}`);
      }
      lines.push('');
    }
  }
  return lines.join('\n');
}
