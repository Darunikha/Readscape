import { importRows } from '../services/goodreadsImport.js';
import { badRequest } from '../utils/httpError.js';

const MAX_BATCH = 20;

export async function goodreads(req, res) {
  const { rows, options = {} } = req.body || {};
  if (!Array.isArray(rows) || !rows.length) throw badRequest('There are no books to import');
  if (rows.length > MAX_BATCH) throw badRequest(`Send at most ${MAX_BATCH} books at a time`);
  const results = await importRows(req.user._id, rows, { reviews: options.reviews !== false, shelves: options.shelves !== false });
  res.json({ results });
}
