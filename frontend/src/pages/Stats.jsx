import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { BookOpen, Download, FileText, Layers, Star } from 'lucide-react';
import { useApi } from '../lib/useApi';
import { useAuth } from '../context/AuthContext';
import { useShelf } from '../context/ShelfContext';
import { useToast } from '../context/ToastContext';
import { authorLine, cn, pluralize } from '../lib/utils';
import BookCover from '../components/books/BookCover';
import { authorPath } from '../components/books/AuthorLinks';
import { EmptyState, ErrorState, ProgressBar, Segmented, Skeleton } from '../components/ui';
import { Bow, Sparkle, Sprig } from '../components/decor/Decor';

const MONTH_NAMES = Array.from({ length: 12 }, (_, m) => new Date(2000, m, 1).toLocaleString('en', { month: 'long' }));
const short = (m) => MONTH_NAMES[m].slice(0, 3);
const number = (n) => Number(n || 0).toLocaleString();

/** A round step so the four gridlines land on whole, friendly numbers. */
const STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000];
const niceStep = (max) => STEPS.find((st) => st * 4 >= max) || Math.ceil(max / 4);

function Tile({ icon: Icon, label, value, note, tone }) {
  return (
    <div className={cn('rounded-2xl border border-cocoa/8 px-5 py-5', tone)}>
      <Icon className="size-5 text-cocoa-500" strokeWidth={1.7} />
      <p className="mt-3 font-serif text-[38px] leading-none font-semibold">{value}</p>
      <p className="mt-1.5 text-[13.5px] text-cocoa-600">{label}</p>
      {note && <p className="mt-0.5 text-[12px] text-cocoa-400">{note}</p>}
    </div>
  );
}

/** One column per month. A single series, so no legend; hover or focus a month for its numbers. */
function MonthlyChart({ months, year }) {
  const [measure, setMeasure] = useState('books');
  const [active, setActive] = useState(null);
  // Drawn at the width it is shown, so lettering stays readable on a phone.
  const box = useRef(null);
  const [W, setW] = useState(720);
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const measure = () => setW(Math.max(280, Math.round(el.clientWidth))); // drawn 1:1, so lettering never gets stretched
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = W < 480 ? 230 : 250; const B = 30; const T = 14;
  const step = niceStep(Math.max(...months.map((m) => m[measure])));
  const top = step * 4;
  const L = Math.max(30, number(top).length * 7 + 16); // room for the widest label, e.g. 20,000
  const slot = (W - L - 8) / 12;
  const bar = Math.min(34, slot * 0.5);
  const compact = slot < 36;
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const ticks = [0, 1, 2, 3, 4].map((i) => i * step);
  const label = measure === 'books' ? 'books' : 'pages';
  const shown = active != null ? months[active] : null;

  return (
    <section className="card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="section-title">Month by month</h2>
          <p className="text-[13px] text-cocoa-400">{shown ? <><strong className="font-semibold text-cocoa-700">{MONTH_NAMES[shown.month]}</strong>: {pluralize(shown.books, 'book')} · {number(shown.pages)} pages</> : `Books and pages finished in ${year}`}</p>
        </div>
        <Segmented size="sm" value={measure} onChange={setMeasure} options={[{ value: 'books', label: 'Books' }, { value: 'pages', label: 'Pages' }]} />
      </div>

      <div ref={box} className="relative mt-4">
        <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={`Bar chart of ${label} finished in each month of ${year}`} onMouseLeave={() => setActive(null)}>
          {ticks.map((t, i) => (
            <g key={i}>
              <line x1={L} x2={W - 8} y1={y(t)} y2={y(t)} className={i === 0 ? 'stroke-cocoa/30' : 'stroke-cocoa/10'} strokeWidth="1" />
              <text x={L - 8} y={y(t) + 4} textAnchor="end" className="fill-cocoa-400 text-[11px]">{number(t)}</text>
            </g>
          ))}
          {months.map((m, i) => {
            const cx = L + slot * i + slot / 2;
            const h = Math.max(0, y(0) - y(m[measure]));
            return (
              <g key={m.month}>
                {active === i && <rect x={cx - slot / 2 + 2} y={T} width={slot - 4} height={H - T - B} rx="8" className="fill-mist/70" />}
                {m[measure] > 0 && (
                  // rounded top, square base sitting on the axis
                  <path
                    d={`M${cx - bar / 2} ${y(0)}V${y(0) - Math.max(h, 4) + Math.min(4, h)}a4 4 0 0 1 4-4h${bar - 8}a4 4 0 0 1 4 4V${y(0)}z`}
                    className={cn('transition-colors', active === i ? 'fill-cocoa-700' : 'fill-cocoa')}
                  />
                )}
                <text x={cx} y={H - 9} textAnchor="middle" className={cn('text-[11.5px]', active === i ? 'fill-cocoa font-semibold' : 'fill-cocoa-500')}>{compact ? MONTH_NAMES[m.month][0] : short(m.month)}</text>
                {/* generous hit area, also reachable by keyboard */}
                <rect
                  x={cx - slot / 2} y={T} width={slot} height={H - T}
                  fill="transparent" tabIndex={0}
                  aria-label={`${MONTH_NAMES[m.month]}: ${pluralize(m.books, 'book')}, ${number(m.pages)} pages`}
                  onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}
                  className="outline-none"
                />
              </g>
            );
          })}
        </svg>
      </div>

      <table className="sr-only">
        <caption>Books and pages finished per month in {year}</caption>
        <thead><tr><th>Month</th><th>Books</th><th>Pages</th></tr></thead>
        <tbody>{months.map((m) => <tr key={m.month}><td>{MONTH_NAMES[m.month]}</td><td>{m.books}</td><td>{m.pages}</td></tr>)}</tbody>
      </table>
    </section>
  );
}

