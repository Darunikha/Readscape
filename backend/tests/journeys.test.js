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
const BOOK2 = { olId: 'OL27448W', title: 'The Lord of the Rings', authors: ['J.R.R. Tolkien'], pageCount: 1200 };

let alice;
let bob;
const auth = (t) => ({ Authorization: `Bearer ${t}` });

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('readscape-test'));
});

after(async () => {
  globalThis.fetch = realFetch;
  await mongoose.disconnect();
  await mongo.stop();
});

test('sign up, log in and fetch the current user', async () => {
  const reg = await api().post('/api/auth/register').send({ username: 'Alice', email: 'alice@example.com', password: 'password123', displayName: 'Alice' });
  assert.equal(reg.status, 201);
  assert.ok(reg.body.token);
  assert.equal(reg.body.user.username, 'alice');
  assert.equal(reg.body.user.password, undefined, 'password hash must never be returned');

  const dup = await api().post('/api/auth/register').send({ username: 'alice', email: 'other@example.com', password: 'password123' });
  assert.equal(dup.status, 409);

  const short = await api().post('/api/auth/register').send({ username: 'carol', email: 'c@example.com', password: 'short' });
  assert.equal(short.status, 400);

  const bad = await api().post('/api/auth/login').send({ identifier: 'alice', password: 'wrongpass' });
  assert.equal(bad.status, 401);

  const login = await api().post('/api/auth/login').send({ identifier: 'alice@example.com', password: 'password123' });
  assert.equal(login.status, 200);
  alice = login.body.token;

  const me = await api().get('/api/auth/me').set(auth(alice));
  assert.equal(me.body.user.username, 'alice');

  const noAuth = await api().get('/api/shelf');
  assert.equal(noAuth.status, 401);

  const b = await api().post('/api/auth/register').send({ username: 'bob', email: 'bob@example.com', password: 'password123' });
  bob = b.body.token;
});

test('adding to shelves moves books and prevents duplicates', async () => {
  const add = await api().post('/api/shelf').set(auth(alice)).send({ book: BOOK, status: 'want' });
  assert.equal(add.status, 201);
  assert.equal(add.body.entry.status, 'want');

  const again = await api().post('/api/shelf').set(auth(alice)).send({ book: BOOK, status: 'want' });
  assert.equal(again.status, 200);
  assert.equal(again.body.unchanged, true);

  const move = await api().post('/api/shelf').set(auth(alice)).send({ book: BOOK, status: 'reading' });
  assert.equal(move.status, 200);
  assert.equal(move.body.entry.status, 'reading');
  assert.ok(move.body.entry.startedAt, 'start date set automatically');

  const all = await api().get('/api/shelf?status=all').set(auth(alice));
  assert.equal(all.body.entries.length, 1, 'only one entry per book');

  const bobShelf = await api().get('/api/shelf').set(auth(bob));
  assert.equal(bobShelf.body.entries.length, 0, 'shelves are per-user');
});

test('reading progress, finishing a book and the reading challenge', async () => {
  const goal = await api().put('/api/challenge').set(auth(alice)).send({ target: 25 });
  assert.equal(goal.body.challenge.target, 25);
  assert.equal(goal.body.challenge.completed, 0);

  const { body } = await api().get('/api/shelf?status=reading').set(auth(alice));
  const id = body.entries[0]._id;

  const prog = await api().patch(`/api/shelf/${id}`).set(auth(alice)).send({ currentPage: 48 });
  assert.equal(prog.status, 200);
  assert.equal(prog.body.entry.progress, 50);

  const tooFar = await api().patch(`/api/shelf/${id}`).set(auth(alice)).send({ currentPage: 500 });
  assert.equal(tooFar.status, 400);

  const badDates = await api().patch(`/api/shelf/${id}`).set(auth(alice)).send({ startedAt: '2026-03-10', finishedAt: '2026-03-01' });
  assert.equal(badDates.status, 400);

  const done = await api().patch(`/api/shelf/${id}`).set(auth(alice)).send({ status: 'read' });
  assert.equal(done.body.entry.status, 'read');
  assert.equal(done.body.entry.progress, 100);
  assert.ok(done.body.entry.finishedAt, 'completion date recorded');

  const challenge = await api().get('/api/challenge').set(auth(alice));
  assert.equal(challenge.body.challenge.completed, 1);
  assert.equal(challenge.body.challenge.remaining, 24);

  const summary = await api().get('/api/shelf/summary').set(auth(alice));
  assert.deepEqual(summary.body.counts, { reading: 0, read: 1, want: 0, dnf: 0 });
  assert.ok(summary.body.recentActivity.some((a) => a.type === 'finished'));
});

