/*
 * Books on the shelf, shown with PHOTOGRAPHS of their real spines.
 *
 * What the Spines view shows, in order:
 *   1. verified spine photograph  2. angled photo showing the spine
 *   3. a plain spine in the main colour of the front cover (no lettering or
 *      artwork, so it isn't mistaken for the real spine)
 *
 * Photos are cropped to the spine's bounding box (found during verification)
 * and rotated 90° when a horizontal spine needs to stand upright, or vice versa.
 */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { BookOpen, ExternalLink, Search, Trash2 } from 'lucide-react';
import ShelfButton from './ShelfButton';
import RereadCheckbox from './RereadCheckbox';
import AuthorLinks from './AuthorLinks';
import { useShelf } from '../../context/ShelfContext';
import { useRemoveBook } from './useRemoveBook';
import BookCover, { fallbackColor } from './BookCover';
import { ProgressBar, StarRating } from '../ui';
import { api } from '../../lib/api';
import { authorLine, cn, coverUrl, SHELVES } from '../../lib/utils';

export const hash = (s = '') => [...String(s)].reduce((h, c) => (h * 33 + c.charCodeAt(0)) >>> 0, 5381);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

const PENDING = ['queued', 'searching'];
// Set from the server's answer: when spine search isn't configured, unchecked
// books go straight to the cover fallback instead of "searching" forever.
let lookupsEnabled = true;
export const isPending = (book) => PENDING.includes(book.spine?.status) || (!book.spine?.status && lookupsEnabled);
export const hasPhoto = (book) => ['found', 'angled'].includes(book.spine?.status) && Boolean(book.spine.imageUrl || book.spine.thumbnailUrl);

/** Geometry of the spine region inside the photo. */
function photoGeom(spine, natural) {
  const sp = spine || {};
  const W = natural?.w || sp.width || 1000;
  const H = natural?.h || sp.height || 1000;
  const [y1, x1, y2, x2] = sp.box?.length === 4 ? sp.box : [0, 0, 1000, 1000];
  let bw = Math.max(1, ((x2 - x1) / 1000) * W);
  let bh = Math.max(1, ((y2 - y1) / 1000) * H);
  // A slanted spine is measured along its own edges, not the upright box around it.
  const quad = sp.corners?.length === 8 ? [0, 2, 4, 6].map((i) => [(sp.corners[i] / 1000) * W, (sp.corners[i + 1] / 1000) * H]) : null;
  if (quad) {
    const [tl, tr, br, bl] = quad;
    const length = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    bw = Math.max(1, (length(tl, tr) + length(bl, br)) / 2);
    bh = Math.max(1, (length(tl, bl) + length(tr, br)) / 2);
  }
  return { W, H, x1, y1, bw, bh, quad, vertical: bh >= bw, ratio: Math.max(bw, bh) / Math.min(bw, bh) };
}

/** True when the spine in the photo runs sideways, i.e. the book was photographed lying flat. */
export const isLyingPhoto = (book) => hasPhoto(book) && !photoGeom(book.spine).vertical;

/** Long-side ÷ short-side of the spine region in the photo. */
export const spineRatio = (spine) => photoGeom(spine).ratio;

// ── Dimensions (deterministic, so the shelf can plan rows) ──────────────────
export const uprightHeight = (book) => 172 + (hash(book.olId) % 6) * 6; // 172–202px
export function uprightWidth(book) {
  const h = uprightHeight(book);
  if (hasPhoto(book)) return Math.round(clamp(h / photoGeom(book.spine).ratio, 18, 64));
  // Plain spine: thicker books look thicker. While searching there's room for the label.
  if (isPending(book)) return 40;
  return Math.round(clamp((book.pageCount || 340) / 11, 22, 46));
}

// The stand-in cover's colour is used until the real one is known, or if there's no cover picture.
export const plainColor = (book) => book.coverColor?.hex || fallbackColor(book.title);
export const lyingLength = (book) => 132 + (hash(book.olId) % 6) * 7; // 132–167px
export const lyingThickness = (book) => Math.round(clamp(lyingLength(book) / photoGeom(book.spine).ratio, 16, 40));
export const stackWidth = (entries) => Math.max(...entries.map((e) => lyingLength(e.book))) + 12;

