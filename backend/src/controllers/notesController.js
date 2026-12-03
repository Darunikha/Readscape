import Quote, { MAX_QUOTES_PER_BOOK } from '../models/Quote.js';
import JournalEntry, { cleanMoods, MAX_ENTRIES_PER_BOOK } from '../models/JournalEntry.js';
import { moveOldNotes } from '../services/journalService.js';
import Book from '../models/Book.js';
import { getBookByOlId } from '../services/bookService.js';
import { badRequest, notFound } from '../utils/httpError.js';

/*
 * Private journal entries and favourite quotes. Every query is scoped to the signed-in
 * reader, so nobody else can read, change or even detect them.
 */
const quoteJson = (q) => ({ _id: q._id, text: q.text, page: q.page ?? null, createdAt: q.createdAt, updatedAt: q.updatedAt });
const entryJson = (e) => ({ _id: e._id, body: e.body, moods: e.moods || [], page: e.page ?? null, createdAt: e.createdAt, updatedAt: e.updatedAt });

function cleanPage(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 20000) throw badRequest('Page must be a whole number');
  return n;
}

function cleanText(value) {
  const text = String(value ?? '').trim();
  if (!text) throw badRequest('Write the quote first');
  if (text.length > 1500) throw badRequest('Quotes are limited to 1500 characters');
  return text;
}

function cleanBody(value, moods) {
  const body = String(value ?? '').trim();
  // a mood on its own is enough for a quick entry
  if (!body && !moods.length) throw badRequest('Write something or pick a mood first');
  if (body.length > 10000) throw badRequest('Entries are limited to 10,000 characters');
  return body;
}

/** The stored book is all that's needed here: writing must never wait on a slow catalogue. */
const bookFor = async (olId) => (await Book.findOne({ olId })) || getBookByOlId(olId);

export async function getForBook(req, res) {
  const book = await bookFor(req.params.olId);
  await moveOldNotes(req.user._id, book._id);
  const [entries, quotes] = await Promise.all([
    JournalEntry.find({ user: req.user._id, book: book._id }).sort({ createdAt: -1 }),
    Quote.find({ user: req.user._id, book: book._id }).sort({ createdAt: 1 }),
  ]);
  res.json({ entries: entries.map(entryJson), quotes: quotes.map(quoteJson) });
}

/** Every entry the reader has written, newest first, with its book. */
export async function listEntries(req, res) {
  await moveOldNotes(req.user._id);
  const entries = await JournalEntry.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(2000).populate('book', 'olId title authors coverId');
  res.json({ entries: entries.filter((e) => e.book).map((e) => ({ ...entryJson(e), book: e.book })) });
}

export async function addEntry(req, res) {
  const book = await bookFor(req.params.olId);
  const moods = cleanMoods(req.body?.moods);
  const body = cleanBody(req.body?.body, moods);
  const page = cleanPage(req.body?.page);
  if ((await JournalEntry.countDocuments({ user: req.user._id, book: book._id })) >= MAX_ENTRIES_PER_BOOK) {
    throw badRequest(`You can write up to ${MAX_ENTRIES_PER_BOOK} entries per book`);
  }
  const entry = await JournalEntry.create({ user: req.user._id, book: book._id, body, moods, page });
  res.status(201).json({ entry: entryJson(entry) });
}

async function ownEntry(req) {
  const entry = await JournalEntry.findOne({ _id: req.params.id, user: req.user._id }).catch(() => null);
  if (!entry) throw notFound('Entry not found');
  return entry;
}

/** Edits the words or page; the entry keeps the date it was first written. */
export async function updateEntry(req, res) {
  const entry = await ownEntry(req);
  if (req.body?.body !== undefined || req.body?.moods !== undefined) {
    const moods = req.body.moods !== undefined ? cleanMoods(req.body.moods) : entry.moods;
    entry.body = cleanBody(req.body.body ?? entry.body, moods);
    entry.moods = moods;
  }
  if (req.body?.page !== undefined) entry.page = cleanPage(req.body.page);
  await entry.save();
  res.json({ entry: entryJson(entry) });
}

export async function deleteEntry(req, res) {
  const entry = await ownEntry(req);
  await entry.deleteOne();
  res.json({ ok: true });
}

export async function addQuote(req, res) {
  const book = await bookFor(req.params.olId);
  const text = cleanText(req.body?.text);
  const page = cleanPage(req.body?.page);
  if ((await Quote.countDocuments({ user: req.user._id, book: book._id })) >= MAX_QUOTES_PER_BOOK) {
    throw badRequest(`You can save up to ${MAX_QUOTES_PER_BOOK} quotes per book`);
  }
  const quote = await Quote.create({ user: req.user._id, book: book._id, text, page });
  res.status(201).json({ quote: quoteJson(quote) });
}

async function ownQuote(req) {
  const quote = await Quote.findOne({ _id: req.params.id, user: req.user._id }).catch(() => null);
  if (!quote) throw notFound('Quote not found');
  return quote;
}

export async function updateQuote(req, res) {
  const quote = await ownQuote(req);
  if (req.body?.text !== undefined) quote.text = cleanText(req.body.text);
  if (req.body?.page !== undefined) quote.page = cleanPage(req.body.page);
  await quote.save();
  res.json({ quote: quoteJson(quote) });
}

export async function deleteQuote(req, res) {
  const quote = await ownQuote(req);
  await quote.deleteOne();
  res.json({ ok: true });
}

/** Every quote the reader has saved, newest first, with its book. */
export async function listQuotes(req, res) {
  const limit = Math.min(500, Number(req.query.limit) || 200);
  const quotes = await Quote.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(limit).populate('book', 'olId title authors coverId');
  res.json({ quotes: quotes.filter((q) => q.book).map((q) => ({ ...quoteJson(q), book: q.book })), total: quotes.length });
}