test('reviews: create, edit, like, list and delete', async () => {
  const bad = await api().put(`/api/reviews/book/${BOOK.olId}`).set(auth(alice)).send({ rating: 7 });
  assert.equal(bad.status, 400);

  const create = await api().put(`/api/reviews/book/${BOOK.olId}`).set(auth(alice)).send({ rating: 4, body: 'Clever and cosy.' });
  assert.equal(create.status, 201);
  const reviewId = create.body.review._id;

  const edit = await api().put(`/api/reviews/book/${BOOK.olId}`).set(auth(alice)).send({ rating: 5, body: 'Even better on reflection.' });
  assert.equal(edit.status, 200);
  assert.equal(edit.body.review._id, reviewId, 'editing keeps a single review');

  const ownLike = await api().post(`/api/reviews/${reviewId}/like`).set(auth(alice));
  assert.equal(ownLike.status, 400);
  const like = await api().post(`/api/reviews/${reviewId}/like`).set(auth(bob));
  assert.equal(like.body.likesCount, 1);

  const list = await api().get(`/api/reviews/book/${BOOK.olId}`).set(auth(bob));
  assert.equal(list.body.reviews.length, 1);
  assert.equal(list.body.reviews[0].likedByMe, true);
  assert.equal(list.body.reviews[0].rating, 5);

  const shelf = await api().get('/api/shelf?status=read&sort=rating').set(auth(alice));
  assert.equal(shelf.body.entries[0].myRating, 5);

  const forbidden = await api().delete(`/api/reviews/${reviewId}`).set(auth(bob));
  assert.equal(forbidden.status, 403);
  const del = await api().delete(`/api/reviews/${reviewId}`).set(auth(alice));
  assert.equal(del.status, 200);
});

test('custom shelves: create, add, dedupe, rename, delete', async () => {
  const create = await api().post('/api/custom-shelves').set(auth(alice)).send({ name: 'Cosy Reads' });
  assert.equal(create.status, 201);
  const id = create.body.shelf._id;

  const dupName = await api().post('/api/custom-shelves').set(auth(alice)).send({ name: 'cosy reads' });
  assert.equal(dupName.status, 409);

  await api().post(`/api/custom-shelves/${id}/books`).set(auth(alice)).send({ book: BOOK2 });
  const again = await api().post(`/api/custom-shelves/${id}/books`).set(auth(alice)).send({ book: BOOK2 });
  assert.equal(again.body.added, false);

  const books = await api().get(`/api/custom-shelves/${id}/books`).set(auth(alice));
  assert.equal(books.body.entries.length, 1);

  const rename = await api().patch(`/api/custom-shelves/${id}`).set(auth(alice)).send({ name: 'Winter Comfort' });
  assert.equal(rename.body.shelf.name, 'Winter Comfort');

  const bobTry = await api().delete(`/api/custom-shelves/${id}`).set(auth(bob));
  assert.equal(bobTry.status, 404);

  const del = await api().delete(`/api/custom-shelves/${id}`).set(auth(alice));
  assert.equal(del.status, 200);
});

test('community: follow, view public shelves and feed', async () => {
  const follow = await api().post('/api/users/alice/follow').set(auth(bob));
  assert.equal(follow.body.following, true);
  const twice = await api().post('/api/users/alice/follow').set(auth(bob));
  assert.equal(twice.body.followers, 1);

  const profile = await api().get('/api/users/alice').set(auth(bob));
  assert.equal(profile.body.user.isFollowing, true);
  assert.equal(profile.body.stats.read, 1);
  assert.equal(profile.body.user.email, undefined, 'email is private');

  const shelf = await api().get('/api/users/alice/shelf').set(auth(bob));
  assert.equal(shelf.body.entries.length, 1);

  const feed = await api().get('/api/activity/feed').set(auth(bob));
  assert.ok(feed.body.activities.length > 0);

  await api().patch('/api/users/me').set(auth(alice)).send({ isPublic: false, bio: 'Tea & books', favouriteGenres: ['Fantasy', 'Nope'] });
  const priv = await api().get('/api/users/alice/shelf').set(auth(bob));
  assert.equal(priv.status, 403);
  const me = await api().get('/api/auth/me').set(auth(alice));
  assert.deepEqual(me.body.user.favouriteGenres, ['Fantasy']);

  const unfollow = await api().delete('/api/users/alice/follow').set(auth(bob));
  assert.equal(unfollow.body.following, false);
});

