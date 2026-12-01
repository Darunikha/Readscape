/* Google Books: the backup catalogue used when Open Library is slow or down. */
import { HttpError } from '../utils/httpError.js';
import { deriveGenres } from '../utils/genres.js';

const BASE = 'https://www.googleapis.com/books/v1/volumes';
const cache = new Map();

async function get(path, params = {}) {
  const query = new URLSearchParams(params);
  const cacheKey = `${path}?${query}`;
  const hit = cache.get(cacheKey);
  if (hit && hit.expires > Date.now()) return hit.data;
  if (process.env.GOOGLE_BOOKS_API_KEY) query.set('key', process.env.GOOGLE_BOOKS_API_KEY);

  let res;
  let data;
  try {
    res = await fetch(`${BASE}${path}?${query}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
    if (res.ok) data = await res.json();
  } catch {
    throw new HttpError(502, 'The backup book catalogue isn’t responding either. Please try again shortly.');
  }
  if (res.status === 404) throw new HttpError(404, 'Book not found');
  if (!res.ok) throw new HttpError(502, 'The backup book catalogue is unavailable right now.');
  if (cache.size >= 300) cache.delete(cache.keys().next().value);
  cache.set(cacheKey, { data, expires: Date.now() + 10 * 60 * 1000 });
  return data;
}

const yearOf = (s) => Number(String(s || '').match(/\d{4}/)?.[0]) || null;

function coverOf(links = {}) {
  const url = links.thumbnail || links.smallThumbnail;
  return url ? url.replace(/^http:/, 'https:').replace('&edge=curl', '') : null;
}

function plainText(html = '') {
  return String(html)
    .replace(/<\s*(br|\/p)\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .trim()
    .slice(0, 6000);
}

function summary(item) {
  const v = item.volumeInfo || {};
  return {
    olId: `gb_${item.id}`,
    title: v.title || '',
    authors: (v.authors || []).slice(0, 3),
    coverId: coverOf(v.imageLinks),
    firstPublishYear: yearOf(v.publishedDate),
    pageCount: v.pageCount > 0 ? v.pageCount : null,
    genres: deriveGenres(v.categories || []),
    rating: v.ratingsCount ? { average: v.averageRating || 0, count: v.ratingsCount } : null,
  };
}

export async function searchGoogle(query, { limit = 40 } = {}) {
  const data = await get('', { q: query, maxResults: String(limit), printType: 'books', orderBy: 'relevance' });
  const seen = new Set();
  // Google lists many editions of the same book; keep the first of each.
  return (data.items || []).map(summary).filter((b) => {
    const key = `${b.title}|${b.authors[0] || ''}`.toLowerCase();
    if (!b.title || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Full details for a book found through Google (same shape as Open Library details). */
export async function getGoogleDetails(id) {
  const item = await get(`/${encodeURIComponent(id.replace(/^gb_/, ''))}`);
  const v = item.volumeInfo || {};
  const isbn = (type) => v.industryIdentifiers?.find((x) => x.type === type)?.identifier || '';
  return {
    ...summary(item),
    olId: id,
    description: plainText(v.description),
    subjects: (v.categories || []).slice(0, 15),
    publishDate: v.publishedDate || '',
    edition: {
      isbn13: isbn('ISBN_13'), isbn10: isbn('ISBN_10'), publisher: v.publisher || '', publishDate: v.publishedDate || '',
      year: yearOf(v.publishedDate), source: 'googlebooks', resolvedAt: new Date(),
    },
  };
}
