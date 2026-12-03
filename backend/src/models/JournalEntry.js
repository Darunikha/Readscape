import mongoose from 'mongoose';

/**
 * One dated entry in a reader's private journal for a book. Several per book, so
 * feelings can be written down at different points while reading. Only its
 * owner can ever see it.
 */
const journalSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    book: { type: mongoose.Schema.Types.ObjectId, ref: 'Book', required: true },
    body: { type: String, default: '', trim: true, maxlength: [10000, 'Entries are limited to 10,000 characters'] }, // may be empty when there are moods
    moods: { type: [String], default: [] }, // short tags such as "Cried" or "Slow start"
    page: { type: Number, default: null, min: 1, max: 20000 }, // where in the book it was written
  },
  { timestamps: true }, // createdAt is the entry's date
);

journalSchema.index({ user: 1, book: 1, createdAt: -1 });

export const MAX_ENTRIES_PER_BOOK = 300;
export const MAX_MOODS = 6;

/** Tidies a list of mood tags: short, no repeats, at most MAX_MOODS. */
export function cleanMoods(value) {
  const seen = new Set();
  const moods = [];
  for (const raw of Array.isArray(value) ? value : []) {
    if (typeof raw !== 'string') continue;
    const mood = raw.replace(/\s+/g, ' ').trim().slice(0, 30);
    if (mood && !seen.has(mood.toLowerCase())) { seen.add(mood.toLowerCase()); moods.push(mood); }
  }
  return moods.slice(0, MAX_MOODS);
}
export default mongoose.model('JournalEntry', journalSchema);
