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
    body: { type: String, required: [true, 'Write something first'], trim: true, maxlength: [10000, 'Entries are limited to 10,000 characters'] },
    page: { type: Number, default: null, min: 1, max: 20000 }, // where in the book it was written
  },
  { timestamps: true }, // createdAt is the entry's date
);

journalSchema.index({ user: 1, book: 1, createdAt: -1 });

export const MAX_ENTRIES_PER_BOOK = 300;
export default mongoose.model('JournalEntry', journalSchema);
