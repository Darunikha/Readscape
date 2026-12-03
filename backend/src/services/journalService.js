import BookNote from '../models/BookNote.js';
import JournalEntry from '../models/JournalEntry.js';

/**
 * Each book used to have a single note. Any such note becomes the first journal
 * entry, keeping the day it was last written. Safe to call as often as you like.
 */
export async function moveOldNotes(userId, bookId) {
  const filter = bookId ? { user: userId, book: bookId } : { user: userId };
  for (;;) {
    // Taking the note out first means two requests at once can't both copy it.
    const note = await BookNote.findOneAndDelete(filter).lean();
    if (!note) return;
    try {
      const when = note.updatedAt || note.createdAt || new Date();
      await new JournalEntry({ user: note.user, book: note.book, body: note.body, createdAt: when, updatedAt: when }).save({ timestamps: false });
    } catch (err) {
      await BookNote.create(note); // never lose what was written
      throw err;
    }
  }
}
