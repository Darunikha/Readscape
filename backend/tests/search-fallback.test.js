// Simulates the two book catalogues to prove search keeps working when Open Library doesn't.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.NODE_ENV = 'test';
process.env.SEARCH_PATIENCE_MS = '150';
const { default: app } = await import('../src/app.js');
const { resetSearchHealth } = await import('../src/services/searchService.js');

const realFetch = globalThis.fetch;
let openLibrary = 'ok'; // 'ok' | 'down' | 'slow' | 'verySlow'
let google = 'ok'; // 'ok' | 'down' | 'empty'
const calls = { ol: 0, google: 0 };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const volume = {
  id: 'abcDEF123_-x',
  volumeInfo: {
    title: 'The Backup Book', authors: ['G. Writer'], publishedDate: '2019-03-02', pageCount: 321, categories: ['Fiction / Fantasy'],
    description: '<p>A <b>cosy</b> tale.</p>', publisher: 'Oat Press',
    imageLinks: { thumbnail: 'http://books.google.com/books/content?id=abc&zoom=1&edge=curl' },
    industryIdentifiers: [{ type: 'ISBN_13', identifier: '9780000000001' }],
  },
};

globalThis.fetch = async (input) => {
  const url = String(input);
  if (url.includes('openlibrary.org')) {
    calls.ol += 1;
    if (openLibrary === 'down') throw new Error('connect ETIMEDOUT');
    if (openLibrary === 'slow') await new Promise((r) => setTimeout(r, 600));
    return json({ numFound: 1, docs: [{ key: '/works/OL999W', title: 'From Open Library', author_name: ['O. L.'], cover_i: 5 }] });
  }
  if (url.includes('googleapis.com')) {
    calls.google += 1;
    if (google === 'down') return json({ error: {} }, 503);
    if (url.includes('/volumes/')) return json(volume);
    return json({ items: google === 'empty' ? [] : [volume, volume] });
  }
  return realFetch(input);
};

let mongo;
let token;
const api = () => request(app);
const auth = () => ({ Authorization: `Bearer ${token}` });
const search = (q) => api().get(`/api/books/search?q=${q}`);

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('search-test'));
  token = (await api().post('/api/auth/register').send({ username: 'searcher', email: 's@example.com', password: 'password123' })).body.token;
});
after(async () => { globalThis.fetch = realFetch; await mongoose.disconnect(); await mongo.stop(); });
beforeEach(() => { openLibrary = 'ok'; google = 'ok'; resetSearchHealth(); calls.ol = 0; calls.google = 0; });

test('uses Open Library when it is healthy', async () => {
  const res = await search('healthy');
  assert.equal(res.body.source, 'openlibrary');
  assert.equal(res.body.books[0].olId, 'OL999W');
  assert.equal(calls.google, 0);
});

test('falls back to Google Books when Open Library is down, then skips it for a while', async () => {
  openLibrary = 'down';
  const res = await search('downfirst');
  assert.equal(res.status, 200);
  assert.equal(res.body.source, 'google');
  assert.equal(res.body.books.length, 1, 'duplicate editions removed');
  const [book] = res.body.books;
  assert.equal(book.olId, 'gb_abcDEF123_-x');
  assert.equal(book.coverId, 'https://books.google.com/books/content?id=abc&zoom=1');

  calls.ol = 0;
  await search('downsecond');
  assert.equal(calls.ol, 0, 'goes straight to the backup during the cool-off');
});

test('falls back when Open Library is slow', async () => {
  openLibrary = 'slow';
  const res = await search('slowone');
  assert.equal(res.body.source, 'google');
});

test('waits for a slow Open Library if Google has nothing', async () => {
  openLibrary = 'slow';
  google = 'empty';
  const res = await search('onlyopenlibrary');
  assert.equal(res.body.source, 'openlibrary');
});

test('reports a clear error when both catalogues are down', async () => {
  openLibrary = 'down';
  google = 'down';
  const res = await search('nothingworks');
  assert.equal(res.status, 502);
});

