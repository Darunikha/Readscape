import Activity from '../models/Activity.js';
import { BOOK_CARD_FIELDS } from '../models/Book.js';

const COALESCE_PROGRESS_MS = 6 * 60 * 60 * 1000;
// The same event (e.g. "set aside this book") repeated within this window counts once.
// Further apart, it is genuinely new — such as finishing a reread months later.
const REPEAT_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

export async function logActivity({ user, type, book = null, targetUser = null, data = {} }) {
  try {
    const window = type === 'progress' ? COALESCE_PROGRESS_MS : REPEAT_WINDOW_MS;
    const same = { user, type, book, targetUser, updatedAt: { $gte: new Date(Date.now() - window) } };
    if (type === 'goal') same['data.year'] = data.year;
    const recent = await Activity.findOne(same).sort({ updatedAt: -1 });
    if (recent) {
      // Refresh the existing entry (it moves back to the top) instead of adding another.
      recent.data = data;
      recent.markModified('data');
      recent.updatedAt = new Date();
      await recent.save();
      return recent;
    }
    return await Activity.create({ user, type, book, targetUser, data });
  } catch (err) {
    console.error('[activity] failed to log', err.message);
    return null;
  }
}

export function populateActivity(query) {
  return query
    .populate('user', 'username displayName avatar')
    .populate('targetUser', 'username displayName avatar')
    .populate('book', BOOK_CARD_FIELDS);
}

const idOf = (ref) => String(ref?._id || ref || '');
const eventKey = (a) => [idOf(a.user), a.type, idOf(a.book), idOf(a.targetUser), a.type === 'goal' ? a.data?.year : ''].join('|');

/** Newest-first activities with repeats of the same event removed. */
export async function recentActivity(filter, limit) {
  const found = await populateActivity(Activity.find(filter).sort({ updatedAt: -1 }).limit(limit * 6));
  const shownAt = new Map();
  return found.filter((a) => {
    const key = eventKey(a);
    const newer = shownAt.get(key);
    if (newer !== undefined && newer - a.updatedAt.getTime() < REPEAT_WINDOW_MS) return false;
    shownAt.set(key, a.updatedAt.getTime());
    return true;
  }).slice(0, limit);
}