/**
 * CSS transform that pulls a four-cornered area of a picture into a w×h rectangle,
 * which straightens a spine that was photographed leaning or in perspective.
 */
function flatten(quad, w, h) {
  const target = [[0, 0], [w, 0], [w, h], [0, h]];
  // eight equations for the eight unknowns of the perspective transform
  const m = quad.flatMap(([x, y], i) => {
    const [u, v] = target[i];
    return [[x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]];
  });
  for (let col = 0; col < 8; col += 1) {
    let pivot = col;
    for (let r = col + 1; r < 8; r += 1) if (Math.abs(m[r][col]) > Math.abs(m[pivot][col])) pivot = r;
    [m[col], m[pivot]] = [m[pivot], m[col]];
    for (let r = 0; r < 8; r += 1) {
      if (r === col) continue;
      const f = m[r][col] / m[col][col];
      for (let c = col; c < 9; c += 1) m[r][c] -= f * m[col][c];
    }
  }
  const [a, b, c, d, e, f, g, i] = m.map((row, n) => row[8] / row[n]);
  return `matrix3d(${a},${d},0,${g},${b},${e},0,${i},0,0,1,0,${c},${f},0,1)`;
}

/**
 * Shows the spine region of a real photo in a width×height box.
 * Crops only as much as needed and rotates when the photo's spine runs the other way.
 */
export function SpinePhoto({ spine, width, height, className, onFail }) {
  const thumb = spine.thumbnailUrl || '';
  const full = spine.imageUrl || '';
  const [src, setSrc] = useState(thumb || full);
  const [natural, setNatural] = useState(null);
  const failed = useRef(new Set());

  // Show the small, fast thumbnail straight away; swap to the sharp original once it has loaded.
  useEffect(() => {
    failed.current = new Set();
    setSrc(thumb || full);
    setNatural(null);
    if (!thumb || !full || thumb === full) return undefined;
    let alive = true;
    const probe = new Image();
    probe.referrerPolicy = 'no-referrer';
    probe.onload = () => { if (alive && probe.naturalWidth > 10) setSrc(full); };
    probe.src = full;
    return () => { alive = false; };
  }, [thumb, full]);

  const g = photoGeom(spine, natural);
  const wantVertical = height >= width;
  const rotate = g.vertical !== wantVertical;
  const fw = rotate ? height : width; // frame drawn in the photo's own orientation
  const fh = rotate ? width : height;
  const scale = Math.max(fw / g.bw, fh / g.bh);
  const imgW = g.W * scale;
  const imgH = g.H * scale;
  const left = -((g.x1 / 1000) * g.W * scale) + (fw - g.bw * scale) / 2;
  const top = -((g.y1 / 1000) * g.H * scale) + (fh - g.bh * scale) / 2;
  // Vertical photo → lying: rotate -90° so the spine text reads left-to-right.
  const turn = rotate ? (g.vertical ? -90 : 90) : 0;

  const onError = () => {
    failed.current.add(src);
    const next = [thumb, full].find((u) => u && !failed.current.has(u));
    if (next) setSrc(next);
    else onFail?.();
  };

  return (
    <span className={cn('relative block overflow-hidden', className)} style={{ width, height }}>
      {!natural && <span className="skeleton absolute inset-0 rounded-none" />}
      <span
        className="absolute"
        style={{ width: fw, height: fh, left: (width - fw) / 2, top: (height - fh) / 2, transform: turn ? `rotate(${turn}deg)` : undefined }}
      >
        <img
          src={src}
          alt=""
          referrerPolicy="no-referrer"
          loading="lazy"
          onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          onError={onError}
          className={cn('absolute max-w-none transition-opacity duration-500', natural ? 'opacity-100' : 'opacity-0')}
          style={g.quad
            ? { width: g.W, height: g.H, left: 0, top: 0, transformOrigin: '0 0', transform: flatten(g.quad, fw, fh) }
            : { width: imgW, height: imgH, left, top }}
          draggable={false}
        />
      </span>
    </span>
  );
}

