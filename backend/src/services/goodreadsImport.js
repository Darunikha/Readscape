/*
 * Goodreads import. The browser parses the CSV and sends rows in small batches;
 * each batch is matched to real books (ISBN first, then title + author) and put
 * on the reader's shelves. Nothing already in the library is overwritten.
 */
import Book from '../models/Book.js';
import UserBook from '../models/UserBook.js';
import Review from '../models/Review.js';
import CustomShelf from '../models/CustomShelf.js';
import { findByIsbns } from './openLibrary.js';
import { reliableSearch } from './searchService.js';
import { validCover } from '../utils/bookIds.js';

const MAX_CUSTOM_SHELVES = 30;
const text = (v, max) => String(v ?? '').trim().slice(0, max);
const isbnOf = (v) => { const s = String(v ?? '').replace(/[^0-9Xx]/g, '').toUpperCase(); return s.length === 10 || s.length === 13 ? s : ''; };
const positive = (v, max) => { const n = Number(v); return Number.isInteger(n) && n > 0 && n <= max ? n : null; };
const date = (v) => {
  const m = String(v ?? '').match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
  return Number.isNaN(d.getTime()) || d.getTime() > Date.now() + 86400000 ? null : d;
};

export function cleanRow(raw = {}) {
  return {
    title: text(raw.title, 300),
    author: text(raw.author, 120).replace(/\s+/g, ' '),
    isbn13: isbnOf(raw.isbn13),
    isbn10: isbnOf(raw.isbn10),
    rating: positive(raw.rating, 5),
    review: text(raw.review, 20000),
    spoiler: raw.spoiler === true,
    shelf: text(raw.shelf, 60).toLowerCase(),
    shelves: (Array.isArray(raw.shelves) ? raw.shelves : []).map((s) => text(s, 40).toLowerCase()).filter(Boolean).slice(0, 15),
    dateRead: date(raw.dateRead),
    dateAdded: date(raw.dateAdded),
    pages: positive(raw.pages, 20000),
    readCount: positive(raw.readCount, 1000),
    publisher: text(raw.publisher, 120),
    year: positive(raw.year, 3000),
  };
}

const DNF = /^(dnf|did[-_ ]?not[-_ ]?finish(ed)?|abandoned|gave[-_ ]?up|unfinished)$/;
const STANDARD = new Set(['read', 'currently-reading', 'to-read']);

export function statusFor(row) {
  if (DNF.test(row.shelf) || row.shelves.some((s) => DNF.test(s))) return 'dnf';
  if (row.shelf === 'read') return 'read';
  if (row.shelf === 'currently-reading') return 'reading';
  return 'want';
}

/** Goodreads shelf names (other than the standard ones) become custom shelves. */
export function customNames(row) {
  const names = [...row.shelves, row.shelf].filter((s) => s && !STANDARD.has(s) && !DNF.test(s));
  return [...new Set(names)].map((s) => s.replace(/[-_]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase()).slice(0, 40));
}

// ── Matching ────────────────────────────────────────────────────────────────
const plain = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim();
/** "Crooked Kingdom (Six of Crows, #2)" → "crooked kingdom" */
export const baseTitle = (t) => plain(String(t || '').replace(/\s*\([^)]*\)\s*$/g, '').split(/[:–—]/)[0]);
const surname = (a) => plain(a).split(' ').filter(Boolean).at(-1) || '';

export const sameAuthor = (row, book) => !row.author || (book.authors || []).some((a) => plain(a).split(' ').includes(surname(row.author)));

/** Only accept a match we're confident about — better "not found" than the wrong book. */
export function isSameBook(row, book) {
  const a = baseTitle(row.title);
  const b = baseTitle(book.title);
  if (!a || !b) return false;
  const titleOk = a === b || (a.length > 8 && b.startsWith(`${a} `)) || (b.length > 8 && a.startsWith(`${b} `));
  return titleOk && sameAuthor(row, book);
}

