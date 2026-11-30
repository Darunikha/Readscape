import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.NODE_ENV = 'test';
const { default: app } = await import('../src/app.js');
const { parseCsv, readGoodreads } = await import('../../frontend/src/lib/goodreadsCsv.js');
const { baseTitle } = await import('../src/services/goodreadsImport.js');

const CSV = [
  'Book Id,Title,Author,ISBN,ISBN13,My Rating,Publisher,Number of Pages,Year Published,Date Read,Date Added,Bookshelves,Exclusive Shelf,My Review,Spoiler,Read Count',
  '1,"Crooked Kingdom (Six of Crows, #2)",Leigh Bardugo,="1627797912",="9781627797917",5,Holt,536,2016,2025/03/14,2025/01/02,"favourites, fantasy",read,"Loved it.<br/>So much ""heist"".",,2',
  '2,Piranesi,Susanna Clarke,="",="",0,,245,2020,,2026/02/01,to-read,to-read,,,0',
  '3,Half Done,Some Author,="",="",2,,300,2001,,2024/05/05,dnf,dnf,,,0',
  '4,Totally Unknown Pamphlet,Nobody Atall,="",="",4,,10,1999,,2024/05/05,read,read,,,1',
].join('\r\n');

const docs = {
  isbn: [{ key: '/works/OL1W', title: 'Crooked Kingdom', author_name: ['Leigh Bardugo'], cover_i: 11, isbn: ['9781627797917', '1627797912'] }],
  piranesi: [{ key: '/works/OL2W', title: 'Piranesi', author_name: ['Susanna Clarke'], cover_i: 22 }],
  'half done': [{ key: '/works/OL3W', title: 'Half Done', author_name: ['Some Author'] }],
  'totally unknown pamphlet': [{ key: '/works/OL4W', title: 'A Different Book', author_name: ['Someone Else'] }],
};
const realFetch = globalThis.fetch;
globalThis.fetch = async (input) => {
  const url = new URL(String(input));
  const reply = (body) => new Response(JSON.stringify(body), { status: 200 });
  if (url.hostname === 'openlibrary.org') {
    const q = url.searchParams.get('q') || '';
    if (q.startsWith('isbn:')) return reply({ docs: docs.isbn });
    const key = Object.keys(docs).find((k) => q.startsWith(k));
    return reply({ numFound: 1, docs: key ? docs[key] : [] });
  }
  if (url.hostname === 'www.googleapis.com') return reply({ items: [] });
  return realFetch(input);
};

let mongo;
let token;
const api = () => request(app);
const auth = () => ({ Authorization: `Bearer ${token}` });

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('import-test'));
  token = (await api().post('/api/auth/register').send({ username: 'importer', email: 'i@example.com', password: 'password123' })).body.token;
});
after(async () => { globalThis.fetch = realFetch; await mongoose.disconnect(); await mongo.stop(); });

test('reads the Goodreads CSV format', () => {
  assert.deepEqual(parseCsv('a,"b,c","d""e"\n1,2,"x\ny"'), [['a', 'b,c', 'd"e'], ['1', '2', 'x\ny']]);
  const rows = readGoodreads(CSV);
  assert.equal(rows.length, 4);
  assert.equal(rows[0].isbn13, '9781627797917');
  assert.deepEqual(rows[0].shelves, ['favourites', 'fantasy']);
  assert.match(rows[0].review, /So much "heist"/);
  assert.equal(baseTitle(rows[0].title), 'crooked kingdom');
  assert.throws(() => readGoodreads('name,value\n1,2'), /Goodreads/);
});

test('imports shelves, dates, ratings, reviews and custom shelves without guessing', async () => {
  const rows = readGoodreads(CSV);
  assert.equal((await api().post('/api/import/goodreads').send({ rows })).status, 401);

  const res = await api().post('/api/import/goodreads').set(auth()).send({ rows });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.results.map((r) => r.outcome), ['added', 'added', 'added', 'notfound']);

  const shelf = (await api().get('/api/shelf?status=all').set(auth())).body.entries;
  const byId = Object.fromEntries(shelf.map((e) => [e.book.olId, e]));
  assert.equal(byId.OL1W.status, 'read');
  assert.equal(byId.OL1W.finishedAt.slice(0, 10), '2025-03-14');
  assert.equal(byId.OL1W.createdAt.slice(0, 10), '2025-01-02');
  assert.equal(byId.OL1W.reread, true);
  assert.equal(byId.OL1W.totalPages, 536);
  assert.equal(byId.OL1W.myRating, 5);
  assert.equal(byId.OL2W.status, 'want');
  assert.equal(byId.OL3W.status, 'dnf');

  const reviews = (await api().get('/api/reviews/book/OL1W').set(auth())).body.reviews;
  assert.equal(reviews[0].body, 'Loved it.\nSo much "heist".');
  const custom = (await api().get('/api/custom-shelves').set(auth())).body.shelves;
  assert.deepEqual(custom.map((s) => s.name).sort(), ['Fantasy', 'Favourites']);
});

test('importing again changes nothing and respects the options', async () => {
  const rows = readGoodreads(CSV);
  const first = (await api().get('/api/shelf?status=all').set(auth())).body.entries.find((e) => e.book.olId === 'OL2W');
  await api().patch(`/api/shelf/${first._id}`).set(auth()).send({ status: 'reading' });

  const res = await api().post('/api/import/goodreads').set(auth()).send({ rows, options: { reviews: false, shelves: false } });
  assert.deepEqual(res.body.results.map((r) => r.outcome), ['exists', 'exists', 'exists', 'notfound']);
  const shelf = (await api().get('/api/shelf?status=all').set(auth())).body.entries;
  assert.equal(shelf.length, 3, 'no duplicates');
  assert.equal(shelf.find((e) => e.book.olId === 'OL2W').status, 'reading', 'your own change is kept');

  const tooMany = await api().post('/api/import/goodreads').set(auth()).send({ rows: Array(21).fill(rows[0]) });
  assert.equal(tooMany.status, 400);
});