test('a Google book can be shelved, opened, reviewed and backed up', async () => {
  openLibrary = 'down';
  const [book] = (await search('shelveit')).body.books;
  const added = await api().post('/api/shelf').set(auth()).send({ book, status: 'want' });
  assert.equal(added.status, 201);
  assert.equal(added.body.entry.book.olId, book.olId);

  const page = await api().get(`/api/books/${book.olId}`).set(auth());
  assert.equal(page.status, 200);
  assert.equal(page.body.book.description, 'A cosy tale.');
  assert.equal(page.body.book.pageCount, 321);

  assert.equal((await api().put(`/api/reviews/book/${book.olId}`).set(auth()).send({ rating: 5 })).status, 201);
  const backup = (await api().get('/api/backup').set(auth())).body;
  assert.equal(backup.shelf[0].olId, book.olId);

  const again = await api().post('/api/shelf').set(auth()).send({ book, status: 'read' });
  assert.equal(again.body.created, false, 'no duplicate');
});

test('once Open Library is back, a book shelved via Google is recognised', async () => {
  const realDocs = globalThis.fetch;
  globalThis.fetch = async (input) => (String(input).includes('openlibrary.org')
    ? json({ numFound: 1, docs: [{ key: '/works/OL555W', title: 'The Backup Book', author_name: ['G. Writer'] }] })
    : realDocs(input));
  try {
    const res = await search('backafteroutage');
    assert.equal(res.body.books[0].olId, 'gb_abcDEF123_-x', 'same record, so it cannot be shelved twice');
  } finally {
    globalThis.fetch = realDocs;
  }
});

test('rejects made-up ids and cover addresses', async () => {
  const bad = await api().post('/api/shelf').set(auth()).send({ book: { olId: 'gb_<script>', title: 'x' }, status: 'want' });
  assert.equal(bad.status, 400);
  const cover = await api().post('/api/shelf').set(auth()).send({ book: { olId: 'gb_safeid123', title: 'y', coverId: 'https://evil.example/x.png' }, status: 'want' });
  // The foreign address is refused; at most the catalogue's own cover is filled in.
  assert.ok(!String(cover.body.entry.book.coverId).includes('evil.example'));
});

test('genres have divisions, served by either catalogue', async () => {
  const { genres } = (await api().get('/api/books/genres')).body;
  assert.ok(genres.every((g) => g.subgenres.length >= 4), 'every genre is divided');
  const fantasy = genres.find((g) => g.slug === 'fantasy');
  assert.ok(fantasy.subgenres.some((s) => s.name === 'Urban Fantasy'));

  const ok = await api().get('/api/books/genre/fantasy?sub=urban-fantasy');
  assert.equal(ok.status, 200);
  assert.equal(ok.body.division.name, 'Urban Fantasy');
  assert.equal(ok.body.source, 'openlibrary');

  openLibrary = 'down';
  const backup = await api().get('/api/books/genre/fantasy?sub=epic-fantasy');
  assert.equal(backup.body.source, 'google');
  assert.ok(backup.body.books.length > 0);

  assert.equal((await api().get('/api/books/genre/fantasy?sub=nope')).status, 400);
});

test('most-rated books come first, without burying the book that was searched for', async () => {
  const saved = globalThis.fetch;
  const doc = (n, title, count) => ({ key: `/works/OL70${n}W`, title, author_name: ['A. Author'], ratings_count: count, ratings_average: 4 });
  const docs = [doc(1, 'Rare Moon Tales', 3), doc(2, 'Giant Bestseller', 9000), doc(3, 'Quiet One', 0), doc(4, 'Moon Tales Collected', 50), doc(5, 'Popular Pick', 700)];
  globalThis.fetch = async (input) => (String(input).includes('openlibrary.org') ? json({ numFound: 5, docs }) : saved(input));
  try {
    const genre = (await api().get('/api/books/genre/poetry')).body.books.map((b) => b.title);
    assert.deepEqual(genre, ['Giant Bestseller', 'Popular Pick', 'Moon Tales Collected', 'Rare Moon Tales', 'Quiet One']);
    const found = (await search('moon+tales')).body.books.map((b) => b.title);
    assert.deepEqual(found.slice(0, 3), ['Moon Tales Collected', 'Rare Moon Tales', 'Giant Bestseller']);
  } finally {
    globalThis.fetch = saved;
  }
});
