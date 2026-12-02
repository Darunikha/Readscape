import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, BookOpen, ExternalLink, Globe } from 'lucide-react';
import { useApi } from '../lib/useApi';
import { pluralize, SHELVES } from '../lib/utils';
import BookCover from '../components/books/BookCover';
import { BookGrid } from '../components/books/BookCard';
import { EmptyState, ErrorState, Skeleton, StarRating } from '../components/ui';
import { Bow, Sprig } from '../components/decor/Decor';

const initials = (name) => name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

function Portrait({ author }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="relative mx-auto w-40 shrink-0 sm:mx-0 sm:w-44">
      <div className="absolute -inset-3 -z-10 rounded-[2rem] bg-mist/60" />
      {author.photo && !failed ? (
        <img src={author.photo} alt={`Portrait of ${author.name}`} onError={() => setFailed(true)} className="aspect-[4/5] w-full rounded-2xl object-cover shadow-soft" />
      ) : (
        <div className="flex aspect-[4/5] w-full items-center justify-center rounded-2xl bg-cocoa-100 font-serif text-5xl font-semibold text-cocoa-500 shadow-soft">{initials(author.name)}</div>
      )}
      <Bow className="absolute -top-5 left-1/2 h-8 w-12 -translate-x-1/2" />
    </div>
  );
}

function Bio({ text }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 600;
  return (
    <div>
      <p className={`leading-relaxed whitespace-pre-line text-cocoa-700 ${long && !open ? 'line-clamp-6' : ''}`}>{text}</p>
      {long && <button type="button" onClick={() => setOpen(!open)} className="mt-1.5 text-sm font-medium text-silver-700 hover:underline">{open ? 'Show less' : 'Read more'}</button>}
    </div>
  );
}

function lifeSpan(a) {
  if (a.birthDate && a.deathDate) return `${a.birthDate} – ${a.deathDate}`;
  if (a.birthDate) return `Born ${a.birthDate}`;
  if (a.deathDate) return `Died ${a.deathDate}`;
  return '';
}

export default function Author() {
  const { name = '' } = useParams();
  const navigate = useNavigate();
  const { data, error, reload } = useApi(`/authors/${encodeURIComponent(name)}`, [name]);
  const a = data?.author;
  const finished = data?.mine.filter((m) => m.status === 'read').length || 0;
  const dates = a ? lifeSpan(a) : '';

  return (
    <div className="space-y-10">
      <button type="button" onClick={() => navigate(-1)} className="btn-ghost -ml-3"><ArrowLeft className="size-4" /> Back</button>

      {error && !data ? <ErrorState error={error} onRetry={reload} /> : !data ? (
        <div className="space-y-6"><Skeleton className="h-64 rounded-3xl" /><Skeleton className="h-48 rounded-2xl" /></div>
      ) : (
        <>
          <header className="relative overflow-hidden rounded-3xl border border-cocoa/10 bg-oat-50 p-6 shadow-soft sm:p-9">
            <Sprig className="pointer-events-none absolute right-4 bottom-2 hidden h-36 w-28 opacity-60 md:block" flip />
            <div className="relative flex flex-col gap-7 sm:flex-row">
              <Portrait author={a} />
              <div className="min-w-0 flex-1">
                <p className="eyebrow">Author</p>
                <h1 className="mt-1 text-[40px] leading-[1.05] sm:text-[52px]">{a.name}</h1>
                {dates && <p className="mt-1.5 font-serif text-xl text-cocoa-500">{dates}</p>}

                <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-cocoa-500">
                  {a.workCount > 0 && <span className="flex items-center gap-1.5"><BookOpen className="size-4" />{pluralize(a.workCount, 'book')} in the catalogue</span>}
                  {data.mine.length > 0 && <span>You’ve read <strong className="font-semibold text-cocoa">{finished}</strong> of {data.mine.length} on your shelves</span>}
                  {a.topWork && <span>Best known for <em className="font-serif text-[17px] text-cocoa-700">{a.topWork}</em></span>}
                </div>

                {a.topSubjects.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-2">{a.topSubjects.map((s) => <span key={s} className="chip bg-mist/60">{s}</span>)}</div>
                )}

                <div className="mt-6">
                  {a.bio ? <Bio text={a.bio} /> : (
                    <p className="text-cocoa-400 italic">
                      {data.catalogue === 'openlibrary' ? 'No biography is listed for this author yet.'
                        : data.catalogue === 'offline' || data.catalogue === 'google' ? 'Author details can’t be loaded right now because Open Library isn’t responding. Try again in a little while.'
                          : 'There are no biography details for this author, but you can still see their books below.'}
                    </p>
                  )}
                </div>

                {(a.wikipedia || a.links.length > 0) && (
                  <div className="mt-5 flex flex-wrap gap-2">
                    {a.wikipedia && <a href={a.wikipedia} target="_blank" rel="noopener noreferrer" className="btn-secondary btn-sm"><Globe className="size-3.5" /> Wikipedia</a>}
                    {a.links.map((l) => <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className="btn-secondary btn-sm"><ExternalLink className="size-3.5" /> {l.title}</a>)}
                  </div>
                )}
              </div>
            </div>
          </header>

          {data.mine.length > 0 && (
            <section>
              <h2 className="section-title mb-4">On your shelves <span className="font-sans text-sm font-normal text-cocoa-400">{data.mine.length}</span></h2>
              <div className="grid grid-cols-3 gap-x-4 gap-y-6 sm:grid-cols-4 lg:grid-cols-6">
                {data.mine.map((m) => (
                  <Link key={m.book.olId} to={`/book/${m.book.olId}`} className="group">
                    <BookCover book={m.book} className="w-full transition group-hover:-translate-y-1" />
                    <p className="mt-2 line-clamp-2 font-serif text-[15px] leading-snug font-semibold">{m.book.title}</p>
                    <p className="mt-0.5 text-[12px] text-cocoa-400">{SHELVES[m.status]?.label}</p>
                    {m.myRating && <StarRating value={m.myRating} size="sm" className="mt-1" />}
                  </Link>
                ))}
              </div>
            </section>
          )}

          <section>
            <h2 className="section-title mb-1">Books by {a.name}</h2>
            {data.catalogue === 'google' && <p className="mb-4 rounded-xl bg-mist/60 px-4 py-2.5 text-sm text-cocoa-700">Open Library is slow right now, so these come from Google Books.</p>}
            {data.books.length ? (
              <>
                {data.totalWorks > data.books.length && <p className="mb-4 text-[13px] text-cocoa-400">Showing the {data.books.length} most popular of {data.totalWorks.toLocaleString()}</p>}
                <div className="mt-4"><BookGrid books={data.books} /></div>
              </>
            ) : (
              <EmptyState title="No books found" message="The catalogue has nothing listed for this author right now." action={<button type="button" className="btn-secondary" onClick={reload}>Try again</button>} />
            )}
          </section>
        </>
      )}
    </div>
  );
}
