/*
 * Search that stays dependable: Open Library first; if it hasn't answered after
 * a few seconds (or fails), Google Books answers instead. After a failure,
 * Open Library is skipped for a short while so searches stay fast.
 */
import Book from '../models/Book.js';
import { searchBooks } from './openLibrary.js';
import { searchGoogle } from './googleBooks.js';

const patience = () => Number(process.env.SEARCH_PATIENCE_MS ?? 5000);
const COOL_OFF_MS = 2 * 60 * 1000;
let openLibraryDownUntil = 0;

export const resetSearchHealth = () => { openLibraryDownUntil = 0; };

const bookKey = (b) => `${b.title}|${b.authors?.[0] || ''}`.toLowerCase().replace(/[^a-z0-9|]/g, '');
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** If Readscape already knows a book, show that record so it can't be shelved twice. */
async function preferKnownBooks(results) {
  if (!results.length) return results;
  const known = await Book.find({ $or: results.map((b) => ({ title: new RegExp(`^${escape(b.title)}$`, 'i') })) }, 'olId title authors coverId genres firstPublishYear pageCount').lean();
  const byKey = new Map(known.map((b) => [bookKey(b), b]));
  return results.map((r) => {
    const match = byKey.get(bookKey(r));
    if (!match) return r;
    const { _id, ...book } = match; // eslint-disable-line no-unused-vars
    return { ...book, coverId: book.coverId || r.coverId };
  });
}

async function fromGoogle(query) {
  const books = await preferKnownBooks(await searchGoogle(query, { limit: 24 }));
  return { books, total: books.length, page: 1, source: 'google' };
}

/**
 * Runs an Open Library lookup with Google Books as the stand-in: if Open Library
 * hasn't answered after a few seconds (or fails), Google answers instead.
 */
export async function withBackup(openLibraryLookup, googleQuery, page = 1) {
  const openLibrary = () => openLibraryLookup()
    .then(async (r) => ({ ...r, books: await preferKnownBooks(r.books), source: 'openlibrary' }));
  // Later pages only exist in the Open Library results.
  if (page > 1) return openLibrary();

  const coolingOff = Date.now() < openLibraryDownUntil;
  let pending = null;
  if (!coolingOff) {
    pending = openLibrary();
    let timer;
    const first = await Promise.race([
      pending.then((result) => ({ result }), (error) => ({ error })),
      new Promise((resolve) => { timer = setTimeout(() => resolve({ slow: true }), patience()); }),
    ]);
    clearTimeout(timer);
    if (first.result) return first.result;
    if (first.error) pending = null;
    openLibraryDownUntil = Date.now() + COOL_OFF_MS;
  }

  try {
    const backup = await fromGoogle(googleQuery);
    if (backup.books.length) {
      pending?.then(() => resetSearchHealth(), () => {}); // it recovered: use it again next time
      return backup;
    }
  } catch (googleError) {
    console.warn('[search] backup catalogue failed:', googleError.message);
  }
  // Google had nothing: give Open Library its full chance (throws if it truly is down).
  return pending || openLibrary();
}

export const reliableSearch = (query, page = 1) => withBackup(() => searchBooks(query, { page, limit: 24 }), query, page);