async function matchRows(rows) {
  const matches = new Array(rows.length).fill(null);

  // 1. ISBN, in one catalogue request for the whole batch.
  const isbns = rows.flatMap((r) => [r.isbn13, r.isbn10]).filter(Boolean);
  const found = isbns.length ? await findByIsbns(isbns).catch(() => []) : [];
  rows.forEach((row, i) => {
    const hits = found.filter((b) => b.isbns.includes(row.isbn13) || b.isbns.includes(row.isbn10));
    // Translated editions can carry another title, so a matching author is enough for an ISBN hit.
    const best = hits.find((b) => isSameBook(row, b)) || hits.find((b) => b.authors.length && sameAuthor(row, b));
    if (best) { const { isbns: _ignored, ...book } = best; matches[i] = book; }
  });

  // 2. Title + author search for the rest, a few at a time.
  const rest = rows.map((row, i) => ({ row, i })).filter(({ i }) => !matches[i]);
  for (let at = 0; at < rest.length; at += 3) {
    await Promise.all(rest.slice(at, at + 3).map(async ({ row, i }) => {
      try {
        const { books } = await reliableSearch(`${baseTitle(row.title)} ${row.author}`.trim());
        matches[i] = books.find((b) => isSameBook(row, b)) || null;
      } catch { matches[i] = undefined; } // catalogue unavailable: worth retrying later
    }));
  }
  return matches;
}

// ── Applying to the library ─────────────────────────────────────────────────
async function bookRecord(match, row) {
  const existing = await Book.findOne({ olId: match.olId });
  if (existing) return existing;
  try {
    // Details (description etc.) are fetched later, when the book's page is first opened.
    return await Book.create({
      olId: match.olId,
      title: match.title,
      authors: match.authors || [],
      coverId: validCover(match.coverId),
      genres: match.genres || [],
      firstPublishYear: match.firstPublishYear || null,
      pageCount: match.pageCount || row.pages,
      edition: row.isbn13 || row.isbn10
        ? { isbn13: row.isbn13, isbn10: row.isbn10, publisher: row.publisher, year: row.year, publishDate: row.year ? String(row.year) : '', source: 'goodreads', resolvedAt: new Date() }
        : undefined,
    });
  } catch (err) {
    if (err.code === 11000) return Book.findOne({ olId: match.olId });
    throw err;
  }
}

async function apply(userId, row, match, options) {
  const book = await bookRecord(match, row);
  const status = statusFor(row);
  let outcome = 'exists';

  if (!(await UserBook.exists({ user: userId, book: book._id }))) {
    const total = row.pages || book.pageCount || null;
    const added = row.dateAdded || new Date();
    const entry = new UserBook({
      user: userId,
      book: book._id,
      status,
      totalPages: total,
      currentPage: status === 'read' && total ? total : 0,
      // Without a "Date Read" the finish date stays empty, so old books don't count towards this year's goal.
      finishedAt: status === 'read' ? row.dateRead : null,
      reread: (row.readCount || 0) > 1,
      createdAt: added,
      updatedAt: row.dateRead || added,
    });
    await entry.save({ timestamps: false });
    outcome = 'added';
  }

  let reviewed = false;
  if (options.reviews && row.rating && !(await Review.exists({ user: userId, book: book._id }))) {
    const body = row.review.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').slice(0, 5000);
    const when = row.dateRead || row.dateAdded || new Date();
    await new Review({ user: userId, book: book._id, rating: row.rating, body, spoiler: row.spoiler, createdAt: when, updatedAt: when }).save({ timestamps: false });
    reviewed = true;
  }

  if (options.shelves) {
    for (const name of customNames(row)) {
      const nameKey = name.toLowerCase();
      if (['read', 'currently reading', 'want to read'].includes(nameKey)) continue;
      let shelf = await CustomShelf.findOne({ user: userId, nameKey });
      if (!shelf) {
        if ((await CustomShelf.countDocuments({ user: userId })) >= MAX_CUSTOM_SHELVES) continue;
        shelf = await CustomShelf.create({ user: userId, name }).catch(() => CustomShelf.findOne({ user: userId, nameKey }));
      }
      await CustomShelf.updateOne({ _id: shelf._id, 'books.book': { $ne: book._id } }, { $push: { books: { book: book._id, addedAt: row.dateAdded || new Date() } } });
    }
  }
  return { outcome, status, reviewed, olId: book.olId };
}

export async function importRows(userId, rawRows, options) {
  const rows = rawRows.map(cleanRow);
  const matches = await matchRows(rows.filter((r) => r.title));
  let m = 0;
  const results = [];
  for (const row of rows) {
    if (!row.title) { results.push({ title: '', outcome: 'notfound' }); continue; }
    const match = matches[m];
    m += 1;
    const base = { title: row.title, author: row.author };
    if (match === undefined) results.push({ ...base, outcome: 'error' });
    else if (!match) results.push({ ...base, outcome: 'notfound' });
    else {
      try { results.push({ ...base, ...(await apply(userId, row, match, options)) }); } catch (err) {
        console.warn('[import] failed for', row.title, '-', err.message);
        results.push({ ...base, outcome: 'error' });
      }
    }
  }
  return results;
}
