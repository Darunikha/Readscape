/*
 * Personal library backup: export everything that belongs to the signed-in
 * reader as one JSON file, and restore it later (into the same account or a new
 * one). Restoring only adds or updates — it never deletes anything.
 * Passwords are never exported.
 */
import Book from '../models/Book.js';
import { isBookId, validCover } from '../utils/bookIds.js';
import UserBook, { SHELF_STATUSES } from '../models/UserBook.js';
import Review from '../models/Review.js';
import Quote from '../models/Quote.js';
import JournalEntry, { cleanMoods } from '../models/JournalEntry.js';
import { moveOldNotes } from '../services/journalService.js';
import CustomShelf from '../models/CustomShelf.js';
import ReadingChallenge from '../models/ReadingChallenge.js';
import Follow from '../models/Follow.js';
import User from '../models/User.js';
import { GENRE_NAMES } from '../utils/genres.js';
import { badRequest } from '../utils/httpError.js';

const FORMAT_VERSION = 1;
const MAX_ITEMS = 5000;
const BOOK_FIELDS = ['olId', 'title', 'authors', 'coverId', 'description', 'subjects', 'genres', 'firstPublishYear', 'publishDate', 'pageCount', 'olRating', 'edition', 'spine'];

export async function exportLibrary(req, res) {
  const userId = req.user._id;
  await moveOldNotes(userId);
  const [entries, reviews, shelves, challenges, follows, journal, quotes] = await Promise.all([
    UserBook.find({ user: userId }).lean(),
    Review.find({ user: userId }).lean(),
    CustomShelf.find({ user: userId }).lean(),
    ReadingChallenge.find({ user: userId }).lean(),
    Follow.find({ follower: userId }).populate('following', 'username').lean(),
    JournalEntry.find({ user: userId }).sort({ createdAt: 1 }).lean(),
    Quote.find({ user: userId }).sort({ createdAt: 1 }).lean(),
  ]);
  const bookIds = [...entries.map((e) => e.book), ...reviews.map((r) => r.book), ...shelves.flatMap((s) => s.books.map((b) => b.book)), ...journal.map((j) => j.book), ...quotes.map((q) => q.book)];
  const books = await Book.find({ _id: { $in: bookIds } }).lean();
  const olIdOf = new Map(books.map((b) => [String(b._id), b.olId]));
  const ref = (id) => olIdOf.get(String(id));
  const u = req.user;

  res.json({
    app: 'readscape',
    version: FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    profile: { username: u.username, displayName: u.displayName, bio: u.bio, avatar: u.avatar, favouriteGenres: u.favouriteGenres, isPublic: u.isPublic },
    books: books.map((b) => Object.fromEntries(BOOK_FIELDS.map((f) => [f, b[f]]))),
    shelf: entries.filter((e) => ref(e.book)).map((e) => ({
      olId: ref(e.book), status: e.status, currentPage: e.currentPage, totalPages: e.totalPages, startedAt: e.startedAt,
      finishedAt: e.finishedAt, reread: Boolean(e.reread), createdAt: e.createdAt, updatedAt: e.updatedAt,
    })),
    reviews: reviews.filter((r) => ref(r.book)).map((r) => ({ olId: ref(r.book), rating: r.rating, body: r.body, spoiler: r.spoiler, createdAt: r.createdAt, updatedAt: r.updatedAt })),
    customShelves: shelves.map((s) => ({ name: s.name, books: s.books.filter((b) => ref(b.book)).map((b) => ({ olId: ref(b.book), addedAt: b.addedAt })) })),
    challenges: challenges.map((c) => ({ year: c.year, target: c.target })),
    journal: journal.filter((j) => ref(j.book)).map((j) => ({ olId: ref(j.book), body: j.body, moods: j.moods || [], page: j.page ?? null, createdAt: j.createdAt, updatedAt: j.updatedAt })),
    quotes: quotes.filter((q) => ref(q.book)).map((q) => ({ olId: ref(q.book), text: q.text, page: q.page ?? null, createdAt: q.createdAt })),
    following: follows.map((f) => f.following?.username).filter(Boolean),
  });
}

const list = (value) => (Array.isArray(value) ? value.slice(0, MAX_ITEMS) : []);
const date = (value) => { const d = value ? new Date(value) : null; return d && !Number.isNaN(d.getTime()) ? d : null; };
const https = (url) => (typeof url === 'string' && /^https:\/\/\S+$/i.test(url) ? url : '');

/** Book records are shared between readers, so existing ones are never overwritten by a backup file. */
async function ensureBook(raw) {
  const olId = String(raw?.olId || '');
  if (!isBookId(olId)) return null;
  const existing = await Book.findOne({ olId });
  if (existing) return existing;
  const data = Object.fromEntries(BOOK_FIELDS.filter((f) => raw[f] !== undefined && raw[f] !== null).map((f) => [f, raw[f]]));
  data.coverId = validCover(data.coverId);
  if (data.spine) {
    const imageUrl = https(data.spine.imageUrl);
    data.spine = imageUrl && ['found', 'angled'].includes(data.spine.status)
      ? { ...data.spine, imageUrl, thumbnailUrl: https(data.spine.thumbnailUrl), sourcePage: https(data.spine.sourcePage) }
      : undefined;
  }
  return Book.create(data);
}

