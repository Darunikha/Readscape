import { HttpError } from '../utils/httpError.js';
import { deriveGenres } from '../utils/genres.js';

const BASE = 'https://openlibrary.org';
const SEARCH_FIELDS = [
  'key', 'title', 'author_name', 'cover_i', 'first_publish_year',
  'number_of_pages_median', 'subject', 'ratings_average', 'ratings_count',
].join(',');

// Small in-memory TTL cache so repeated discovery requests stay fast and we
// stay polite to Open Library.
const cache = new Map();
const MAX_CACHE_ENTRIES = 500;

const TIMEOUT_MS = 25000; // Open Library can be very slow at times
const SECOND_TRY_AFTER_MS = 7000;

/**
 * Fetch that tolerates a flaky catalogue: if there's no answer after a few
 * seconds (or the request fails), a second request is sent and whichever
 * answers first wins.
 */
function patientFetch(url, init) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let started = 0;
    let pending = 0;
    let timer;
    const start = () => {
      started += 1;
      pending += 1;
      fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) })
        .then((res) => {
          if (res.status >= 500) throw new Error(`HTTP ${res.status}`);
          if (!settled) { settled = true; clearTimeout(timer); resolve(res); }
        })
        .catch((err) => {
          pending -= 1;
          if (settled) return;
          if (started < 2) { clearTimeout(timer); start(); } else if (pending === 0) { settled = true; reject(err); }
        });
    };
    start();
    timer = setTimeout(() => { if (!settled && started < 2) start(); }, SECOND_TRY_AFTER_MS);
  });
}

async function olFetch(path, ttlMs = 10 * 60 * 1000) {
  const hit = cache.get(path);
  if (hit && hit.expires > Date.now()) return hit.data;

  let res;
  let data;
  try {
    res = await patientFetch(BASE + path, {
      headers: { 'User-Agent': 'Readscape/1.0 (personal book tracking app)', Accept: 'application/json' },
    });
    if (res.ok) data = await res.json();
  } catch {
    throw new HttpError(502, 'The book catalogue (Open Library) isn’t responding right now. Please try again shortly.');
  }
  if (res.status === 404) throw new HttpError(404, 'Book not found');
  if (!res.ok) throw new HttpError(502, 'The book catalogue is unavailable right now.');

  if (cache.size >= MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value);
  cache.set(path, { data, expires: Date.now() + ttlMs });
  return data;
}

const workId = (key = '') => key.replace('/works/', '');

/** Normalises a search/trending document into Readscape's book summary shape. */
export function fromSearchDoc(doc) {
  const subjects = (doc.subject || []).slice(0, 15);
  return {
    olId: workId(doc.key),
    title: doc.title,
    authors: (doc.author_name || []).slice(0, 3),
    coverId: doc.cover_i || null,
    firstPublishYear: doc.first_publish_year || null,
    pageCount: doc.number_of_pages_median || null,
    genres: deriveGenres(subjects),
    olRating: doc.ratings_average
      ? { average: Math.round(doc.ratings_average * 100) / 100, count: doc.ratings_count || 0 }
      : undefined,
    rating: doc.ratings_count ? { average: Math.round((doc.ratings_average || 0) * 100) / 100, count: doc.ratings_count } : null,
  };
}

function fromSubjectWork(work) {
  const subjects = (work.subject || []).slice(0, 15);
  return {
    olId: workId(work.key),
    title: work.title,
    authors: (work.authors || []).map((a) => a.name).slice(0, 3),
    coverId: work.cover_id || null,
    firstPublishYear: work.first_publish_year || null,
    pageCount: null,
    genres: deriveGenres(subjects),
  };
}

const isWork = (b) => /^OL\d+W$/.test(b.olId) && b.title;

export async function searchBooks(query, { page = 1, limit = 20 } = {}) {
  const params = new URLSearchParams({ q: query, page: String(page), limit: String(limit), fields: SEARCH_FIELDS });
  const data = await olFetch(`/search.json?${params}`);
  return { total: data.numFound || 0, page, books: (data.docs || []).map(fromSearchDoc).filter(isWork) };
}

/** Looks up many ISBNs in one request; each result lists the ISBNs of that work. */
export async function findByIsbns(isbns) {
  const clean = [...new Set(isbns.filter((i) => /^(\d{9}[\dX]|\d{13})$/.test(i)))];
  if (!clean.length) return [];
  const params = new URLSearchParams({ q: `isbn:(${clean.join(' OR ')})`, limit: '60', fields: `${SEARCH_FIELDS},isbn` });
  const data = await olFetch(`/search.json?${params}`);
  return (data.docs || []).map((d) => ({ ...fromSearchDoc(d), isbns: d.isbn || [] })).filter(isWork);
}

/** The most-read books matching a catalogue query (used for genre divisions). */
export async function popularByQuery(query, { page = 1, limit = 24 } = {}) {
  const params = new URLSearchParams({ q: query, sort: 'readinglog', page: String(page), limit: String(limit), fields: SEARCH_FIELDS });
  const data = await olFetch(`/search.json?${params}`, 60 * 60 * 1000);
  return { total: data.numFound || 0, page, books: (data.docs || []).map(fromSearchDoc).filter(isWork) };
}

export async function trendingBooks(period = 'daily', limit = 12) {
  const allowed = ['daily', 'weekly', 'monthly', 'yearly', 'forever'];
  const p = allowed.includes(period) ? period : 'daily';
  const data = await olFetch(`/trending/${p}.json?limit=${limit}`, 30 * 60 * 1000);
  return (data.works || []).map(fromSearchDoc).filter(isWork);
}

