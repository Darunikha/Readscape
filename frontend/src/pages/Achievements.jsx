import { useState } from 'react';
import { Link } from 'react-router';
import {
  ArrowRight, BookMarked, BookOpen, Compass, Crown, Feather, FileText, Flame, FolderHeart, Heart, Library, Lock, Mountain,
  PenLine, Repeat, Sparkles, Sprout, Star, Target, Trophy, Users, Weight,
} from 'lucide-react';
import { useApi } from '../lib/useApi';
import { useShelf } from '../context/ShelfContext';
import { cn } from '../lib/utils';
import { ErrorState, ProgressBar, Skeleton } from '../components/ui';
import { Bow, Sparkle, Sprig } from '../components/decor/Decor';
import Modal from '../components/ui/Modal';

const ICONS = {
  book: BookOpen, sprout: Sprout, library: Library, crown: Crown, trophy: Trophy, file: FileText, flame: Flame, mountain: Mountain,
  weight: Weight, compass: Compass, heart: Heart, bookmark: BookMarked, folder: FolderHeart, repeat: Repeat, feather: Feather,
  star: Star, pen: PenLine, sparkles: Sparkles, users: Users, target: Target,
};

// Each group of medals gets its own tone from the palette.
const TONES = {
  Reading: 'bg-cocoa text-oat-50',
  Pages: 'bg-silver text-oat-50',
  Variety: 'bg-mist text-cocoa',
  Shelves: 'bg-oat text-cocoa',
  'Reviews & friends': 'bg-cocoa-300 text-cocoa-900',
  Goals: 'bg-silver-700 text-oat-50',
};

const number = (n) => n.toLocaleString();

// How to earn each badge, and where to go to do it.
const HOW = {
  'first-chapter': ['Mark any book as Read on your bookshelf.', '/shelf', 'Open my bookshelf'],
  bookworm: ['Every book on your Read shelf counts, including ones you read a while ago.', '/shelf?shelf=read', 'See my Read shelf'],
  'shelf-filler': ['Every book on your Read shelf counts, including ones you read a while ago.', '/shelf?shelf=read', 'See my Read shelf'],
  'library-legend': ['Every book on your Read shelf counts, including ones you read a while ago.', '/shelf?shelf=read', 'See my Read shelf'],
  'half-century': ['Every book on your Read shelf counts, including ones you read a while ago.', '/shelf?shelf=read', 'See my Read shelf'],
  'page-turner': ['Pages add up from finished books and from your progress in books you are still reading.', '/shelf?shelf=reading', 'Update my reading'],
  marathon: ['Pages add up from finished books and from your progress in books you are still reading.', '/shelf?shelf=reading', 'Update my reading'],
  'ten-thousand': ['Pages add up from finished books and from your progress in books you are still reading.', '/shelf?shelf=reading', 'Update my reading'],
  doorstopper: ['Finish one big book of 600 pages or more.', '/discover', 'Find a big book'],
  'genre-explorer': ['Try something outside your usual shelves.', '/discover', 'Browse genres'],
  'loyal-fan': ['Finish three books by one author. Tap an author’s name to see more of their books.', '/shelf?shelf=read', 'See my Read shelf'],
  dreamer: ['Add books you hope to read to Want to Read.', '/discover', 'Find books to add'],
  curator: ['Use “New shelf” on your bookshelf to make a collection of your own.', '/shelf', 'Open my bookshelf'],
  'second-helping': ['Open a book you have read again and tick the “Reread” box.', '/shelf?shelf=read', 'Pick a book to reread'],
  'letting-go': ['Move a book you are not enjoying to the DNF shelf, from its shelf button.', '/shelf', 'Open my bookshelf'],
  critic: ['Open a book and give it a star rating.', '/shelf?shelf=read', 'Rate a book'],
  storyteller: ['Write a few words with your star rating. Private journal entries don’t count.', '/shelf?shelf=read', 'Review a book'],
  appreciated: ['Write reviews that other readers tap the heart on.', '/community', 'Visit the community'],
  social: ['Follow other readers to see what they are reading.', '/community', 'Find readers'],
  'goal-getter': ['Set a yearly goal and finish that many books in the year.', '/profile', 'See my reading goal'],
};

