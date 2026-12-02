import mongoose from 'mongoose';

/** A passage a reader saved from a book. Private: only its owner can ever see it. */
const quoteSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    book: { type: mongoose.Schema.Types.ObjectId, ref: 'Book', required: true },
    text: { type: String, required: [true, 'Write the quote first'], trim: true, maxlength: [1500, 'Quotes are limited to 1500 characters'] },
    page: { type: Number, default: null, min: [1, 'Page numbers start at 1'], max: 20000, validate: { validator: (v) => v == null || Number.isInteger(v), message: 'Page must be a whole number' } },
  },
  { timestamps: true },
);

quoteSchema.index({ user: 1, book: 1, createdAt: 1 });
quoteSchema.index({ user: 1, createdAt: -1 });

export const MAX_QUOTES_PER_BOOK = 100;
export default mongoose.model('Quote', quoteSchema);