function RankedBars({ title, items, empty, linkAuthors = false }) {
  const max = Math.max(1, ...items.map((i) => i.count));
  return (
    <section className="card p-5 sm:p-6">
      <h2 className="section-title">{title}</h2>
      {items.length === 0 ? <p className="mt-3 text-cocoa-400">{empty}</p> : (
        <ol className="mt-4 space-y-3.5">
          {items.map((item) => (
            <li key={item.name}>
              <div className="flex items-baseline justify-between gap-3 text-[14px]">
                {linkAuthors ? <Link to={authorPath(item.name)} className="truncate font-medium text-cocoa-800 hover:underline">{item.name}</Link> : <span className="truncate font-medium text-cocoa-800">{item.name}</span>}
                <span className="shrink-0 text-cocoa-500">{pluralize(item.count, 'book')}</span>
              </div>
              <div className="mt-1.5 h-2 rounded-full bg-cocoa-50">
                <div className="h-full rounded-full bg-cocoa transition-all duration-700" style={{ width: `${(item.count / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function BookSpot({ label, book }) {
  if (!book) return null;
  return (
    <Link to={`/book/${book.olId}`} className="group flex items-center gap-4 rounded-2xl p-2 transition hover:bg-mist/40">
      <BookCover book={book} size="S" className="w-14 shrink-0 transition group-hover:-translate-y-0.5" />
      <div className="min-w-0">
        <p className="eyebrow">{label}</p>
        <p className="mt-0.5 line-clamp-2 font-serif text-[18px] leading-snug font-semibold">{book.title}</p>
        <p className="truncate text-[13px] text-cocoa-500">{authorLine(book.authors)}{book.pages ? ` · ${number(book.pages)} pages` : ''}</p>
      </div>
    </Link>
  );
}

// ── Year in review ──────────────────────────────────────────────────────────
function highlights(d) {
  const t = d.totals;
  return [
    { label: 'books read', value: number(t.books) },
    { label: 'pages turned', value: number(t.pages) },
    ...(d.topGenres[0] ? [{ label: 'favourite genre', value: d.topGenres[0].name }] : []),
    ...(d.topAuthors[0] ? [{ label: 'most-read author', value: d.topAuthors[0].name }] : []),
    ...(d.busiestMonth != null ? [{ label: 'busiest month', value: MONTH_NAMES[d.busiestMonth] }] : []),
    ...(d.favourites[0] ? [{ label: 'top-rated book', value: d.favourites[0].title }] : []),
  ];
}

function YearCard({ data, name }) {
  const list = highlights(data);
  return (
    <div className="relative isolate overflow-hidden rounded-3xl bg-cocoa p-7 text-oat-50 shadow-lift sm:p-9">
      <Sprig className="absolute -right-3 -bottom-2 h-44 w-36 opacity-25" flip />
      <Sparkle className="absolute top-7 right-8 size-4" color="#F9E7C7" />
      <Bow className="h-8 w-11 opacity-90" fill="#F9E7C7" />
      <p className="mt-4 text-[11px] font-semibold tracking-[0.2em] text-oat-200 uppercase">{name}’s year in books</p>
      <p className="font-serif text-[76px] leading-none font-semibold text-oat">{data.year}</p>
      <dl className="mt-6 grid gap-x-8 gap-y-4 sm:grid-cols-2">
        {list.map((h) => (
          <div key={h.label}>
            <dt className="text-[12px] tracking-wide text-oat-200/80 uppercase">{h.label}</dt>
            <dd className="mt-0.5 line-clamp-2 font-serif text-[24px] leading-tight font-semibold">{h.value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-7 font-serif text-lg text-oat-200 italic">Read · Track · Share — Readscape</p>
    </div>
  );
}

/** Draws the same card as a picture (no outside images, so it can always be saved). */
async function cardPicture(data, name) {
  await document.fonts?.ready;
  const W = 1080; const H = 1350; const pad = 90;
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const g = c.getContext('2d');
  g.fillStyle = '#684F48'; g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(W, H, 0, W, H, 700);
  glow.addColorStop(0, 'rgba(147,168,173,0.35)'); glow.addColorStop(1, 'rgba(147,168,173,0)');
  g.fillStyle = glow; g.fillRect(0, 0, W, H);
  g.textBaseline = 'alphabetic';
  g.fillStyle = '#D6E9ED'; g.font = '600 26px "DM Sans Variable", sans-serif';
  if ('letterSpacing' in g) g.letterSpacing = '5px';
  g.fillText(`${name.toUpperCase()}’S YEAR IN BOOKS`, pad, 170);
  if ('letterSpacing' in g) g.letterSpacing = '0px';
  g.fillStyle = '#F9E7C7'; g.font = '600 230px "Cormorant Garamond", Georgia, serif';
  g.fillText(String(data.year), pad - 6, 380);

  const fit = (text, maxWidth, size) => {
    let s = size;
    do { g.font = `600 ${s}px "Cormorant Garamond", Georgia, serif`; s -= 2; } while (g.measureText(text).width > maxWidth && s > 28);
    return text;
  };
  let y = 470;
  for (const h of highlights(data)) {
    g.fillStyle = '#D6E9ED'; g.font = '500 24px "DM Sans Variable", sans-serif';
    g.fillText(h.label.toUpperCase(), pad, y);
    g.fillStyle = '#FEFAF3';
    g.fillText(fit(h.value, W - pad * 2, 64), pad, y + 62);
    y += 132;
  }
  g.fillStyle = 'rgba(249,231,199,0.35)'; g.fillRect(pad, H - 128, W - pad * 2, 2);
  g.fillStyle = '#F9E7C7'; g.font = 'italic 600 36px "Cormorant Garamond", Georgia, serif';
  g.fillText('Read · Track · Share — Readscape', pad, H - 72);
  return new Promise((resolve) => c.toBlob(resolve, 'image/png'));
}

export default function Stats() {
  const { version } = useShelf();
  const toast = useToast();
  const [year, setYear] = useState(null);
  const { data, error, reload } = useApi(`/stats${year ? `?year=${year}` : ''}`, [version, year]);
  const [saving, setSaving] = useState(false);
  const { user } = useAuth();
  const name = user?.displayName || user?.username || 'My';

  const save = async () => {
    setSaving(true);
    try {
      const blob = await cardPicture(data, name);
      const url = URL.createObjectURL(blob);
      Object.assign(document.createElement('a'), { href: url, download: `readscape-${data.year}.png` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch {
      toast.error('Could not make the picture. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const t = data?.totals;
  return (
    <div className="space-y-8">
      <header className="relative overflow-hidden rounded-3xl border border-cocoa/10 bg-oat-50 px-6 py-8 shadow-soft sm:px-10">
        <Sprig className="absolute right-4 bottom-0 hidden h-36 w-28 opacity-90 sm:block" />
        <p className="eyebrow">Your reading life</p>
        <h1 className="mt-1 text-[40px] leading-none sm:text-[46px]">Reading stats</h1>
        <p className="mt-2 max-w-md text-cocoa-500">What you’ve read, month by month. A book counts towards the year you finished it.{data?.readEarlier > 0 && ` ${pluralize(data.readEarlier, 'book')} you read a while ago ${data.readEarlier === 1 ? 'isn’t' : 'aren’t'} in any year.`}</p>
        {data && (
          <label className="mt-5 inline-flex items-center gap-2.5 text-sm text-cocoa-600">
            Year
            <select value={data.year} onChange={(e) => setYear(Number(e.target.value))} className="input w-auto rounded-full py-2 pr-9 text-sm" aria-label="Choose a year">
              {data.years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </label>
        )}
      </header>

      {error && !data ? <ErrorState error={error} onRetry={reload} /> : !data ? (
        <div className="space-y-6"><div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-36 rounded-2xl" />)}</div><Skeleton className="h-72 rounded-2xl" /></div>
      ) : t.books === 0 ? (
        <EmptyState
          title={`No finished books in ${data.year}`}
          message={data.allTime.books ? 'Pick another year above, or finish a book to see this page fill up.' : 'Mark a book as Read and your stats will start to fill in.'}
          action={<Link to="/shelf" className="btn-primary">Go to my bookshelf</Link>}
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Tile icon={BookOpen} label="Books finished" value={number(t.books)} note={`${number(data.allTime.books)} all time`} tone="bg-cocoa-100/70" />
            <Tile icon={FileText} label="Pages read" value={number(t.pages)} note={`${number(data.allTime.pages)} all time`} tone="bg-mist" />
            <Tile icon={Layers} label="Average book length" value={t.averagePages ? number(t.averagePages) : '–'} note={t.averagePages ? 'pages' : 'no page counts yet'} tone="bg-silver-100" />
            <Tile icon={Star} label="Average rating" value={t.averageRating ?? '–'} note={t.ratedBooks ? `from ${pluralize(t.ratedBooks, 'rated book')}` : 'rate a book to see this'} tone="bg-oat" />
          </div>

          {data.goal && (
            <section className="card flex flex-wrap items-center gap-x-8 gap-y-3 p-5 sm:p-6">
              <div>
                <h2 className="section-title">{data.year} reading goal</h2>
                <p className="text-cocoa-500">{data.goal.done >= data.goal.target ? 'Goal reached — wonderful!' : `${data.goal.target - data.goal.done} to go`}</p>
              </div>
              <div className="min-w-48 flex-1">
                <p className="mb-1.5 text-right text-[13px] text-cocoa-500">{data.goal.done} / {data.goal.target} books</p>
                <ProgressBar value={(data.goal.done / data.goal.target) * 100} tone="cocoa" />
              </div>
            </section>
          )}

          <MonthlyChart months={data.months} year={data.year} />

          <div className="grid gap-6 lg:grid-cols-2">
            <RankedBars title="Top genres" items={data.topGenres} empty="Genres appear once your books have them." />
            <RankedBars title="Top authors" items={data.topAuthors} empty="No authors yet." linkAuthors />
          </div>

          <section className="card p-5 sm:p-6">
            <h2 className="section-title">Highlights</h2>
            <div className="mt-3 grid gap-2 md:grid-cols-2">
              <BookSpot label="Longest read" book={data.longest} />
              <BookSpot label="Shortest read" book={data.shortest} />
              {data.favourites.map((b, i) => <BookSpot key={b.olId} label={`${b.rating} ★ ${i === 0 ? 'Top rated' : 'Also loved'}`} book={b} />)}
            </div>
          </section>

          <section className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="section-title">Your {data.year} in review</h2>
                <p className="text-[13.5px] text-cocoa-500">Save it as a picture to share.</p>
              </div>
              <button type="button" className="btn-primary" onClick={save} disabled={saving}><Download className="size-4" /> {saving ? 'Making picture…' : 'Save as picture'}</button>
            </div>
            <div className="max-w-2xl"><YearCard data={data} name={name} /></div>
          </section>
        </>
      )}
    </div>
  );
}
