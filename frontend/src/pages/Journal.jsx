import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Lock, Search, X } from 'lucide-react';
import { useApi } from '../lib/useApi';
import { authorLine, cn, pluralize } from '../lib/utils';
import BookCover from '../components/books/BookCover';
import { MoodTags } from '../components/books/MoodPicker';
import { EmptyState, ErrorState, Skeleton } from '../components/ui';
import { Sparkle, Sprig } from '../components/decor/Decor';

const monthOf = (iso) => new Date(iso).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
const dayOf = (iso) => new Date(iso).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

function Entry({ entry }) {
  const [open, setOpen] = useState(false);
  const long = entry.body.length > 400 || entry.body.split('\n').length > 6;
  const to = `/book/${entry.book.olId}#notes`;
  return (
    <article className="card flex gap-4 p-4 sm:gap-5 sm:p-5">
      <Link to={to} className="shrink-0" aria-label={`Open ${entry.book.title}`}>
        <BookCover book={entry.book} size="S" className="w-14 transition hover:-translate-y-0.5 sm:w-16" />
      </Link>
      <div className="min-w-0 flex-1">
        <p className="text-[12px] font-semibold tracking-wide text-silver-700 uppercase">
          <time dateTime={entry.createdAt}>{dayOf(entry.createdAt)}</time>{entry.page ? ` · page ${entry.page}` : ''}
        </p>
        <Link to={to} className="mt-0.5 block font-serif text-[20px] leading-snug font-semibold hover:underline">{entry.book.title}</Link>
        <p className="truncate text-[12.5px] text-cocoa-400">{authorLine(entry.book.authors)}</p>
        <MoodTags moods={entry.moods} className="mt-2" />
        {entry.body && <p className={cn('mt-2 leading-relaxed break-words whitespace-pre-line text-cocoa-800', long && !open && 'line-clamp-6')}>{entry.body}</p>}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          {long ? <button type="button" className="text-sm font-medium text-silver-700 hover:underline" onClick={() => setOpen(!open)}>{open ? 'Show less' : 'Read more'}</button> : <span />}
          <Link to={to} className="inline-flex items-center gap-1 text-[12.5px] text-cocoa-400 hover:text-cocoa">Open in book <ArrowRight className="size-3.5" /></Link>
        </div>
      </div>
    </article>
  );
}

/** Every journal entry across every book, newest first. Only ever shown to its writer. */
export default function Journal() {
  const { data, error, reload } = useApi('/journal');
  const [mood, setMood] = useState('');
  const [bookId, setBookId] = useState('');
  const [q, setQ] = useState('');
  const entries = data?.entries || [];

  const { moods, books } = useMemo(() => {
    const m = new Map();
    const b = new Map();
    for (const e of data?.entries || []) {
      for (const name of e.moods) m.set(name, (m.get(name) || 0) + 1);
      b.set(e.book.olId, e.book.title);
    }
    return {
      moods: [...m.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])),
      books: [...b.entries()].sort((x, y) => x[1].localeCompare(y[1])),
    };
  }, [data]);

  const query = q.trim().toLowerCase();
  const shown = entries.filter((e) => (!mood || e.moods.includes(mood))
    && (!bookId || e.book.olId === bookId)
    && (!query || `${e.body} ${e.moods.join(' ')} ${e.book.title} ${e.book.authors.join(' ')}`.toLowerCase().includes(query)));
  const filtered = Boolean(mood || bookId || query);
  const clear = () => { setMood(''); setBookId(''); setQ(''); };

  const months = [];
  for (const e of shown) {
    const name = monthOf(e.createdAt);
    if (months.at(-1)?.name !== name) months.push({ name, entries: [] });
    months.at(-1).entries.push(e);
  }

  return (
    <div className="space-y-8">
      <header className="relative overflow-hidden rounded-3xl border border-cocoa/10 bg-oat-50 px-6 py-8 shadow-soft sm:px-10">
        <Sprig className="absolute right-4 bottom-0 hidden h-36 w-28 opacity-90 sm:block" />
        <Sparkle className="absolute top-8 right-40 hidden size-3 sm:block" />
        <p className="eyebrow">Just for you</p>
        <h1 className="mt-1 text-[40px] leading-none sm:text-[46px]">My journal</h1>
        <p className="mt-2 max-w-md text-cocoa-500">
          {data && entries.length > 0
            ? `${pluralize(entries.length, 'entry', 'entries')} across ${pluralize(books.length, 'book')}.`
            : 'How each book made you feel, all in one place.'}
        </p>
        <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-mist/70 px-3 py-1 text-[12px] font-medium text-cocoa-600"><Lock className="size-3" /> Only you can see this</span>
      </header>

      {error && !data ? <ErrorState error={error} onRetry={reload} /> : !data ? (
        <div className="space-y-4">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-32 rounded-2xl" />)}</div>
      ) : entries.length === 0 ? (
        <EmptyState
          title="Your journal is waiting"
          message="Open any book and write under “My journal & quotes”. Your entries will gather here."
          action={<Link to="/shelf" className="btn-primary">Choose a book</Link>}
        />
      ) : (
        <>
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-0 basis-full sm:max-w-72 sm:flex-1 sm:basis-auto">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-cocoa-400" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your journal" aria-label="Search your journal" className="input rounded-full py-2 pr-3 pl-9 text-sm" />
              </div>
              <select value={bookId} onChange={(e) => setBookId(e.target.value)} aria-label="Filter by book" className="input w-auto max-w-full rounded-full py-2 text-sm">
                <option value="">All books</option>
                {books.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
              </select>
              {filtered && <button type="button" className="btn-ghost btn-sm" onClick={clear}><X className="size-3.5" /> Clear</button>}
            </div>
            {moods.length > 0 && (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by mood">
                {moods.map(([name, count]) => (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={mood === name}
                    onClick={() => setMood(mood === name ? '' : name)}
                    className={cn('chip px-3 py-1 text-[12.5px]', mood === name ? 'chip-active' : 'hover:border-cocoa/30 hover:bg-mist/50')}
                  >
                    {name} <span className="opacity-60">{count}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {shown.length === 0 ? (
            <EmptyState title="Nothing matches" message="Try another mood, book or word." action={<button type="button" className="btn-secondary" onClick={clear}>Show everything</button>} />
          ) : (
            months.map((m) => (
              <section key={m.name} className="space-y-3">
                <h2 className="section-title">{m.name}</h2>
                {m.entries.map((e) => <Entry key={e._id} entry={e} />)}
              </section>
            ))
          )}
        </>
      )}
    </div>
  );
}
