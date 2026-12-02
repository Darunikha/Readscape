import UserBook from '../models/UserBook.js';
import Review from '../models/Review.js';
import ReadingChallenge from '../models/ReadingChallenge.js';

/*
 * Reading stats are always worked out from the reader's real shelf, so they stay
 * correct when books are moved or removed — nothing extra is stored.
 * A book counts towards the year in which it was finished.
 */
const MONTHS = 12;
const TOP = 5;

const pagesOf = (e) => e.totalPages || e.book?.pageCount || 0;
// Books read earlier have no finish date, so they belong to no particular year.
const finishedOn = (e) => (e.finishedAt ? new Date(e.finishedAt) : null);
const bookSummary = (e, rating = null) => ({
  olId: e.book.olId, title: e.book.title, authors: e.book.authors || [], coverId: e.book.coverId ?? null, pages: pagesOf(e) || null, rating,
});

function ranked(counts, limit = TOP) {
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([name, count]) => ({ name, count }));
}

/**
 * Pure calculation (exported for tests).
 * `entries` are shelf entries with their book filled in; `ratings` maps book id → stars.
 */
export function computeStats(entries, ratings = new Map(), year = new Date().getFullYear()) {
  const finished = entries.filter((e) => e.status === 'read' && e.book);
  const dated = finished.filter((e) => finishedOn(e));
  const years = [...new Set(dated.map((e) => finishedOn(e).getFullYear()))];
  if (!years.includes(new Date().getFullYear())) years.push(new Date().getFullYear());
  years.sort((a, b) => b - a);

  const inYear = dated.filter((e) => finishedOn(e).getFullYear() === year);
  const months = Array.from({ length: MONTHS }, (_, month) => ({ month, books: 0, pages: 0 }));
  const genres = new Map();
  const authors = new Map();
  let pages = 0;
  for (const e of inYear) {
    const m = months[finishedOn(e).getMonth()];
    m.books += 1;
    m.pages += pagesOf(e);
    pages += pagesOf(e);
    for (const g of new Set(e.book.genres || [])) genres.set(g, (genres.get(g) || 0) + 1);
    const author = e.book.authors?.[0];
    if (author) authors.set(author, (authors.get(author) || 0) + 1);
  }

  const withPages = inYear.filter((e) => pagesOf(e) > 0);
  const rate = (e) => ratings.get(String(e.book._id)) ?? null;
  const rated = inYear.filter((e) => rate(e) != null);
  const byRating = [...rated].sort((a, b) => rate(b) - rate(a) || pagesOf(b) - pagesOf(a));
  const busiest = [...months].sort((a, b) => b.books - a.books || b.pages - a.pages)[0];

  return {
    year,
    years,
    totals: {
      books: inYear.length,
      pages,
      averagePages: withPages.length ? Math.round(withPages.reduce((s, e) => s + pagesOf(e), 0) / withPages.length) : 0,
      averageRating: rated.length ? Math.round((rated.reduce((s, e) => s + rate(e), 0) / rated.length) * 10) / 10 : null,
      ratedBooks: rated.length,
      genres: genres.size,
      authors: authors.size,
    },
    months,
    busiestMonth: busiest?.books ? busiest.month : null,
    topGenres: ranked(genres),
    topAuthors: ranked(authors),
    longest: withPages.length ? bookSummary([...withPages].sort((a, b) => pagesOf(b) - pagesOf(a))[0], null) : null,
    shortest: withPages.length > 1 ? bookSummary([...withPages].sort((a, b) => pagesOf(a) - pagesOf(b))[0], null) : null,
    favourites: byRating.filter((e) => rate(e) >= 4).slice(0, 3).map((e) => bookSummary(e, rate(e))),
    allTime: { books: finished.length, pages: finished.reduce((s, e) => s + pagesOf(e), 0) },
    readEarlier: finished.length - dated.length,
  };
}

export async function readingStats(req, res) {
  const requested = Number(req.query.year);
  const year = Number.isInteger(requested) && requested > 1900 && requested < 3000 ? requested : new Date().getFullYear();
  const [entries, reviews, challenge] = await Promise.all([
    UserBook.find({ user: req.user._id, status: 'read' }).populate('book', 'olId title authors coverId pageCount genres'),
    Review.find({ user: req.user._id }, 'book rating'),
    ReadingChallenge.findOne({ user: req.user._id, year }, 'target'),
  ]);
  const stats = computeStats(entries.map((e) => e.toObject()), new Map(reviews.map((r) => [String(r.book), r.rating])), year);
  res.json({ ...stats, goal: challenge ? { target: challenge.target, done: stats.totals.books } : null });
}