export async function importLibrary(req, res) {
  const file = req.body;
  if (file?.app !== 'readscape' || file.version !== FORMAT_VERSION || !Array.isArray(file.shelf)) {
    throw badRequest('That file isn’t a Readscape backup');
  }
  const userId = req.user._id;
  const done = { shelf: 0, reviews: 0, customShelves: 0, challenges: 0, following: 0, journal: 0, quotes: 0, skipped: 0 };
  /** One bad item shouldn't stop the rest of the library from being restored. */
  const attempt = async (key, fn) => { try { if (await fn()) done[key] += 1; else done.skipped += 1; } catch { done.skipped += 1; } };

  const books = new Map();
  for (const raw of list(file.books)) {
    const book = await ensureBook(raw).catch(() => null);
    if (book) books.set(book.olId, book);
  }

  for (const item of list(file.shelf)) {
    await attempt('shelf', async () => {
      const book = books.get(item.olId);
      if (!book || !SHELF_STATUSES.includes(item.status)) return false;
      const entry = (await UserBook.findOne({ user: userId, book: book._id })) || new UserBook({ user: userId, book: book._id });
      entry.set({
        status: item.status, currentPage: item.currentPage || 0, totalPages: item.totalPages || null,
        startedAt: date(item.startedAt), finishedAt: date(item.finishedAt), reread: item.reread === true,
        createdAt: date(item.createdAt) || entry.createdAt || new Date(), updatedAt: date(item.updatedAt) || new Date(),
      });
      await entry.save({ timestamps: false }); // keep the original dates
      return true;
    });
  }

  for (const item of list(file.reviews)) {
    await attempt('reviews', async () => {
      const book = books.get(item.olId);
      if (!book) return false;
      const review = (await Review.findOne({ user: userId, book: book._id })) || new Review({ user: userId, book: book._id });
      review.set({
        rating: item.rating, body: String(item.body || ''), spoiler: item.spoiler === true,
        createdAt: date(item.createdAt) || review.createdAt || new Date(), updatedAt: date(item.updatedAt) || new Date(),
      });
      await review.save({ timestamps: false });
      return true;
    });
  }

  for (const item of list(file.customShelves)) {
    await attempt('customShelves', async () => {
      const name = String(item.name || '').trim();
      if (!name) return false;
      const shelf = (await CustomShelf.findOne({ user: userId, nameKey: name.toLowerCase() })) || new CustomShelf({ user: userId, name });
      const have = new Set(shelf.books.map((b) => String(b.book)));
      for (const b of list(item.books)) {
        const book = books.get(b.olId);
        if (book && !have.has(String(book._id))) { shelf.books.push({ book: book._id, addedAt: date(b.addedAt) || new Date() }); have.add(String(book._id)); }
      }
      await shelf.save();
      return true;
    });
  }

  for (const item of list(file.challenges)) {
    await attempt('challenges', async () => {
      await ReadingChallenge.findOneAndUpdate({ user: userId, year: Number(item.year) }, { target: Number(item.target) }, { upsert: true, runValidators: true });
      return true;
    });
  }

  // `notes` is how older backups stored the single note per book.
  for (const item of [...list(file.journal), ...list(file.notes)]) {
    await attempt('journal', async () => {
      const book = books.get(item.olId);
      const body = String(item.body || '').trim().slice(0, 10000);
      const moods = cleanMoods(item.moods);
      if (!book || (!body && !moods.length)) return false;
      const written = date(item.createdAt) || date(item.updatedAt);
      // restoring twice never duplicates; mood-only entries are told apart by when they were written
      const same = body ? { body } : { body: '', createdAt: written };
      if (await JournalEntry.exists({ user: userId, book: book._id, ...same })) return false;
      const page = Number.isInteger(item.page) && item.page >= 1 && item.page <= 20000 ? item.page : null;
      const when = written || new Date();
      await new JournalEntry({ user: userId, book: book._id, body, moods, page, createdAt: when, updatedAt: date(item.updatedAt) || when }).save({ timestamps: false });
      return true;
    });
  }

  for (const item of list(file.quotes)) {
    await attempt('quotes', async () => {
      const book = books.get(item.olId);
      const text = String(item.text || '').trim().slice(0, 1500);
      if (!book || !text) return false;
      if (await Quote.exists({ user: userId, book: book._id, text })) return false; // restoring twice never duplicates
      const page = Number.isInteger(item.page) && item.page >= 1 && item.page <= 20000 ? item.page : null;
      await Quote.create({ user: userId, book: book._id, text, page, createdAt: date(item.createdAt) || new Date() });
      return true;
    });
  }

  for (const username of list(file.following)) {
    await attempt('following', async () => {
      const other = await User.findOne({ username: String(username).toLowerCase() });
      if (!other || other._id.equals(userId)) return false;
      await Follow.updateOne({ follower: userId, following: other._id }, { $setOnInsert: { follower: userId, following: other._id } }, { upsert: true });
      return true;
    });
  }

  const p = file.profile || {};
  const user = req.user;
  if (p.displayName) user.displayName = String(p.displayName).slice(0, 50);
  if (p.bio) user.bio = String(p.bio).slice(0, 280);
  if (Array.isArray(p.favouriteGenres)) user.favouriteGenres = p.favouriteGenres.filter((g) => GENRE_NAMES.includes(g)).slice(0, 6);
  if (typeof p.avatar === 'string' && p.avatar.length < 600000 && /^(data:image\/(png|jpe?g|webp|gif);base64,|https:\/\/)/.test(p.avatar)) user.avatar = p.avatar;
  await user.save();

  res.json({ restored: done });
}
