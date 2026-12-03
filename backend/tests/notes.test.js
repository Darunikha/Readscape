import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.NODE_ENV = 'test';
const { default: app } = await import('../src/app.js');

// Tests never depend on the live book catalogues, which can be slow or down.
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  if (['openlibrary.org', 'covers.openlibrary.org', 'www.googleapis.com'].includes(new URL(String(input)).hostname)) throw new TypeError('catalogue offline in tests');
  return realFetch(input, init);
};

let mongo;
const api = () => request(app);
const BOOK = { olId: 'OL45804W', title: 'Fantastic Mr Fox', authors: ['Roald Dahl'], coverId: 6498519, pageCount: 96, genres: ['Fantasy'] };
const auth = (t) => ({ Authorization: `Bearer ${t}` });
let ann; let ben;

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('notes-test'));
  const join = async (name) => (await api().post('/api/auth/register').send({ username: name, email: `${name}@example.com`, password: 'password123' })).body.token;
  ann = await join('ann');
  ben = await join('ben');
  await api().post('/api/shelf').set(auth(ann)).send({ book: BOOK, status: 'read' });
});
after(async () => { await mongoose.disconnect(); await mongo.stop(); });

const rate = (token, rating) => api().put(`/api/reviews/book/${BOOK.olId}`).set(auth(token)).send({ rating });

test('ratings go up in half stars', async () => {
  for (const ok of [0.5, 3.5, 5]) assert.equal((await rate(ann, ok)).status < 300, true, `${ok} should be accepted`);
  for (const bad of [0, 4.3, 5.5, -1, 'lots']) assert.equal((await rate(ann, bad)).status, 400, `${bad} should be refused`);
  const saved = await rate(ben, 4.5);
  assert.equal(saved.body.review.rating, 4.5);
});

test('half stars are counted in the rating summary, rounded up to the star above', async () => {
  const { body } = await api().get(`/api/books/${BOOK.olId}`).set(auth(ann));
  // ann: 5 (last accepted), ben: 4.5 -> counted under 5 stars
  assert.equal(body.stats.distribution['5'], 2);
  assert.equal(body.stats.average, 4.75);
});

test('journal entries are dated, kept newest first, and can be edited or deleted', async () => {
  const url = `/api/books/${BOOK.olId}/journal`;
  const all = async () => (await api().get(`/api/books/${BOOK.olId}/notes`).set(auth(ann))).body.entries;
  assert.equal((await api().get(`/api/books/${BOOK.olId}/notes`)).status, 401);
  assert.deepEqual(await all(), []);
  assert.equal((await api().post(url).set(auth(ann)).send({ body: '   ' })).status, 400);
  assert.equal((await api().post(url).set(auth(ann)).send({ body: 'x'.repeat(10001) })).status, 400);
  assert.equal((await api().post(url).set(auth(ann)).send({ body: 'hm', page: 0 })).status, 400);

  const first = (await api().post(url).set(auth(ann)).send({ body: '  Slow start.  ', page: 20 })).body.entry;
  assert.equal(first.body, 'Slow start.');
  assert.equal(first.page, 20);
  assert.ok(first.createdAt);
  const second = (await api().post(url).set(auth(ann)).send({ body: 'Now I cannot stop.' })).body.entry;
  assert.deepEqual((await all()).map((e) => e.body), ['Now I cannot stop.', 'Slow start.']);

  const edited = (await api().patch(`/api/journal/${first._id}`).set(auth(ann)).send({ body: 'Slow start, but charming.' })).body.entry;
  assert.equal(edited.createdAt, first.createdAt, 'editing keeps the original date');
  assert.equal(edited.page, 20);
  assert.equal((await api().delete(`/api/journal/${second._id}`).set(auth(ann))).status, 200);
  assert.equal((await all()).length, 1);
});

