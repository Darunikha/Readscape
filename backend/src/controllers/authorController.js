import Book, { BOOK_CARD_FIELDS } from '../models/Book.js';
import UserBook from '../models/UserBook.js';
import Review from '../models/Review.js';
import { findAuthor, getAuthorDetails } from '../services/openLibrary.js';
import { searchGoogle } from '../services/googleBooks.js';
import { byPopularity } from '../services/searchService.js';
import { badRequest } from '../utils/httpError.js';

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The reader's own books by this author, with where each one sits on their shelf. */
async function booksOnMyShelf(userId, name) {
  const books = await Book.find({ authors: new RegExp(`^${escape(name)}$`, 'i') }, '_id');
  if (!books.length) return [];
  const ids = books.map((b) => b._id);
  const [entries, reviews] = await Promise.all([
    UserBook.find({ user: userId, book: { $in: ids } }).populate('book', BOOK_CARD_FIELDS),
    Review.find({ user: userId, book: { $in: ids } }, 'book rating'),
  ]);
  const rating = new Map(reviews.map((r) => [String(r.book), r.rating]));
  return entries.filter((e) => e.book).map((e) => ({
    status: e.status,
    myRating: rating.get(String(e.book._id)) ?? null,
    book: { olId: e.book.olId, title: e.book.title, authors: e.book.authors, coverId: e.book.coverId, genres: e.book.genres, pageCount: e.book.pageCount },
  }));
}

/** Details about an author, their best-known books, and the reader's own books by them. */
export async function authorProfile(req, res) {
  const name = String(req.params.name || '').trim();
  if (!name || name.length > 120) throw badRequest('Please give an author’s name');

  const mine = await booksOnMyShelf(req.user._id, name);
  const base = { author: { name, key: null, photo: null, bio: '', birthDate: '', deathDate: '', topWork: '', workCount: 0, topSubjects: [], wikipedia: '', links: [] }, books: [], totalWorks: 0, mine };

  try {
    const found = await findAuthor(name);
    if (found) {
      const profile = await getAuthorDetails(found.key, found);
      return res.json({ ...base, ...profile, author: { ...profile.author, name: profile.author.name || name }, catalogue: 'openlibrary' });
    }
    // Not listed as an author: still show their books from a normal search.
    const books = (await searchGoogle(`inauthor:"${name}"`).catch(() => [])).filter((b) => b.authors.some((a) => same(a, name)));
    return res.json({ ...base, books: byPopularity(books), totalWorks: books.length, catalogue: books.length ? 'google' : 'none' });
  } catch {
    // Open Library is slow or down: Google Books can still list their books.
    const books = (await searchGoogle(`inauthor:"${name}"`).catch(() => [])).filter((b) => b.authors.some((a) => same(a, name)));
    res.json({ ...base, books: byPopularity(books), totalWorks: books.length, catalogue: books.length ? 'google' : 'offline' });
  }
}