/** Where a spine photo came from (attribution). */
export function SpineSource({ spine, className }) {
  if (!hasPhoto({ spine })) return null;
  const by = [spine.creator && `by ${spine.creator}`, spine.license].filter(Boolean).join(' · ');
  return (
    <a href={spine.sourcePage || spine.imageUrl} target="_blank" rel="noopener noreferrer" className={cn('inline-flex items-center gap-1 text-[11.5px] text-cocoa-400 hover:text-cocoa hover:underline', className)}>
      {spine.view === 'angled' ? 'Angled photo' : 'Spine photo'}: {spine.sourceName || 'source'}{by && ` (${by})`} <ExternalLink className="size-3" />
    </a>
  );
}

/** Hover/focus card with the real cover, details, source and shelf actions. */
export function BookOnShelf({ entry, children, onProgress, className }) {
  const { book } = entry;
  const { statusOf, customShelves, toggleCustom } = useShelf();
  const removeBook = useRemoveBook();
  // On a custom shelf the button takes the book out of that collection; elsewhere, off your bookshelf.
  const collection = entry.collectionId ? customShelves.find((s) => s._id === entry.collectionId) : null;
  return (
    <div className={cn('group/book relative', className)}>
      {children}
      <div className="absolute bottom-full left-1/2 z-30 hidden w-64 -translate-x-1/2 animate-fade pb-3 group-focus-within/book:block group-hover/book:block">
        <div className="rounded-xl border border-cocoa/10 bg-oat-50 p-3 shadow-lift">
          <div className="flex gap-3">
            <Link to={`/book/${book.olId}`} className="shrink-0" tabIndex={-1}><BookCover book={book} size="S" className="w-12" rounded="rounded-sm" /></Link>
            <div className="min-w-0">
              <Link to={`/book/${book.olId}`} className="line-clamp-2 font-serif text-[16px] leading-snug font-semibold hover:underline">{book.title}</Link>
              <p className="mt-0.5 truncate text-[12.5px] text-cocoa-500"><AuthorLinks authors={book.authors.slice(0, 2)} /></p>
              {entry.status === 'reading' && (
                <div className="mt-1.5 flex items-center gap-2"><ProgressBar value={entry.progress} size="sm" /><span className="text-[11px] text-cocoa-500">{entry.progress}%</span></div>
              )}
            </div>
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <div className="min-w-0 text-[12px] text-cocoa-400">
              {entry.myRating ? <StarRating value={entry.myRating} size="sm" /> : entry.status ? SHELVES[entry.status].label : 'In this collection'}
            </div>
            <ShelfButton book={book} variant="icon" />
          </div>
          <RereadCheckbox book={book} className="mt-2.5 flex text-[13px]" />
          <div className="mt-2 border-t border-cocoa/10 pt-2">
            {hasPhoto(book) ? <SpineSource spine={book.spine} /> : (
              <p className="text-[11.5px] text-cocoa-400">
                {isPending(book) ? 'Searching for a photo of the real spine…' : 'No photo of this book’s spine was found, so it’s shown in a plain colour.'}
              </p>
            )}
            <Link to={`/book/${book.olId}#spine`} className="mt-0.5 block text-[11.5px] font-medium text-silver-700 hover:underline">
              {hasPhoto(book) ? 'Wrong image? Fix it' : 'Add a spine photo'}
            </Link>
          </div>
          {(collection || statusOf(book.olId)) && (
            <button
              type="button"
              onClick={() => (collection ? toggleCustom(collection, book) : removeBook(book))}
              className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-full border border-cocoa/20 py-1.5 text-[12.5px] font-medium text-cocoa-700 transition hover:border-cocoa/40 hover:bg-cocoa-100"
            >
              <Trash2 className="size-3.5" /> {collection ? 'Remove from this shelf' : 'Remove from shelf'}
            </button>
          )}
          {onProgress && entry.status === 'reading' && entry._id && (
            <button type="button" onClick={() => onProgress(entry)} className="btn-soft btn-sm mt-2.5 w-full">
              <BookOpen className="size-3.5" /> Update progress
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

const linkProps = (book) => ({ to: `/book/${book.olId}`, 'aria-label': `${book.title} by ${authorLine(book.authors)}` });
const bookShadow = '3px 2px 6px -2px rgb(60 35 18 / 0.5), 1px 0 0 rgb(0 0 0 / 0.12)';

/** Shown only while a photo is still being searched for. */
function SearchingSpine({ book, width, height }) {
  return (
    <span
      className="relative flex flex-col items-center gap-1.5 overflow-hidden rounded-[3px] border border-dashed border-silver-600/50 bg-oat-50/45 py-2 text-cocoa-500"
      style={{ width, height }}
    >
      <span className="skeleton absolute inset-0 rounded-none opacity-50" />
      <Search className="relative size-3.5 shrink-0 animate-pulse" />
      <span className="relative min-h-0 flex-1 overflow-hidden text-[10px] leading-none font-medium text-ellipsis whitespace-nowrap text-cocoa-600 [writing-mode:vertical-rl]">{book.title}</span>
      <span className="relative shrink-0 text-[8px] font-semibold tracking-[0.12em] whitespace-nowrap text-cocoa-400 uppercase [writing-mode:vertical-rl]">Finding spine</span>
    </span>
  );
}

/** A plain spine in the cover's colour, with only soft shading to give it a rounded edge. */
function PlainSpine({ book, width, height }) {
  return (
    <span
      className="block rounded-[3px] transition-colors duration-500"
      style={{
        width,
        height,
        backgroundColor: plainColor(book),
        backgroundImage: 'linear-gradient(90deg, rgb(0 0 0 / 0.22), rgb(255 255 255 / 0.16) 28%, rgb(255 255 255 / 0) 62%, rgb(0 0 0 / 0.18))',
      }}
    />
  );
}

/** An upright book: its spine photo, else a plain spine in the cover’s colour. */
export function UprightBook({ entry, onProgress }) {
  const { book } = entry;
  const [failed, setFailed] = useState(false);
  const height = uprightHeight(book);
  const width = uprightWidth(book);
  const reading = entry.status === 'reading';

  let body;
  if (hasPhoto(book) && !failed) {
    body = <SpinePhoto spine={book.spine} width={width} height={height} className="rounded-[2px]" onFail={() => setFailed(true)} />;
  } else if (isPending(book)) {
    body = <SearchingSpine book={book} width={width} height={height} />;
  } else {
    body = <PlainSpine book={book} width={width} height={height} />;
  }

  return (
    <BookOnShelf entry={entry} onProgress={onProgress}>
      <Link
        {...linkProps(book)}
        className="relative block transition duration-300 ease-out group-hover/book:-translate-y-2 group-hover/book:brightness-[1.06] focus-visible:-translate-y-2"
        style={{ boxShadow: isPending(book) && !hasPhoto(book) ? undefined : bookShadow }}
        title={hasPhoto(book) && !failed ? undefined : book.title}
      >
        {body}
      </Link>
      {reading && (
        <span
          className="pointer-events-none absolute -top-2.5 left-1/2 h-6 w-2 -translate-x-1/2 bg-silver transition duration-300 group-hover/book:-translate-y-2"
          style={{ clipPath: 'polygon(0 0, 100% 0, 100% 100%, 50% 82%, 0 100%)' }}
          aria-hidden
        />
      )}
    </BookOnShelf>
  );
}

/**
 * A book standing face-out with its real front cover (the "Covers" view).
 * The cover keeps its natural proportions; if a book has no cover image at all,
 * BookCover draws a plain title/author cover.
 */
export function CoverBook({ entry, onProgress }) {
  const { book } = entry;
  const height = 184 + (hash(book.olId) % 5) * 5; // 184–204px
  const [state, setState] = useState(book.coverId ? 'loading' : 'fallback');
  const [ratio, setRatio] = useState(2 / 3);
  const width = Math.round(height * ratio);
  const src = coverUrl(book.coverId, 'M');

  const onLoad = (e) => {
    const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
    if (w < 10) { setState('fallback'); return; } // Open Library's 1×1 "no cover" pixel
    setRatio(clamp(w / h, 0.5, 0.9));
    setState('ok');
  };

  return (
    <BookOnShelf entry={entry} onProgress={onProgress}>
      <div className="relative transition duration-300 ease-out group-hover/book:-translate-y-2.5" style={{ height, width }}>
        <span className="pointer-events-none absolute -bottom-1.5 left-[4%] h-3 w-full rounded-[50%] bg-[#5a3219]/35 blur-[4px]" />
        <Link
          {...linkProps(book)}
          className="relative block size-full overflow-hidden rounded-[2px] rounded-r-[4px] shadow-[4px_4px_10px_-2px_rgb(70_40_20/0.45),1px_0_0_rgb(70_40_20/0.15)]"
        >
          {state === 'fallback' ? (
            <BookCover book={{ ...book, coverId: null }} className="!size-full" rounded="rounded-none" shadow={false} />
          ) : (
            <>
              {state === 'loading' && <span className="skeleton absolute inset-0 rounded-none" />}
              <img
                src={src}
                srcSet={`${coverUrl(book.coverId, 'M')} 1x, ${coverUrl(book.coverId, 'L')} 2x`}
                alt=""
                loading="lazy"
                onLoad={onLoad}
                onError={() => setState('fallback')}
                className={cn('size-full object-contain transition-opacity duration-500', state === 'ok' ? 'opacity-100' : 'opacity-0')}
              />
              <span className="pointer-events-none absolute inset-y-0 left-0 w-[6%] bg-gradient-to-r from-black/25 via-white/10 to-transparent" />
            </>
          )}
        </Link>
        {entry.status === 'reading' && (
          <div className="pointer-events-none absolute inset-x-1.5 bottom-1.5 flex items-center gap-1.5 rounded-full bg-oat-50/95 px-2 py-0.5 shadow-soft">
            <ProgressBar value={entry.progress} size="sm" />
            <span className="text-[10px] font-semibold text-cocoa-700">{entry.progress}%</span>
          </div>
        )}
      </div>
    </BookOnShelf>
  );
}

/** A book lying flat in a stack — only books with a real spine photo are stacked. */
function LyingBook({ entry, offset, onProgress }) {
  const { book } = entry;
  const length = lyingLength(book);
  const thickness = lyingThickness(book);
  return (
    <BookOnShelf entry={entry} onProgress={onProgress} className="w-fit">
      <Link
        {...linkProps(book)}
        className="relative block transition duration-300 ease-out group-hover/book:translate-x-1.5 group-hover/book:brightness-[1.06]"
        style={{ marginLeft: offset, boxShadow: '0 2px 3px -1px rgb(60 35 18 / 0.5)' }}
      >
        <SpinePhoto spine={book.spine} width={length} height={thickness} className="rounded-[2px]" />
      </Link>
    </BookOnShelf>
  );
}

/** 2–4 books lying flat: longest at the bottom for a stable stack, slightly offset. */
export function BookStackGroup({ entries, onProgress }) {
  const books = [...entries]
    .map((e) => ({ entry: e, length: lyingLength(e.book), offset: ((hash(e.book.olId) >> 3) % 3) * 5 - 5 }))
    .sort((a, b) => a.length - b.length);
  return (
    <div className="flex flex-col items-center" style={{ width: stackWidth(entries) }}>
      {books.map((b) => <LyingBook key={b.entry.book._id} entry={b.entry} offset={b.offset} onProgress={onProgress} />)}
    </div>
  );
}

/**
 * Asks the server to look up spines for books never checked, and polls while
 * any are still being searched. `reload` refetches the shelf data.
 */
export function useSpineLookups(entries, reload) {
  const requested = useRef(new Set());
  const books = (entries || []).map((e) => e.book).filter(Boolean);
  const unchecked = books.filter((b) => !b.spine?.status && !requested.current.has(b.olId)).map((b) => b.olId);
  const pending = books.some((b) => isPending(b));
  const uncheckedKey = unchecked.join(',');
  // Cover colours are worked out in the background; look again a few times until they arrive.
  const uncoloured = books.filter((b) => b.coverId && !b.coverColor?.hex && !hasPhoto(b) && !isPending(b)).length;
  const colourChecks = useRef(0);

  useEffect(() => {
    if (!uncoloured || colourChecks.current >= 8) return undefined;
    const t = setTimeout(() => { colourChecks.current += 1; reload(); }, 3000);
    return () => clearTimeout(t);
  }, [uncoloured, entries, reload]);

  useEffect(() => {
    if (!uncheckedKey) return;
    const ids = uncheckedKey.split(',');
    ids.forEach((id) => requested.current.add(id));
    api.post('/spines/request', { olIds: ids }).then((r) => {
      if (r.enabled === false) { lookupsEnabled = false; reload(); } else if (r.queued) reload();
    }).catch(() => {});
  }, [uncheckedKey, reload]);

  useEffect(() => {
    if (!pending) return undefined;
    const t = setInterval(reload, 8000);
    return () => clearInterval(t);
  }, [pending, reload]);
}
