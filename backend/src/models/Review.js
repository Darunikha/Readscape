import mongoose from 'mongoose';

const reviewSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    book: { type: mongoose.Schema.Types.ObjectId, ref: 'Book', required: true },
    rating: {
      type: Number,
      required: [true, 'Please choose a rating'],
      min: [0.5, 'Rating must be between half a star and 5 stars'],
      max: [5, 'Rating must be between half a star and 5 stars'],
      validate: { validator: (v) => Number.isInteger(v * 2), message: 'Ratings go up in half stars' },
    },
    body: { type: String, trim: true, maxlength: [5000, 'Reviews are limited to 5000 characters'], default: '' },
    spoiler: { type: Boolean, default: false },
    likes: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }], default: [] },
  },
  { timestamps: true },
);

reviewSchema.index({ user: 1, book: 1 }, { unique: true });
reviewSchema.index({ book: 1, createdAt: -1 });
reviewSchema.index({ createdAt: -1 });

export default mongoose.model('Review', reviewSchema);