test('removing a book from the shelf', async () => {
  const { body } = await api().get('/api/shelf').set(auth(alice));
  const del = await api().delete(`/api/shelf/${body.entries[0]._id}`).set(auth(alice));
  assert.equal(del.status, 200);
  const after = await api().get('/api/shelf').set(auth(alice));
  assert.equal(after.body.entries.length, 0);
});

test('DNF shelf: keeps the page you stopped at and never counts towards the goal', async () => {
  const add = await api().post('/api/shelf').set(auth(alice)).send({ book: BOOK2, status: 'reading' });
  assert.equal(add.status, 201);
  const id = add.body.entry._id;
  await api().patch(`/api/shelf/${id}`).set(auth(alice)).send({ currentPage: 300 });

  const before = await api().get('/api/challenge').set(auth(alice));

  const dnf = await api().patch(`/api/shelf/${id}`).set(auth(alice)).send({ status: 'dnf' });
  assert.equal(dnf.status, 200);
  assert.equal(dnf.body.entry.status, 'dnf');
  assert.equal(dnf.body.entry.currentPage, 300, 'remembers where you stopped');
  assert.equal(dnf.body.entry.finishedAt, null, 'a DNF has no finish date');

  const after = await api().get('/api/challenge').set(auth(alice));
  assert.equal(after.body.challenge.completed, before.body.challenge.completed, 'DNF does not count as finished');

  const shelf = await api().get('/api/shelf?status=dnf').set(auth(alice));
  assert.equal(shelf.body.entries.length, 1);
  const summary = await api().get('/api/shelf/summary').set(auth(alice));
  assert.equal(summary.body.counts.dnf, 1);
  assert.ok(summary.body.recentActivity.some((a) => a.type === 'dnf'));

  const back = await api().patch(`/api/shelf/${id}`).set(auth(alice)).send({ status: 'reading' });
  assert.equal(back.body.entry.status, 'reading', 'can be picked up again');
  await api().delete(`/api/shelf/${id}`).set(auth(alice));
});

test('reread tick box: saved per reader and kept when the shelf changes', async () => {
  const add = await api().post('/api/shelf').set(auth(alice)).send({ book: BOOK2, status: 'read' });
  const id = add.body.entry._id;
  assert.equal(add.body.entry.reread, false);

  const bad = await api().patch(`/api/shelf/${id}`).set(auth(alice)).send({ reread: 'yes' });
  assert.equal(bad.status, 400);

  const ticked = await api().patch(`/api/shelf/${id}`).set(auth(alice)).send({ reread: true });
  assert.equal(ticked.body.entry.reread, true);
  const index = await api().get('/api/shelf/index').set(auth(alice));
  assert.equal(index.body.entries.find((e) => e.olId === BOOK2.olId).reread, true);

  const moved = await api().patch(`/api/shelf/${id}`).set(auth(alice)).send({ status: 'reading' });
  assert.equal(moved.body.entry.reread, true, 'tick survives a shelf change');

  const other = await api().patch(`/api/shelf/${id}`).set(auth(bob)).send({ reread: false });
  assert.equal(other.status, 404, "another reader can't change it");

  const unticked = await api().patch(`/api/shelf/${id}`).set(auth(alice)).send({ reread: false });
  assert.equal(unticked.body.entry.reread, false);
  await api().delete(`/api/shelf/${id}`).set(auth(alice));
});

