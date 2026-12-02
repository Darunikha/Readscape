import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeStats } from '../src/controllers/statsController.js';

const book = (id, title, author, pages, genres = []) => ({ _id: id, olId: `OL${id}W`, title, authors: [author], pageCount: pages, genres });
const read = (b, finishedAt, extra = {}) => ({ status: 'read', book: b, finishedAt: new Date(finishedAt), ...extra });

const entries = [
  read(book(1, 'Alpha', 'Ann', 300, ['Fantasy', 'Romance']), '2026-01-10'),
  read(book(2, 'Beta', 'Ann', 500, ['Fantasy']), '2026-01-25'),
  read(book(3, 'Gamma', 'Bob', 200, ['Mystery']), '2026-03-02', { totalPages: 250 }),
  read(book(4, 'Old', 'Cy', 400, ['Mystery']), '2025-06-01'),
  { status: 'want', book: book(5, 'Later', 'Di', 100), finishedAt: null },
  { status: 'dnf', book: book(6, 'Quit', 'Ed', 100), finishedAt: null },
];
const ratings = new Map([['1', 5], ['2', 4], ['3', 3]]);

test('books and pages are counted by the month they were finished', () => {
  const s = computeStats(entries, ratings, 2026);
  assert.equal(s.totals.books, 3);
  assert.equal(s.totals.pages, 300 + 500 + 250); // a reader's own page count wins over the catalogue's
  assert.deepEqual(s.months.slice(0, 3).map((m) => m.books), [2, 0, 1]);
  assert.equal(s.months[0].pages, 800);
  assert.equal(s.busiestMonth, 0);
});

test('only finished books count, and only for their own year', () => {
  assert.equal(computeStats(entries, ratings, 2025).totals.books, 1);
  assert.equal(computeStats(entries, ratings, 2026).allTime.books, 4);
  assert.ok(computeStats(entries, ratings, 2026).years.includes(2025));
});

test('top genres and authors are ranked', () => {
  const s = computeStats(entries, ratings, 2026);
  assert.deepEqual(s.topGenres[0], { name: 'Fantasy', count: 2 });
  assert.deepEqual(s.topAuthors[0], { name: 'Ann', count: 2 });
});

test('ratings, longest book and favourites', () => {
  const s = computeStats(entries, ratings, 2026);
  assert.equal(s.totals.averageRating, 4);
  assert.equal(s.longest.title, 'Beta');
  assert.equal(s.shortest.title, 'Gamma');
  assert.deepEqual(s.favourites.map((b) => b.title), ['Alpha', 'Beta']);
});

test('books read earlier count in the all-time totals but in no year', () => {
  const withOld = [...entries, { status: 'read', book: book(7, 'Childhood favourite', 'Ann', 200, ['Fantasy']), finishedAt: null, createdAt: new Date('2026-02-14') }];
  const s = computeStats(withOld, ratings, 2026);
  assert.equal(s.totals.books, 3, 'not counted as read this year');
  assert.equal(s.months[1].books, 0, 'not placed in the month it was added');
  assert.equal(s.allTime.books, 5);
  assert.equal(s.readEarlier, 1);
});

test('a year with no books is empty, not an error', () => {
  const s = computeStats([], new Map(), 2026);
  assert.equal(s.totals.books, 0);
  assert.equal(s.totals.averageRating, null);
  assert.equal(s.longest, null);
  assert.equal(s.busiestMonth, null);
});
