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

let mongo; let token;
const api = () => request(app);
const auth = () => ({ Authorization: `Bearer ${token}` });
const book = (n, title) => ({ olId: `OL${n}W`, title, authors: ['Some Author'], pageCount: 200 });
const thisYear = new Date().getFullYear();

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('read-dates-test'));
  token = (await api().post('/api/auth/register').send({ username: 'dana', email: 'dana@example.com', password: 'password123' })).body.token;
  await api().put('/api/challenge').set(auth()).send({ target: 10 });
});
after(async () => { globalThis.fetch = realFetch; await mongoose.disconnect(); await mongo.stop(); });

const completed = async () => (await api().get('/api/challenge').set(auth())).body.challenge.completed;
const feed = async () => (await api().get('/api/shelf/summary').set(auth())).body.recentActivity.map((a) => a.book?.title);

test('marking a book read with no date means "just finished" and counts towards this year', async () => {
  const { body } = await api().post('/api/shelf').set(auth()).send({ book: book(1, 'Fresh Read'), status: 'read' });
  assert.equal(new Date(body.entry.finishedAt).getFullYear(), thisYear);
  assert.equal(body.entry.readEarlier, false);
  assert.equal(await completed(), 1);
  assert.ok((await feed()).includes('Fresh Read'));
});

test('a book read years ago keeps that date and does not count as read now', async () => {
  const { body } = await api().post('/api/shelf').set(auth()).send({ book: book(2, 'Old Favourite'), status: 'read', finishedAt: '2019-05-01' });
  assert.equal(new Date(body.entry.finishedAt).getFullYear(), 2019);
  assert.equal(await completed(), 1, 'still only the book finished now');
  assert.equal((await feed()).includes('Old Favourite'), false, 'not announced in the feed');
});

test('a book read "a while ago" has no date and counts towards no year', async () => {
  const { body } = await api().post('/api/shelf').set(auth()).send({ book: book(3, 'Long Ago'), status: 'read', readEarlier: true });
  assert.equal(body.entry.finishedAt, null);
  assert.equal(body.entry.readEarlier, true);
  assert.equal(body.entry.status, 'read');
  assert.equal(await completed(), 1);
  assert.equal((await feed()).includes('Long Ago'), false);

  const stats = (await api().get('/api/stats').set(auth())).body;
  assert.equal(stats.totals.books, 1, 'this year has only the fresh read');
  assert.equal(stats.allTime.books, 3, 'but all three are books you have read');
  assert.equal(stats.readEarlier, 1);
  assert.deepEqual(stats.years.includes(2019), true);
  assert.equal((await api().get('/api/stats?year=2019').set(auth())).body.totals.books, 1);
});

test('later edits never turn an old book into one read today', async () => {
  const entry = (await api().get('/api/shelf?status=read').set(auth())).body.entries.find((e) => e.book.title === 'Long Ago');
  const ticked = await api().patch(`/api/shelf/${entry._id}`).set(auth()).send({ reread: true });
  assert.equal(ticked.body.entry.finishedAt, null);
  const pages = await api().patch(`/api/shelf/${entry._id}`).set(auth()).send({ totalPages: 250 });
  assert.equal(pages.body.entry.readEarlier, true);
  assert.equal(await completed(), 1);
});

test('moving a book from Want to Read can also be dated or marked as earlier', async () => {
  const want = (await api().post('/api/shelf').set(auth()).send({ book: book(4, 'Was On My List'), status: 'want' })).body.entry;
  const moved = await api().patch(`/api/shelf/${want._id}`).set(auth()).send({ status: 'read', finishedAt: null });
  assert.equal(moved.body.entry.readEarlier, true);
  assert.equal(await completed(), 1);

  const want2 = (await api().post('/api/shelf').set(auth()).send({ book: book(5, 'Dated Later'), status: 'want' })).body.entry;
  const dated = await api().patch(`/api/shelf/${want2._id}`).set(auth()).send({ status: 'read', finishedAt: '2021-12-24' });
  assert.equal(new Date(dated.body.entry.finishedAt).getFullYear(), 2021);
});

test('a finish date can be set or cleared on a book that is already read', async () => {
  const entry = (await api().get('/api/shelf?status=read').set(auth())).body.entries.find((e) => e.book.title === 'Fresh Read');
  const cleared = await api().patch(`/api/shelf/${entry._id}`).set(auth()).send({ finishedAt: null });
  assert.equal(cleared.body.entry.readEarlier, true);
  assert.equal(await completed(), 0);
  const back = await api().patch(`/api/shelf/${entry._id}`).set(auth()).send({ startedAt: null, finishedAt: `${thisYear}-01-02` });
  assert.equal(back.body.entry.readEarlier, false);
  assert.equal(await completed(), 1);
});

test('finish dates in the future are refused', async () => {
  const next = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  const res = await api().post('/api/shelf').set(auth()).send({ book: book(6, 'Time Travel'), status: 'read', finishedAt: next });
  assert.equal(res.status, 400);
});

test('backups keep earlier-read books undated', async () => {
  const backup = (await api().get('/api/backup').set(auth())).body;
  const old = backup.shelf.find((s) => s.olId === 'OL3W');
  assert.equal(old.finishedAt, null);
  const other = (await api().post('/api/auth/register').send({ username: 'erin', email: 'erin@example.com', password: 'password123' })).body.token;
  await api().post('/api/backup').set({ Authorization: `Bearer ${other}` }).send(backup);
  const restored = (await api().get('/api/shelf?status=read').set({ Authorization: `Bearer ${other}` })).body.entries.find((e) => e.book.olId === 'OL3W');
  assert.equal(restored.finishedAt, null);
  assert.equal(restored.readEarlier, true);
});
