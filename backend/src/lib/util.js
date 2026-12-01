// Shared route helpers.
import { getCompany } from '../db.js';

export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function requireCompany(db) {
  return (req, res, next) => {
    const company = getCompany(db, req.params.id);
    if (!company) return res.status(404).json({ error: 'company not found' });
    req.company = company;
    next();
  };
}

export function parsePagination(req) {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 25));
  return { page, limit, offset: (page - 1) * limit };
}

export function publicCompany(row) {
  if (!row) return null;
  const { context_json, ...rest } = row;
  let context = {};
  try { context = JSON.parse(context_json || '{}'); } catch { context = {}; }
  return { ...rest, context };
}
