// Admin: reseed demo data from seed/research.json (only with ?confirm=yes).
import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db } from '../db.js';
import { loadSeed } from '../seed.js';
import { asyncHandler } from '../lib/util.js';

export const router = Router();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export function seedFilePath() {
  return path.join(__dirname, '..', '..', 'seed', 'research.json');
}

router.post('/admin/seed', asyncHandler(async (req, res) => {
  if (req.query.confirm !== 'yes') {
    return res.status(400).json({ error: 'reseed requires ?confirm=yes' });
  }
  const file = seedFilePath();
  if (!fs.existsSync(file)) {
    return res.status(404).json({ error: 'seed/research.json not found — nothing to seed' });
  }
  const result = await loadSeed(db, file);
  res.json({ ok: true, ...result });
}));

export default router;
