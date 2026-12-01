// Signal Stack API client.
// Base: VITE_API_URL in production (e.g. the Render backend URL).
// In local dev the Vite proxy forwards /api -> http://localhost:4000.
const BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '') || '';

async function req(path, { method = 'GET', body, isForm = false } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: isForm ? {} : { 'Content-Type': 'application/json' },
    body: isForm ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const msg = (data && data.error) || (data && data.message) || `Request failed (${res.status})`;
    const err = new Error(msg);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

// Downloads a response as a file (used for transcript / brief Markdown export).
async function download(path, filename) {
  const res = await fetch(`${BASE}${path}`);
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const api = {
  health: () => req('/api/health'),

  // Companies
  listCompanies: () => req('/api/companies'),
  createCompany: (payload) => req('/api/companies', { method: 'POST', body: payload }),
  getCompany: (id) => req(`/api/companies/${id}`),
  updateCompany: (id, payload) => req(`/api/companies/${id}`, { method: 'PUT', body: payload }),
  updateContext: (id, newContext) =>
    req(`/api/companies/${id}/context`, { method: 'POST', body: { newContext } }),
  getDashboard: (id) => req(`/api/companies/${id}/dashboard`),

  // Research / facts
  listFacts: (id) => req(`/api/companies/${id}/facts`),
  addFact: (id, payload) => req(`/api/companies/${id}/facts`, { method: 'POST', body: payload }),
  updateFact: (factId, payload) => req(`/api/facts/${factId}`, { method: 'PUT', body: payload }),
  deleteFact: (factId) => req(`/api/facts/${factId}`, { method: 'DELETE' }),
  runResearch: (id) => req(`/api/companies/${id}/research`, { method: 'POST' }),

  // Interview
  getInterview: (id) => req(`/api/companies/${id}/interview`),
  answerQuestion: (id, payload) =>
    req(`/api/companies/${id}/interview/answer`, { method: 'POST', body: payload }),
  updateAnswer: (answerId, payload) =>
    req(`/api/interview/answers/${answerId}`, { method: 'PUT', body: payload }),
  getTranscript: (id) => req(`/api/companies/${id}/interview/transcript`),
  downloadTranscript: (id, format = 'md') =>
    download(
      `/api/companies/${id}/interview/transcript?format=${format}`,
      `interview-transcript-${id}.${format === 'md' ? 'md' : 'json'}`
    ),
  generateInterview: (id) => req(`/api/companies/${id}/interview/generate`, { method: 'POST' }),

  // Competitors
  listCompetitors: (id) => req(`/api/companies/${id}/competitors`),
  addCompetitor: (id, payload) =>
    req(`/api/companies/${id}/competitors`, { method: 'POST', body: payload }),
  updateCompetitor: (companyId, competitorId, payload) =>
    req(`/api/companies/${companyId}/competitors/${competitorId}`, { method: 'PUT', body: payload }),
  deleteCompetitor: (companyId, competitorId) =>
    req(`/api/companies/${companyId}/competitors/${competitorId}`, { method: 'DELETE' }),

  // Sources
  listSources: (id) => req(`/api/companies/${id}/sources`),
  addSource: (id, payload) => req(`/api/companies/${id}/sources`, { method: 'POST', body: payload }),
  updateSource: (sourceId, payload) =>
    req(`/api/sources/${sourceId}`, { method: 'PUT', body: payload }),
  deleteSource: (sourceId) => req(`/api/sources/${sourceId}`, { method: 'DELETE' }),
  discoverSources: (id) => req(`/api/companies/${id}/sources/discover`, { method: 'POST' }),
  approveSource: (sourceId) => req(`/api/sources/${sourceId}/approve`, { method: 'POST' }),
  pauseSource: (sourceId) => req(`/api/sources/${sourceId}/pause`, { method: 'POST' }),
  sourceHistory: (sourceId) => req(`/api/sources/${sourceId}/history`),
  sourceDuplicates: (id) => req(`/api/companies/${id}/sources/duplicates`),

  // Crawl
  crawlCompany: (id) => req(`/api/companies/${id}/crawl`, { method: 'POST' }),
  crawlSource: (sourceId) => req(`/api/sources/${sourceId}/crawl`, { method: 'POST' }),
  crawlHistory: (id) => req(`/api/companies/${id}/crawl/history`),

  // Feed / developments
  listDevelopments: (id, params = {}) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    }
    const q = qs.toString();
    return req(`/api/companies/${id}/developments${q ? `?${q}` : ''}`);
  },

  // Brief
  generateBrief: (id) => req(`/api/companies/${id}/brief/generate`, { method: 'POST' }),
  latestBrief: (id) => req(`/api/companies/${id}/brief/latest`),
  listBriefs: (id) => req(`/api/companies/${id}/briefs`),
  downloadBriefMd: (briefId) =>
    download(`/api/briefs/${briefId}?format=md`, `brief-${briefId}.md`),
  toggleBriefAction: (briefId, actionIdx) =>
    req(`/api/briefs/${briefId}/actions/${actionIdx}/toggle`, { method: 'POST' }),

  // Scheduler / audit
  schedulerStatus: () => req('/api/scheduler/status'),
  schedulerRun: (kind, companyId) =>
    req('/api/scheduler/run', { method: 'POST', body: { kind, company_id: companyId } }),
  schedulerRuns: () => req('/api/scheduler/runs'),
  runAudit: (id) => req(`/api/companies/${id}/audit/run`, { method: 'POST' }),
  latestAudit: (id) => req(`/api/companies/${id}/audit/latest`),

  // Uploads
  uploadInternal: (id, file) => {
    const form = new FormData();
    form.append('file', file);
    return req(`/api/companies/${id}/uploads`, { method: 'POST', body: form, isForm: true });
  },
  listUploads: (id) => req(`/api/companies/${id}/uploads`),

  // Settings
  getSettings: (id) => req(`/api/companies/${id}/settings`),
  updateSettings: (id, payload) =>
    req(`/api/companies/${id}/settings`, { method: 'PUT', body: payload }),

  // Admin
  reseed: () => req('/api/admin/seed?confirm=yes', { method: 'POST' }),
};

export default api;