test('achievements unlock from real reading data and need a login', async () => {
  const anon = await api().get('/api/achievements');
  assert.equal(anon.status, 401);

  const get = async () => Object.fromEntries((await api().get('/api/achievements').set(auth(bob))).body.achievements.map((a) => [a.id, a]));
  const before = await get();
  assert.equal(before['first-chapter'].unlocked, false);
  assert.equal(before['goal-getter'].unlocked, false);

  await api().put('/api/challenge').set(auth(bob)).send({ target: 1 });
  const add = await api().post('/api/shelf').set(auth(bob)).send({ book: BOOK2, status: 'read' });
  const after = await get();
  assert.equal(after['first-chapter'].unlocked, true);
  assert.equal(after['goal-getter'].unlocked, true);
  assert.equal(after['page-turner'].unlocked, true, '1,200-page book');
  assert.equal(after['doorstopper'].unlocked, true);
  assert.equal(after['bookworm'].progress, 1);

  await api().delete(`/api/shelf/${add.body.entry._id}`).set(auth(bob));
  assert.equal((await get())['first-chapter'].unlocked, false, 'recalculated after removal');
});

test('backup: export without secrets, restore into a new account, safe to repeat', async () => {
  await api().post('/api/shelf').set(auth(alice)).send({ book: BOOK, status: 'read' });
  await api().put(`/api/reviews/book/${BOOK.olId}`).set(auth(alice)).send({ rating: 4, body: 'Kept safe.' });
  const shelf = await api().post('/api/custom-shelves').set(auth(alice)).send({ name: 'Keepers' });
  await api().post(`/api/custom-shelves/${shelf.body.shelf._id}/books`).set(auth(alice)).send({ book: BOOK2 });

  assert.equal((await api().get('/api/backup')).status, 401);
  const backup = (await api().get('/api/backup').set(auth(alice))).body;
  assert.equal(backup.app, 'readscape');
  assert.ok(!JSON.stringify(backup).includes('password'), 'no password data');
  assert.ok(!JSON.stringify(backup).includes('alice@example.com'), 'no email');

  const fresh = (await api().post('/api/auth/register').send({ username: 'restored', email: 'r@example.com', password: 'password123' })).body.token;
  for (let i = 0; i < 2; i += 1) {
    const res = await api().post('/api/backup').set(auth(fresh)).send(backup);
    assert.equal(res.status, 200);
    assert.equal(res.body.restored.shelf, backup.shelf.length);
  }
  const copy = (await api().get('/api/backup').set(auth(fresh))).body;
  assert.deepEqual(copy.shelf, backup.shelf, 'shelves and original dates match, with no duplicates');
  assert.deepEqual(copy.reviews, backup.reviews);
  assert.deepEqual(copy.customShelves, backup.customShelves);
  assert.deepEqual(copy.challenges, backup.challenges);

  assert.equal((await api().post('/api/backup').set(auth(fresh)).send({ hello: 'world' })).status, 400);
});

test('recent activity never repeats the same event', async () => {
  const { default: Activity } = await import('../src/models/Activity.js');
  const reg = await api().post('/api/auth/register').send({ username: 'repeater', email: 'rep@example.com', password: 'password123' });
  const token = reg.body.token;
  for (let i = 0; i < 3; i += 1) {
    const add = await api().post('/api/shelf').set(auth(token)).send({ book: BOOK, status: 'dnf' });
    await api().delete(`/api/shelf/${add.body.entry._id}`).set(auth(token));
  }
  const summary = async () => (await api().get('/api/shelf/summary').set(auth(token))).body.recentActivity;
  assert.equal((await summary()).filter((a) => a.type === 'dnf').length, 1);
  assert.equal(await Activity.countDocuments({ user: reg.body.user._id, type: 'dnf' }), 1, 'not even stored twice');

  // duplicates saved before this fix are hidden too
  const one = await Activity.findOne({ user: reg.body.user._id, type: 'dnf' }).lean();
  const { _id, ...copy } = one;
  await Activity.collection.insertOne({ ...copy });
  assert.equal((await summary()).filter((a) => a.type === 'dnf').length, 1);

  // but the same thing months apart (a reread) still shows both times
  await Activity.collection.insertOne({ ...copy, createdAt: new Date('2025-01-01'), updatedAt: new Date('2025-01-01') });
  const all = (await api().get('/api/activity/me?limit=20').set(auth(token))).body.activities;
  assert.equal(all.filter((a) => a.type === 'dnf').length, 2);
});
