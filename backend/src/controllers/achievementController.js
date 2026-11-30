import UserBook from '../models/UserBook.js';
import Review from '../models/Review.js';
import CustomShelf from '../models/CustomShelf.js';
import ReadingChallenge from '../models/ReadingChallenge.js';
import Follow from '../models/Follow.js';

/*
 * Achievements are always computed from the reader's real data, so they stay
 * correct if books are moved or removed — nothing extra is stored.
 */
const DEFINITIONS = [
  { id: 'first-chapter', group: 'Reading', icon: 'book', title: 'First Chapter', description: 'Finish your first book', stat: 'read', target: 1 },
  { id: 'bookworm', group: 'Reading', icon: 'sprout', title: 'Bookworm', description: 'Finish 5 books', stat: 'read', target: 5 },
  { id: 'shelf-filler', group: 'Reading', icon: 'library', title: 'Shelf Filler', description: 'Finish 10 books', stat: 'read', target: 10 },
  { id: 'library-legend', group: 'Reading', icon: 'crown', title: 'Library Legend', description: 'Finish 25 books', stat: 'read', target: 25 },
  { id: 'half-century', group: 'Reading', icon: 'trophy', title: 'Half Century', description: 'Finish 50 books', stat: 'read', target: 50 },

  { id: 'page-turner', group: 'Pages', icon: 'file', title: 'Page Turner', description: 'Read 1,000 pages', stat: 'pages', target: 1000 },
  { id: 'marathon', group: 'Pages', icon: 'flame', title: 'Marathon Reader', description: 'Read 5,000 pages', stat: 'pages', target: 5000 },
  { id: 'ten-thousand', group: 'Pages', icon: 'mountain', title: 'Ten Thousand Pages', description: 'Read 10,000 pages', stat: 'pages', target: 10000 },
  { id: 'doorstopper', group: 'Pages', icon: 'weight', title: 'Doorstopper', description: 'Finish a book of 600 pages or more', stat: 'longBooks', target: 1 },

  { id: 'genre-explorer', group: 'Variety', icon: 'compass', title: 'Genre Explorer', description: 'Finish books from 5 different genres', stat: 'genres', target: 5 },
  { id: 'loyal-fan', group: 'Variety', icon: 'heart', title: 'Loyal Fan', description: 'Finish 3 books by the same author', stat: 'sameAuthor', target: 3 },

  { id: 'dreamer', group: 'Shelves', icon: 'bookmark', title: 'Daydreamer', description: 'Keep 10 books on Want to Read', stat: 'want', target: 10 },
  { id: 'curator', group: 'Shelves', icon: 'folder', title: 'Curator', description: 'Create your own shelf', stat: 'customShelves', target: 1 },
  { id: 'second-helping', group: 'Shelves', icon: 'repeat', title: 'Second Helping', description: 'Mark a book as a reread', stat: 'rereads', target: 1 },
  { id: 'letting-go', group: 'Shelves', icon: 'feather', title: 'Letting Go', description: 'Set a book aside as DNF — life’s too short', stat: 'dnf', target: 1 },

  { id: 'critic', group: 'Reviews & friends', icon: 'star', title: 'First Impressions', description: 'Rate your first book', stat: 'reviews', target: 1 },
  { id: 'storyteller', group: 'Reviews & friends', icon: 'pen', title: 'Thoughtful Reviewer', description: 'Write 5 reviews', stat: 'writtenReviews', target: 5 },
  { id: 'appreciated', group: 'Reviews & friends', icon: 'sparkles', title: 'Appreciated', description: 'Receive 3 appreciations on your reviews', stat: 'likes', target: 3 },
  { id: 'social', group: 'Reviews & friends', icon: 'users', title: 'Book Club', description: 'Follow 3 readers', stat: 'following', target: 3 },

  { id: 'goal-getter', group: 'Goals', icon: 'target', title: 'Goal Getter', description: 'Reach a yearly reading goal', stat: 'goalsReached', target: 1 },
];

async function statsFor(userId) {
  const [entries, reviews, customShelves, challenges, following] = await Promise.all([
    UserBook.find({ user: userId }).populate('book', 'pageCount genres authors'),
    Review.find({ user: userId }, 'body likes'),
    CustomShelf.countDocuments({ user: userId }),
    ReadingChallenge.find({ user: userId }),
    Follow.countDocuments({ follower: userId }),
  ]);
  const finished = entries.filter((e) => e.status === 'read');
  const pagesOf = (e) => e.totalPages || e.book?.pageCount || 0;
  const byAuthor = new Map();
  for (const e of finished) {
    const author = e.book?.authors?.[0];
    if (author) byAuthor.set(author, (byAuthor.get(author) || 0) + 1);
  }
  return {
    read: finished.length,
    // pages from finished books, plus the pages read so far in books still open or set aside
    pages: entries.reduce((sum, e) => sum + (e.status === 'read' ? pagesOf(e) : e.currentPage || 0), 0),
    longBooks: finished.filter((e) => pagesOf(e) >= 600).length,
    genres: new Set(finished.flatMap((e) => e.book?.genres || [])).size,
    sameAuthor: Math.max(0, ...byAuthor.values()),
    want: entries.filter((e) => e.status === 'want').length,
    dnf: entries.filter((e) => e.status === 'dnf').length,
    rereads: entries.filter((e) => e.reread).length,
    customShelves,
    reviews: reviews.length,
    writtenReviews: reviews.filter((r) => r.body?.trim()).length,
    likes: reviews.reduce((sum, r) => sum + r.likes.length, 0),
    following,
    goalsReached: challenges.filter((c) => finished.filter((e) => e.finishedAt?.getFullYear() === c.year).length >= c.target).length,
  };
}

export async function listAchievements(req, res) {
  const stats = await statsFor(req.user._id);
  const achievements = DEFINITIONS.map(({ stat, ...a }) => {
    const value = stats[stat] || 0;
    return { ...a, progress: Math.min(value, a.target), unlocked: value >= a.target };
  });
  res.json({ achievements, unlocked: achievements.filter((a) => a.unlocked).length, total: achievements.length });
}