export async function newReleases(limit = 12) {
  const year = new Date().getFullYear();
  const params = new URLSearchParams({
    q: `first_publish_year:[${year - 1} TO ${year}]`,
    sort: 'readinglog',
    limit: String(limit),
    fields: SEARCH_FIELDS,
  });
  const data = await olFetch(`/search.json?${params}`, 60 * 60 * 1000);
  return (data.docs || []).map(fromSearchDoc).filter(isWork);
}

export async function booksBySubject(slug, { limit = 18, offset = 0 } = {}) {
  const safe = encodeURIComponent(String(slug).toLowerCase());
  const data = await olFetch(`/subjects/${safe}.json?limit=${limit}&offset=${offset}`, 60 * 60 * 1000);
  return { total: data.work_count || 0, books: (data.works || []).map(fromSubjectWork).filter(isWork) };
}

export function cleanDescription(desc) {
  const text = typeof desc === 'string' ? desc : desc?.value || '';
  return text
    .replace(/\r\n/g, '\n')
    .split(/\n-{3,}\n|\n\*\*Contains\*\*|\n\(\[source\]/i)[0] // drop trailing source/link sections
    .replace(/\[([^\]]+)\]\[\d+\]/g, '$1') // [text][1] markdown refs
    .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '$1')
    .replace(/^\s*\[\d+\]:.*$/gm, '')
    .trim()
    .slice(0, 6000);
}

/** Fetches the full details for a work: description, authors, pages, rating. */
export async function getWorkDetails(olId) {
  if (!/^OL\d+W$/.test(olId)) throw new HttpError(400, 'Invalid book id');
  const work = await olFetch(`/works/${olId}.json`, 24 * 60 * 60 * 1000);

  const authorKeys = (work.authors || []).map((a) => a.author?.key).filter(Boolean).slice(0, 3);
  const [authors, editions, ratings] = await Promise.all([
    Promise.all(authorKeys.map((k) => olFetch(`${k}.json`, 7 * 24 * 60 * 60 * 1000).then((a) => a.name).catch(() => null))),
    olFetch(`/works/${olId}/editions.json?limit=20`, 24 * 60 * 60 * 1000).catch(() => ({ entries: [] })),
    olFetch(`/works/${olId}/ratings.json`, 6 * 60 * 60 * 1000).catch(() => null),
  ]);

  const entries = editions.entries || [];
  const pageCounts = entries.map((e) => e.number_of_pages).filter((n) => Number.isInteger(n) && n > 20).sort((a, b) => a - b);
  const pageCount = pageCounts.length ? pageCounts[Math.floor(pageCounts.length / 2)] : null;
  const publishDate = work.first_publish_date || entries.map((e) => e.publish_date).filter(Boolean).sort().at(0) || '';
  const yearMatch = String(publishDate).match(/\d{4}/);
  const subjects = (work.subjects || []).slice(0, 15);
  const editionCover = entries.find((e) => e.covers?.[0] > 0)?.covers?.[0];

  return {
    olId,
    title: work.title,
    authors: authors.filter(Boolean),
    coverId: (work.covers || []).find((c) => c > 0) || editionCover || null,
    description: cleanDescription(work.description),
    subjects,
    genres: deriveGenres(subjects),
    publishDate,
    firstPublishYear: yearMatch ? Number(yearMatch[0]) : null,
    pageCount,
    olRating: ratings?.summary?.average
      ? { average: Math.round(ratings.summary.average * 100) / 100, count: ratings.summary.count || 0 }
      : { average: null, count: 0 },
  };
}

// ── Authors ──────────────────────────────────────────────────────────────────
const plain = (v) => String(v || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Finds the author a name belongs to. Exact name matches win; the most prolific one is taken. */
export async function findAuthor(name) {
  const params = new URLSearchParams({ q: name, limit: '10' });
  const data = await olFetch(`/search/authors.json?${params}`, 24 * 60 * 60 * 1000);
  const wanted = plain(name);
  const docs = (data.docs || []).filter((d) => /^OL\d+A$/.test(d.key || ''));
  const named = (d) => [d.name, ...(d.alternate_names || [])].some((n) => plain(n) === wanted);
  const matches = docs.filter(named).sort((a, b) => (b.work_count || 0) - (a.work_count || 0));
  return matches[0] || null;
}

const dateText = (v) => (typeof v === 'string' ? v.trim() : '');
const httpsLink = (url) => (/^https?:\/\/\S+$/i.test(url || '') ? url : '');

/** Profile details for an author found with `findAuthor`. */
export async function getAuthorDetails(key, found = {}) {
  const [details, works] = await Promise.all([
    olFetch(`/authors/${key}.json`, 7 * 24 * 60 * 60 * 1000).catch(() => ({})),
    olFetch(`/search.json?${new URLSearchParams({ q: `author_key:${key}`, sort: 'readinglog', limit: '30', fields: SEARCH_FIELDS })}`, 60 * 60 * 1000),
  ]);
  const photo = (details.photos || []).find((id) => id > 0);
  const bio = cleanDescription(details.bio);
  return {
    author: {
      name: details.name || found.name,
      key,
      photo: photo ? `https://covers.openlibrary.org/a/id/${photo}-L.jpg` : null,
      bio,
      birthDate: dateText(details.birth_date || found.birth_date),
      deathDate: dateText(details.death_date || found.death_date),
      topWork: found.top_work || '',
      workCount: found.work_count || works.numFound || 0,
      topSubjects: (found.top_subjects || []).slice(0, 8),
      wikipedia: httpsLink(details.wikipedia),
      links: (details.links || []).map((l) => ({ title: String(l.title || '').slice(0, 60), url: httpsLink(l.url) })).filter((l) => l.title && l.url).slice(0, 6),
    },
    books: (works.docs || []).map(fromSearchDoc).filter(isWork),
    totalWorks: works.numFound || 0,
  };
}
