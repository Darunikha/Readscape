/*
 * The main colour of each book's front cover. Books without a spine photo are
 * shown on the shelf as a plain spine in this colour.
 */
import { Jimp, intToRGBA } from 'jimp';
import Book from '../models/Book.js';
import { fetchImage } from './spineVerifier.js';

const RETRY_AFTER_MS = 10 * 60 * 1000; // cover hosts are sometimes slow or down
const AT_ONCE = 3;

const queue = [];
const queued = new Set();
const failedAt = new Map();
let running = 0;

/**
 * Most common colour in an image. Similar shades are grouped together, and the
 * plain white backdrop some catalogue pictures have around the book is ignored.
 */
export function dominantColor(image) {
  const small = image.clone().resize({ w: 48, h: 72 });
  const groups = new Map();
  const whites = { count: 0, r: 0, g: 0, b: 0 };
  for (let y = 0; y < small.height; y += 1) {
    for (let x = 0; x < small.width; x += 1) {
      const { r, g, b, a } = intToRGBA(small.getPixelColor(x, y));
      if (a < 128) continue;
      let group = whites;
      if (Math.min(r, g, b) < 240) {
        const key = `${r >> 5},${g >> 5},${b >> 5}`;
        if (!groups.has(key)) groups.set(key, { count: 0, r: 0, g: 0, b: 0 });
        group = groups.get(key);
      }
      group.count += 1; group.r += r; group.g += g; group.b += b;
    }
  }
  const top = [...groups.values()].sort((a, b) => b.count - a.count)[0];
  // A mostly white cover really is white; a white backdrop around a book is not.
  const total = small.width * small.height;
  const pick = !top || whites.count > total * 0.7 ? whites : top;
  if (!pick.count) return '';
  return `#${[pick.r, pick.g, pick.b].map((n) => Math.round(n / pick.count).toString(16).padStart(2, '0')).join('')}`;
}

const coverAddress = (id) => (typeof id === 'string' ? id : `https://covers.openlibrary.org/b/id/${id}-M.jpg?default=false`);
const isDone = (book) => book.coverColor?.from === String(book.coverId);

async function work(book) {
  try {
    const { buf } = await fetchImage(coverAddress(book.coverId));
    const hex = dominantColor(await Jimp.read(buf));
    if (hex) await Book.updateOne({ _id: book._id }, { $set: { coverColor: { hex, from: String(book.coverId) } } });
  } catch {
    failedAt.set(String(book._id), Date.now());
  }
}

function run() {
  while (running < AT_ONCE && queue.length) {
    const book = queue.shift();
    running += 1;
    work(book).finally(() => {
      running -= 1;
      queued.delete(String(book._id));
      run();
    });
  }
}

/** Works out, in the background, any cover colours that are still missing. */
export function requestCoverColors(books) {
  if (process.env.NODE_ENV === 'test') return;
  for (const book of books) {
    const id = String(book?._id);
    if (!book?.coverId || isDone(book) || queued.has(id) || Date.now() - (failedAt.get(id) || 0) < RETRY_AFTER_MS) continue;
    queued.add(id);
    queue.push({ _id: book._id, coverId: book.coverId });
  }
  run();
}