test('entries can carry mood tags, with or without words', async () => {
  const url = `/api/books/${BOOK.olId}/journal`;
  const tagged = (await api().post(url).set(auth(ann)).send({ body: 'Oh no.', moods: ['Cried', '  Slow   start ', 'cried', '', 7] })).body.entry;
  assert.deepEqual(tagged.moods, ['Cried', 'Slow start'], 'trimmed, no repeats, only words');
  const quick = await api().post(url).set(auth(ann)).send({ moods: ['Obsessed'] });
  assert.equal(quick.status, 201);
  assert.equal(quick.body.entry.body, '');
  assert.equal((await api().post(url).set(auth(ann)).send({ body: '', moods: [] })).status, 400);
  const many = (await api().post(url).set(auth(ann)).send({ moods: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'x'.repeat(50)] })).body.entry;
  assert.equal(many.moods.length, 6);

  const edited = (await api().patch(`/api/journal/${tagged._id}`).set(auth(ann)).send({ moods: ['Shocked'] })).body.entry;
  assert.deepEqual(edited.moods, ['Shocked']);
  assert.equal(edited.body, 'Oh no.');
  assert.equal((await api().patch(`/api/journal/${quick.body.entry._id}`).set(auth(ann)).send({ moods: [] })).status, 400, 'an entry can’t be emptied');

  const backup = (await api().get('/api/backup').set(auth(ann))).body;
  assert.ok(backup.journal.some((j) => j.moods.includes('Obsessed') && j.body === ''));
  const dee = (await api().post('/api/auth/register').send({ username: 'dee', email: 'dee@example.com', password: 'password123' })).body.token;
  await api().post('/api/backup').set(auth(dee)).send(backup);
  await api().post('/api/backup').set(auth(dee)).send(backup);
  const restored = (await api().get(`/api/books/${BOOK.olId}/notes`).set(auth(dee))).body.entries;
  assert.equal(restored.length, backup.journal.length, 'restoring twice adds nothing extra');
  for (const e of (await api().get(`/api/books/${BOOK.olId}/notes`).set(auth(ann))).body.entries) await api().delete(`/api/journal/${e._id}`).set(auth(ann));
});

test('the journal page collects every entry across books, only for its writer', async () => {
  assert.equal((await api().get('/api/journal')).status, 401);
  const other = { olId: 'OL27448W', title: 'The Lord of the Rings', authors: ['J.R.R. Tolkien'] };
  await api().post('/api/shelf').set(auth(ann)).send({ book: other, status: 'reading' });
  await api().post(`/api/books/${BOOK.olId}/journal`).set(auth(ann)).send({ body: 'first, on the fox' });
  await api().post(`/api/books/${other.olId}/journal`).set(auth(ann)).send({ body: 'second, on the ring', moods: ['Cosy'] });
  const all = (await api().get('/api/journal').set(auth(ann))).body.entries;
  assert.deepEqual(all.map((e) => [e.book.title, e.body]), [[other.title, 'second, on the ring'], [BOOK.title, 'first, on the fox']]);
  assert.deepEqual(all[0].moods, ['Cosy']);
  assert.deepEqual((await api().get('/api/journal').set(auth(ben))).body.entries, []);
  for (const e of all) await api().delete(`/api/journal/${e._id}`).set(auth(ann));
});

test('a note written before the journal existed becomes its first entry, exactly once', async () => {
  const user = await mongoose.model('User').findOne({ username: 'ann' });
  const book = await mongoose.model('Book').findOne({ olId: BOOK.olId });
  await mongoose.connection.db.collection('booknotes').insertOne({ user: user._id, book: book._id, body: 'My old note', createdAt: new Date('2026-01-05'), updatedAt: new Date('2026-02-06') });
  const url = `/api/books/${BOOK.olId}/notes`;
  await Promise.all([api().get(url).set(auth(ann)), api().get(url).set(auth(ann))]);
  const entries = (await api().get(url).set(auth(ann))).body.entries;
  const old = entries.filter((e) => e.body === 'My old note');
  assert.equal(old.length, 1);
  assert.equal(old[0].createdAt.slice(0, 10), '2026-02-06');
  assert.equal(await mongoose.connection.db.collection('booknotes').countDocuments(), 0);
  await api().delete(`/api/journal/${old[0]._id}`).set(auth(ann));
});

