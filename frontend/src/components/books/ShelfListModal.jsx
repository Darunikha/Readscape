import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Repeat, Search, Trash2 } from 'lucide-react';
import Modal from '../ui/Modal';
import BookCover from './BookCover';
import { useRemoveBook } from './useRemoveBook';
import { useShelf } from '../../context/ShelfContext';
import { ProgressBar, StarRating } from '../ui';
import { authorLine, formatDate, pluralize } from '../../lib/utils';

/** Every book on one shelf, as a scrollable list (opened from the shelf's label). */
export default function ShelfListModal({ open, onClose, title, entries = [] }) {
  const { entries: shelved, customShelves, toggleCustom } = useShelf();
  const removeBook = useRemoveBook();
  const [q, setQ] = useState('');

  useEffect(() => { if (open) setQ(''); }, [open]);

  const query = q.trim().toLowerCase();
  const list = query
    ? entries.filter((e) => e.book.title.toLowerCase().includes(query) || e.book.authors?.some((a) => a.toLowerCase().includes(query)))
    : entries;

  return (
    <Modal open={open} onClose={onClose} title={title} size="lg">
      <p className="-mt-2 mb-3 text-sm text-cocoa-500">{pluralize(entries.length, 'book')} on this shelf</p>

      {entries.length > 6 && (
        <div className="relative mb-2">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-cocoa-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a book on this shelf" aria-label="Find a book on this shelf" className="input rounded-full py-2 pl-10 text-sm" />
        </div>
      )}

      {entries.length === 0 ? (
        <p className="py-10 text-center text-cocoa-400">No books on this shelf yet.</p>
      ) : list.length === 0 ? (
        <p className="py-10 text-center text-cocoa-400">No books match “{q}”.</p>
      ) : (
        <ol className="-mx-2 max-h-[56vh] divide-y divide-cocoa/8 overflow-y-auto px-2">
          {list.map((e, i) => {
            const { book } = e;
            const collection = e.collectionId ? customShelves.find((s) => s._id === e.collectionId) : null;
            return (
              <li key={book._id || book.olId} className="flex items-center gap-3.5 py-2.5">
                <span className="w-5 shrink-0 text-right text-[12px] text-cocoa-400">{i + 1}</span>
                <Link to={`/book/${book.olId}`} onClick={onClose} tabIndex={-1} className="shrink-0">
                  <BookCover book={book} size="S" className="w-10" rounded="rounded-sm" />
                </Link>
                <div className="min-w-0 flex-1">
                  <Link to={`/book/${book.olId}`} onClick={onClose} className="line-clamp-2 font-serif text-[17px] leading-snug font-semibold hover:underline">{book.title}</Link>
                  <p className="truncate text-[13px] text-cocoa-500">{authorLine(book.authors)}</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[12px] text-cocoa-400">
                    {e.status === 'reading' && <span className="flex w-36 items-center gap-2"><ProgressBar value={e.progress} size="sm" />{e.progress}%</span>}
                    {e.status === 'read' && (e.finishedAt ? <span>Finished {formatDate(e.finishedAt)}</span> : <span>Read earlier</span>)}
                    {e.status === 'dnf' && e.currentPage > 0 && <span>Stopped at page {e.currentPage}</span>}
                    {e.myRating ? <StarRating value={e.myRating} size="sm" /> : null}
                    {shelved[book.olId]?.reread && <span className="inline-flex items-center gap-1 text-silver-700"><Repeat className="size-3" /> Reread</span>}
                  </div>
                </div>
                {(collection || shelved[book.olId]) && (
                  <button
                    type="button"
                    className="icon-btn size-8 shrink-0"
                    onClick={() => (collection ? toggleCustom(collection, book) : removeBook(book))}
                    aria-label={`Remove ${book.title} from ${collection ? 'this shelf' : 'your bookshelf'}`}
                    title={collection ? 'Remove from this shelf' : 'Remove from shelf'}
                  >
                    <Trash2 className="size-4" />
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </Modal>
  );
}