function Medal({ a, onOpen }) {
  const Icon = ICONS[a.icon] || Trophy;
  return (
    <article className={cn('card relative flex gap-4 overflow-hidden p-5 transition hover:-translate-y-0.5 hover:shadow-lift focus-within:ring-2 focus-within:ring-silver-600 active:scale-[0.99]', !a.unlocked && 'bg-oat-50/50')}>
      {/* the whole card is the button */}
      <button type="button" onClick={() => onOpen(a)} className="absolute inset-0 z-10 cursor-pointer rounded-2xl" aria-label={`${a.title}: ${a.unlocked ? 'unlocked' : `${a.progress} of ${a.target}`}. Show details`} aria-haspopup="dialog" />
      {a.unlocked && <Sparkle className="absolute top-3 right-3 size-3.5" />}
      <div className="relative h-fit shrink-0">
        <span
          className={cn(
            'flex size-16 items-center justify-center rounded-full ring-4 ring-offset-2 ring-offset-oat-50',
            a.unlocked ? `${TONES[a.group]} ring-oat-300 shadow-soft` : 'bg-cocoa-50 text-cocoa-300 ring-cocoa-50',
          )}
        >
          <Icon className="size-7" strokeWidth={1.7} />
        </span>
        {a.unlocked
          ? <Bow className="absolute -bottom-3 left-1/2 h-6 w-9 -translate-x-1/2" fill="#F9E7C7" />
          : <span className="absolute -right-1 -bottom-1 flex size-6 items-center justify-center rounded-full border border-cocoa/15 bg-oat-50"><Lock className="size-3 text-cocoa-400" /></span>}
      </div>
      <div className="min-w-0 flex-1">
        <h3 className={cn('text-[19px] leading-tight', !a.unlocked && 'text-cocoa-500')}>{a.title}</h3>
        <p className="mt-0.5 text-[13px] text-cocoa-500">{a.description}</p>
        {a.unlocked ? (
          <p className="mt-2 text-[12px] font-semibold tracking-[0.14em] text-silver-700 uppercase">Unlocked</p>
        ) : (
          <div className="mt-2.5 flex items-center gap-2">
            <ProgressBar value={(a.progress / a.target) * 100} size="sm" />
            <span className="shrink-0 text-[12px] text-cocoa-400">{number(a.progress)} / {number(a.target)}</span>
          </div>
        )}
      </div>
    </article>
  );
}

function Details({ a, onClose }) {
  if (!a) return null;
  const Icon = ICONS[a.icon] || Trophy;
  const [tip, to, action] = HOW[a.id] || [a.description, '/shelf', 'Open my bookshelf'];
  const left = Math.max(0, a.target - a.progress);
  return (
    <Modal open onClose={onClose} title={a.title} size="sm">
      <div className="flex flex-col items-center text-center">
        <div className="relative">
          <span className={cn('flex size-28 items-center justify-center rounded-full ring-4 ring-offset-4 ring-offset-oat-50', a.unlocked ? `${TONES[a.group]} ring-oat-300 shadow-lift` : 'bg-cocoa-50 text-cocoa-300 ring-cocoa-50')}>
            <Icon className="size-12" strokeWidth={1.5} />
          </span>
          {a.unlocked
            ? <Bow className="absolute -bottom-4 left-1/2 h-9 w-14 -translate-x-1/2" fill="#F9E7C7" />
            : <span className="absolute -right-1 -bottom-1 flex size-9 items-center justify-center rounded-full border border-cocoa/15 bg-oat-50"><Lock className="size-4 text-cocoa-400" /></span>}
        </div>
        <p className="mt-7 font-serif text-[21px] leading-snug text-cocoa-700">{a.description}</p>
        {a.unlocked ? (
          <p className="mt-2 flex items-center gap-1.5 text-[12px] font-semibold tracking-[0.14em] text-silver-700 uppercase"><Sparkle className="size-3" /> Unlocked</p>
        ) : (
          <div className="mt-4 w-full">
            <ProgressBar value={(a.progress / a.target) * 100} />
            <p className="mt-1.5 text-[13px] text-cocoa-500">{number(a.progress)} of {number(a.target)} — {number(left)} to go</p>
          </div>
        )}
        <p className="mt-4 rounded-2xl bg-oat-100/70 px-4 py-3 text-[14px] text-cocoa-600">{tip}</p>
        <Link to={to} onClick={onClose} className="btn-primary mt-5">{action} <ArrowRight className="size-4" /></Link>
      </div>
    </Modal>
  );
}

export default function Achievements() {
  const [openId, setOpenId] = useState(null);
  const { version } = useShelf();
  const { data, error, reload } = useApi('/achievements', [version]);
  const groups = data ? [...new Set(data.achievements.map((a) => a.group))] : [];

  return (
    <div className="space-y-9">
      <header className="relative overflow-hidden rounded-3xl border border-cocoa/10 bg-mist/60 px-6 py-8 sm:px-10">
        <Sprig className="absolute right-2 bottom-0 hidden h-40 w-32 opacity-90 sm:block" flip />
        <p className="eyebrow">Your milestones</p>
        <h1 className="mt-1 text-[40px] leading-none sm:text-[46px]">Achievements</h1>
        {data ? (
          <div className="mt-4 max-w-md">
            <p className="text-cocoa-600">You’ve unlocked <strong className="font-semibold text-cocoa">{data.unlocked} of {data.total}</strong>. {data.unlocked === data.total ? 'Every single one — incredible!' : 'Keep turning those pages.'}</p>
            <ProgressBar value={(data.unlocked / data.total) * 100} className="mt-3 bg-oat-50" tone="cocoa" />
          </div>
        ) : <Skeleton className="mt-4 h-10 w-72" />}
      </header>

      {error && !data ? <ErrorState error={error} onRetry={reload} /> : !data ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}</div>
      ) : (
        groups.map((group) => {
          const list = data.achievements.filter((a) => a.group === group);
          return (
            <section key={group}>
              <h2 className="section-title mb-4">{group} <span className="font-sans text-sm font-normal text-cocoa-400">{list.filter((a) => a.unlocked).length}/{list.length}</span></h2>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {list.map((a) => <Medal key={a.id} a={a} onOpen={(x) => setOpenId(x.id)} />)}
              </div>
            </section>
          );
        })
      )}
      <Details a={data?.achievements.find((x) => x.id === openId)} onClose={() => setOpenId(null)} />
    </div>
  );
}
