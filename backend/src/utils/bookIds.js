/*
 * A book is identified either by its Open Library work id ("OL123W") or, when
 * it was found through the Google Books backup, by "gb_<volume id>".
 */
export const BOOK_ID = /^(OL\d+W|gb_[A-Za-z0-9_-]{4,40})$/;
export const isBookId = (id) => BOOK_ID.test(String(id || ''));
export const isGoogleId = (id) => String(id || '').startsWith('gb_');

/** Covers are an Open Library cover number, or an https Google Books image address. */
export const isGoogleCover = (v) => typeof v === 'string' && /^https:\/\/books\.google(usercontent)?\.com\/\S+$/.test(v);
export const validCover = (v) => ((Number.isInteger(v) && v > 0) || isGoogleCover(v) ? v : null);