test('quotes can be added, edited and deleted, and checked for sense', async () => {
  const url = `/api/books/${BOOK.olId}/quotes`;
  assert.equal((await api().post(url).set(auth(ann)).send({ text: '   ' })).status, 400);
  assert.equal((await api().post(url).set(auth(ann)).send({ text: 'Hi', page: 0 })).status, 400);
  assert.equal((await api().post(url).set(auth(ann)).send({ text: 'Hi', page: 2.5 })).status, 400);
  assert.equal((await api().post(url).set(auth(ann)).send({ text: 'x'.repeat(1501) })).status, 400);

  const one = await api().post(url).set(auth(ann)).send({ text: 'Boggis, Bunce and Bean', page: 12 });
  assert.equal(one.status, 201);
  assert.equal(one.body.quote.page, 12);
  const two = await api().post(url).set(auth(ann)).send({ text: 'Cheers, Mr Fox' });
  assert.equal(two.body.quote.page, null);

  const edited = await api().patch(`/api/quotes/${one.body.quote._id}`).set(auth(ann)).send({ text: 'Boggis, Bunce and Bean!', page: 13 });
  assert.equal(edited.body.quote.text, 'Boggis, Bunce and Bean!');
  assert.equal(edited.body.quote.page, 13);

  const mine = await api().get(`/api/books/${BOOK.olId}/notes`).set(auth(ann));
  assert.deepEqual(mine.body.quotes.map((q) => q.text), ['Boggis, Bunce and Bean!', 'Cheers, Mr Fox']);

  assert.equal((await api().delete(`/api/quotes/${two.body.quote._id}`).set(auth(ann))).status, 200);
  assert.equal((await api().get('/api/quotes').set(auth(ann))).body.total, 1);
});

test('notes and quotes are private to their owner', async () => {
  const secret = (await api().post(`/api/books/${BOOK.olId}/journal`).set(auth(ann)).send({ body: 'For my eyes only.' })).body.entry;
  for (const old of (await api().get(`/api/books/${BOOK.olId}/notes`).set(auth(ann))).body.entries) if (old._id !== secret._id) await api().delete(`/api/journal/${old._id}`).set(auth(ann));
  const mine = await api().get('/api/quotes').set(auth(ann));
  const quoteId = mine.body.quotes[0]._id;

  const theirs = await api().get(`/api/books/${BOOK.olId}/notes`).set(auth(ben));
  assert.deepEqual(theirs.body.entries, []);
  assert.equal((await api().patch(`/api/journal/${secret._id}`).set(auth(ben)).send({ body: 'hacked' })).status, 404);
  assert.equal((await api().delete(`/api/journal/${secret._id}`).set(auth(ben))).status, 404);
  assert.deepEqual(theirs.body.quotes, []);
  assert.equal((await api().get('/api/quotes').set(auth(ben))).body.total, 0);
  assert.equal((await api().patch(`/api/quotes/${quoteId}`).set(auth(ben)).send({ text: 'hacked' })).status, 404);
  assert.equal((await api().delete(`/api/quotes/${quoteId}`).set(auth(ben))).status, 404);
  assert.equal((await api().get('/api/quotes').set(auth(ann))).body.quotes[0].text, 'Boggis, Bunce and Bean!');

  // not visible in anything public either
  const profile = await api().get('/api/users/ann').set(auth(ben));
  assert.equal(JSON.stringify(profile.body).includes('For my eyes only'), false);
});

test('a backup carries the journal, quotes and half stars, and restoring twice adds no duplicates', async () => {
  const backup = (await api().get('/api/backup').set(auth(ann))).body;
  assert.equal(backup.journal.length, 1);
  assert.equal(backup.quotes.length, 1);
  assert.equal(backup.reviews[0].rating, 5);

  const carl = (await api().post('/api/auth/register').send({ username: 'carl', email: 'carl@example.com', password: 'password123' })).body.token;
  const first = await api().post('/api/backup').set(auth(carl)).send(backup);
  assert.equal(first.body.restored.journal, 1);
  assert.equal(first.body.restored.quotes, 1);
  await api().post('/api/backup').set(auth(carl)).send(backup);
  assert.equal((await api().get('/api/quotes').set(auth(carl))).body.total, 1);
  const restored = (await api().get(`/api/books/${BOOK.olId}/notes`).set(auth(carl))).body.entries;
  assert.deepEqual(restored.map((e) => e.body), ['For my eyes only.']);

  // a backup made before the journal existed still restores its note
  await api().post('/api/backup').set(auth(carl)).send({ ...backup, journal: undefined, notes: [{ olId: BOOK.olId, body: 'From an old backup' }] });
  assert.equal((await api().get(`/api/books/${BOOK.olId}/notes`).set(auth(carl))).body.entries.length, 2);

  const half = structuredClone(backup);
  half.reviews[0].rating = 3.5;
  await api().post('/api/backup').set(auth(carl)).send(half);
  assert.equal((await api().get(`/api/reviews/book/${BOOK.olId}`).set(auth(carl))).body.reviews.find((r) => r.user.username === 'carl').rating, 3.5);
});
