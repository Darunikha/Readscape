import Quote, { MAX_QUOTES_PER_BOOK } from '../models/Quote.js';
import BookNote from '../models/BookNote.js';
import { getBookByOlId } from '../services/bookService.js';
import { badRequest, notFound } from '../utils/httpError.js';

/*
 * Private notes and favourite quotes. Every query is scoped to the signed-in
 * reader, so nobody else can read, change or even detect them.
 */
const quoteJson = (q) => ({ _id: q._id, text: q.text, page: q.page ?? null, createdAt: q.createdAt, updatedAt: q.updatedAt });
const noteJson = (n) => (n ? { body: n.body, updatedAt: n.updatedAt } : null);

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

export async function getForBook(req, res) {
  const book = await getBookByOlId(req.params.olId);
  const [note, quotes] = await Promise.all([
    BookNote.findOne({ user: req.user._id, book: book._id }),
    Quote.find({ user: req.user._id, book: book._id }).sort({ createdAt: 1 }),
  ]);
  res.json({ note: noteJson(note), quotes: quotes.map(quoteJson) });
}

/** Saves the note; an empty note removes it. */
export async function saveNote(req, res) {
  const book = await getBookByOlId(req.params.olId);
  const body = String(req.body?.body ?? '').trim();
  if (body.length > 10000) throw badRequest('Notes are limited to 10,000 characters');
  if (!body) {
    await BookNote.deleteOne({ user: req.user._id, book: book._id });
    return res.json({ note: null });
  }
  const note = await BookNote.findOneAndUpdate(
    { user: req.user._id, book: book._id },
    { $set: { body } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
  );
  res.json({ note: noteJson(note) });
}

export async function addQuote(req, res) {
  const book = await getBookByOlId(req.params.olId);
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
