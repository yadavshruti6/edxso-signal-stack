// Signal Stack — internal-upload parsing (BUILD_SPEC §uploads).
// CSV / TXT / PDF / XLSX -> internal developments, labelled user-provided.
// Status interpretation: a record that explicitly says "verified" keeps
// status verified; everything else is 'interpretation' (user-provided, not
// independently confirmed). Nothing here is fetched from the web.
import pdfParse from 'pdf-parse';
import XLSX from 'xlsx';

export const SUPPORTED_EXTENSIONS = ['.csv', '.txt', '.pdf', '.xlsx'];

export function extOf(filename) {
  const m = String(filename || '').toLowerCase().match(/\.[a-z0-9]+$/);
  return m ? m[0] : '';
}

function normaliseRecord(r) {
  const title = String(r.title || r.heading || r.name || '').trim();
  if (!title) return null;
  const snippet = String(r.snippet || r.description || r.summary || r.text || r.details || '').trim().slice(0, 400);
  const rawStatus = String(r.status || '').trim().toLowerCase();
  const status = rawStatus === 'verified' ? 'verified' : 'interpretation';
  let published_at = null;
  const rawDate = r.published_at || r.date || r.published || '';
  if (rawDate) {
    const d = new Date(String(rawDate).trim());
    if (!Number.isNaN(d.getTime())) published_at = d.toISOString();
  }
  return {
    title,
    snippet,
    published_at,
    category: String(r.category || 'internal').trim().toLowerCase() || 'internal',
    status,
    source_label: String(r.source || r.source_name || '').trim() || null,
  };
}

// Minimal CSV parser (handles quoted fields and embedded commas/newlines).
export function parseCsvText(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const src = String(text || '').replace(/\r\n/g, '\n');
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i += 1; }
        else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field); field = ''; rows.push(row); row = []; }
    else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const cleaned = rows.filter((r) => r.some((c) => String(c).trim() !== ''));
  if (cleaned.length < 2) return [];
  const headers = cleaned[0].map((h) => String(h).trim().toLowerCase().replace(/[^a-z_]/g, '_'));
  const out = [];
  for (const r of cleaned.slice(1)) {
    const obj = {};
    headers.forEach((h, i) => { obj[h] = r[i] ?? ''; });
    const rec = normaliseRecord(obj);
    if (rec) out.push(rec);
  }
  return out;
}

// TXT / PDF plain text: blocks separated by blank lines; first line = title.
export function parseTextBlocks(text) {
  const blocks = String(text || '').split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const out = [];
  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    const title = lines[0].replace(/^[-*\d.)\s]+/, '').trim();
    const rec = normaliseRecord({ title, snippet: lines.slice(1).join(' ') });
    if (rec) out.push(rec);
  }
  return out;
}

export async function parseUpload(buffer, filename) {
  const ext = extOf(filename);
  if (!SUPPORTED_EXTENSIONS.includes(ext)) {
    throw new Error(`Unsupported file type "${ext}". Supported: ${SUPPORTED_EXTENSIONS.join(', ')}`);
  }
  if (ext === '.csv') return parseCsvText(buffer.toString('utf-8'));
  if (ext === '.txt') return parseTextBlocks(buffer.toString('utf-8'));
  if (ext === '.pdf') {
    const data = await pdfParse(buffer);
    return parseTextBlocks(data.text || '');
  }
  if (ext === '.xlsx') {
    const wb = XLSX.read(buffer, { type: 'buffer' });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
    const out = [];
    for (const row of rows) {
      const lowered = {};
      for (const [k, v] of Object.entries(row)) lowered[String(k).trim().toLowerCase().replace(/[^a-z_]/g, '_')] = v;
      const rec = normaliseRecord(lowered);
      if (rec) out.push(rec);
    }
    return out;
  }
  return [];
}
