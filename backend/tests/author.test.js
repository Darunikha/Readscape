import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.NODE_ENV = 'test';
const { default: app } = await import('../src/app.js');

const realFetch = globalThis.fetch;
let catalogueUp = true;
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input));
  if (url.hostname === 'openlibrary.org') {
    if (!catalogueUp) throw new TypeError('offline');
    if (url.pathname === '/search/authors.json') {
      const q = (url.searchParams.get('q') || '').toLowerCase();
      if (q === 'rebecca yarros') {
        return reply({ docs: [
          { key: 'OL9A', name: 'Rebecca Yarros Fans', work_count: 900 },
          { key: 'OL1A', name: 'Rebecca Yarros', birth_date: '1980', top_work: 'Fourth Wing', work_count: 40, top_subjects: ['Fantasy', 'Romance'] },
          { key: 'OL2A', name: 'Rebecca Yarros', work_count: 2 },
        ] });
      }
      return reply({ docs: [] });
    }
    if (url.pathname === '/authors/OL1A.json') {
      return reply({ name: 'Rebecca Yarros', bio: { value: 'An American author.\n\n----------\nSource: wiki' }, photos: [-1, 77], wikipedia: 'https://en.wikipedia.org/wiki/Rebecca_Yarros', links: [{ title: 'Official site', url: 'https://example.com' }, { title: 'Bad', url: 'javascript:alert(1)' }] });
    }
    if (url.pathname === '/search.json') {
      return reply({ numFound: 2, docs: [
        { key: '/works/OL100W', title: 'Fourth Wing', author_name: ['Rebecca Yarros'], cover_i: 1, ratings_count: 900, ratings_average: 4.4 },
        { key: '/works/OL101W', title: 'Iron Flame', author_name: ['Rebecca Yarros'], cover_i: 2, ratings_count: 500, ratings_average: 4.3 },
      ] });
    }
    return reply({});
  }
  if (url.hostname === 'www.googleapis.com') {
    const who = (url.searchParams.get('q') || '').match(/inauthor:"(.+)"/)?.[1] || 'Nobody';
    if (who === 'Nobody Famous') return reply({ items: [] });
    return reply({ items: [
      { id: 'abc', volumeInfo: { title: 'Onyx Storm', authors: [who], ratingsCount: 10, averageRating: 4 } },
      { id: 'def', volumeInfo: { title: 'Someone Else’s Book', authors: ['Another Person'] } },
    ] });
  }
  return realFetch(input, init);
};

let mongo; let token;
const api = () => request(app);
const auth = () => ({ Authorization: `Bearer ${token}` });
before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('author-test'));
  token = (await api().post('/api/auth/register').send({ username: 'reader', email: 'r@example.com', password: 'password123' })).body.token;
});
after(async () => { globalThis.fetch = realFetch; await mongoose.disconnect(); await mongo.stop(); });

test('an author page needs a login', async () => {
  assert.equal((await api().get('/api/authors/Rebecca%20Yarros')).status, 401);
});

test('shows the author’s details and best-known books, choosing the right match', async () => {
  const { body } = await api().get('/api/authors/Rebecca%20Yarros').set(auth());
  assert.equal(body.catalogue, 'openlibrary');
  assert.equal(body.author.key, 'OL1A', 'the exact name with the most books wins, not a look-alike');
  assert.equal(body.author.birthDate, '1980');
  assert.equal(body.author.topWork, 'Fourth Wing');
  assert.equal(body.author.photo, 'https://covers.openlibrary.org/a/id/77-L.jpg');
  assert.equal(body.author.bio, 'An American author.');
  assert.deepEqual(body.author.links, [{ title: 'Official site', url: 'https://example.com' }], 'unsafe links are dropped');
  assert.deepEqual(body.books.map((b) => b.title), ['Fourth Wing', 'Iron Flame']);
});

test('lists the reader’s own books by that author, with their shelf', async () => {
  await api().post('/api/shelf').set(auth()).send({ book: { olId: 'OL100W', title: 'Fourth Wing', authors: ['Rebecca Yarros'], coverId: 1 }, status: 'read' });
  await api().post('/api/shelf').set(auth()).send({ book: { olId: 'OL555W', title: 'Unrelated', authors: ['Someone Else'] }, status: 'read' });
  await api().put('/api/reviews/book/OL100W').set(auth()).send({ rating: 4.5 });
  const { body } = await api().get('/api/authors/rebecca%20yarros').set(auth());
  assert.equal(body.mine.length, 1);
  assert.equal(body.mine[0].book.title, 'Fourth Wing');
  assert.equal(body.mine[0].status, 'read');
  assert.equal(body.mine[0].myRating, 4.5);
});

test('an author the catalogue doesn’t know still gets a page', async () => {
  const { body } = await api().get('/api/authors/Nobody%20Famous').set(auth());
  assert.equal(body.author.name, 'Nobody Famous');
  assert.equal(body.author.key, null);
  assert.ok(['google', 'none'].includes(body.catalogue));
});

test('when Open Library is down, Google Books still lists their books', async () => {
  catalogueUp = false;
  try {
    const { status, body } = await api().get('/api/authors/Sarah%20Maas').set(auth());
    assert.equal(status, 200);
    assert.equal(body.catalogue, 'google');
    assert.deepEqual(body.books.map((b) => b.title), ['Onyx Storm'], 'books by other people are filtered out');
    assert.equal(body.author.bio, '');
  } finally { catalogueUp = true; }
});

test('rejects empty or enormous names', async () => {
  assert.equal((await api().get(`/api/authors/${'x'.repeat(130)}`).set(auth())).status, 400);
});
