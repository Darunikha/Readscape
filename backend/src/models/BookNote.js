import mongoose from 'mongoose';

/** A reader's private notes on a book. One per (user, book); never shown to anyone else. */
const bookNoteSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    book: { type: mongoose.Schema.Types.ObjectId, ref: 'Book', required: true },
    body: { type: String, required: true, trim: true, maxlength: [10000, 'Notes are limited to 10,000 characters'] },
  },
  { timestamps: true },
);

bookNoteSchema.index({ user: 1, book: 1 }, { unique: true });

export default mongoose.model('BookNote', bookNoteSchema);
