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

test('private notes are saved, replaced and removed by emptying them', async () => {
  const url = `/api/books/${BOOK.olId}/notes`;
  assert.equal((await api().get(url)).status, 401);
  assert.equal((await api().get(url).set(auth(ann))).body.note, null);

  const saved = await api().put(url).set(auth(ann)).send({ body: '  The fox is the hero.  ' });
  assert.equal(saved.body.note.body, 'The fox is the hero.');
  await api().put(url).set(auth(ann)).send({ body: 'Re-read in autumn.' });
  assert.equal((await api().get(url).set(auth(ann))).body.note.body, 'Re-read in autumn.');

  assert.equal((await api().put(url).set(auth(ann)).send({ body: 'x'.repeat(10001) })).status, 400);
  await api().put(url).set(auth(ann)).send({ body: '   ' });
  assert.equal((await api().get(url).set(auth(ann))).body.note, null);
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
  await api().put(`/api/books/${BOOK.olId}/notes`).set(auth(ann)).send({ body: 'For my eyes only.' });
  const mine = await api().get('/api/quotes').set(auth(ann));
  const quoteId = mine.body.quotes[0]._id;

  const theirs = await api().get(`/api/books/${BOOK.olId}/notes`).set(auth(ben));
  assert.equal(theirs.body.note, null);
  assert.deepEqual(theirs.body.quotes, []);
  assert.equal((await api().get('/api/quotes').set(auth(ben))).body.total, 0);
  assert.equal((await api().patch(`/api/quotes/${quoteId}`).set(auth(ben)).send({ text: 'hacked' })).status, 404);
  assert.equal((await api().delete(`/api/quotes/${quoteId}`).set(auth(ben))).status, 404);
  assert.equal((await api().get('/api/quotes').set(auth(ann))).body.quotes[0].text, 'Boggis, Bunce and Bean!');

  // not visible in anything public either
  const profile = await api().get('/api/users/ann').set(auth(ben));
  assert.equal(JSON.stringify(profile.body).includes('For my eyes only'), false);
});

test('a backup carries notes, quotes and half stars, and restoring twice adds no duplicates', async () => {
  const backup = (await api().get('/api/backup').set(auth(ann))).body;
  assert.equal(backup.notes.length, 1);
  assert.equal(backup.quotes.length, 1);
  assert.equal(backup.reviews[0].rating, 5);

  const carl = (await api().post('/api/auth/register').send({ username: 'carl', email: 'carl@example.com', password: 'password123' })).body.token;
  const first = await api().post('/api/backup').set(auth(carl)).send(backup);
  assert.equal(first.body.restored.notes, 1);
  assert.equal(first.body.restored.quotes, 1);
  await api().post('/api/backup').set(auth(carl)).send(backup);
  assert.equal((await api().get('/api/quotes').set(auth(carl))).body.total, 1);
  assert.equal((await api().get(`/api/books/${BOOK.olId}/notes`).set(auth(carl))).body.note.body, 'For my eyes only.');

  const half = structuredClone(backup);
  half.reviews[0].rating = 3.5;
  await api().post('/api/backup').set(auth(carl)).send(half);
  assert.equal((await api().get(`/api/reviews/book/${BOOK.olId}`).set(auth(carl))).body.reviews.find((r) => r.user.username === 'carl').rating, 3.5);
});
