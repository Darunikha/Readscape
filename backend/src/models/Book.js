import mongoose from 'mongoose';
import { BOOK_ID } from '../utils/bookIds.js';

/**
 * A single canonical record per Open Library work. Shelves, reviews and
 * activities all reference this, so book data is never duplicated per user.
 */
const bookSchema = new mongoose.Schema(
  {
    // Open Library work id ("OL…W"), or "gb_…" for books found via the Google backup.
    olId: { type: String, required: true, unique: true, match: BOOK_ID },
    title: { type: String, required: true, trim: true },
    authors: { type: [String], default: [] },
    coverId: { type: mongoose.Schema.Types.Mixed, default: null }, // Open Library cover number or Google image address
    description: { type: String, default: '' },
    subjects: { type: [String], default: [] },
    genres: { type: [String], default: [] },
    firstPublishYear: { type: Number, default: null },
    publishDate: { type: String, default: '' },
    pageCount: { type: Number, default: null, min: 0 },
    olRating: {
      average: { type: Number, default: null },
      count: { type: Number, default: 0 },
    },
    enrichedAt: { type: Date, default: null },

    // Main colour of the front cover, for the plain spine shown when there's no photo.
    coverColor: {
      hex: { type: String, default: '' },
      from: { type: String, default: '' }, // the coverId the colour was taken from
    },

    // The specific printed edition — spines differ between editions, so the
    // ISBN is the primary identifier for spine retrieval.
    edition: {
      isbn13: { type: String, default: '' },
      isbn10: { type: String, default: '' },
      publisher: { type: String, default: '' },
      publishDate: { type: String, default: '' },
      year: { type: Number, default: null },
      olEditionKey: { type: String, default: '' },
      coverId: { type: Number, default: null },
      source: { type: String, default: '' }, // 'openlibrary' | 'googlebooks' | 'manual'
      resolvedAt: { type: Date, default: null },
    },

    // A photograph of the real physical spine (never generated artwork).
    spine: {
      status: { type: String, enum: ['queued', 'searching', 'found', 'angled', 'unavailable', 'error'], default: undefined },
      imageUrl: { type: String, default: '' },
      thumbnailUrl: { type: String, default: '' },
      sourcePage: { type: String, default: '' },
      sourceName: { type: String, default: '' },
      provider: { type: String, default: '' }, // 'serpapi' | 'openverse' | 'manual'
      license: { type: String, default: '' },
      creator: { type: String, default: '' },
      width: { type: Number, default: null },
      height: { type: Number, default: null },
      box: { type: [Number], default: undefined }, // [ymin, xmin, ymax, xmax] in 0–1000
      view: { type: String, default: '' }, // 'spine' | 'angled'
      // For a spine photographed at a slant: its four corners [x,y ×4] in 0–1000, clockwise from
      // top-left. The shelf flattens that shape into a straight spine.
      corners: { type: [Number], default: undefined },
      confidence: { type: Number, default: null },
      verifiedBy: { type: String, default: '' }, // 'gemini' | 'user'
      checkedAt: { type: Date, default: null },
      error: { type: String, default: '' },
      rejected: { type: [String], default: [] }, // image URLs marked wrong — never re-used
      cropChecked: { type: Boolean, default: false }, // the displayed crop passed the "clean single spine" check
      queriesDone: { type: Number, default: 0 }, // web searches already spent on this book
      searchLevel: { type: Number, default: 0 }, // version of the search strategy last used
    },
  },
  { timestamps: true },
);

bookSchema.index({ title: 'text', authors: 'text' });

export const BOOK_CARD_FIELDS = 'olId title authors coverId genres firstPublishYear pageCount edition spine coverColor';

export default mongoose.model('Book', bookSchema);
