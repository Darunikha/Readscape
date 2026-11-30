import {
  BookMarked, BookOpen, Compass, Crown, Feather, FileText, Flame, FolderHeart, Heart, Library, Lock, Mountain,
  PenLine, Repeat, Sparkles, Sprout, Star, Target, Trophy, Users, Weight,
} from 'lucide-react';
import { useApi } from '../lib/useApi';
import { useShelf } from '../context/ShelfContext';
import { cn } from '../lib/utils';
import { ErrorState, ProgressBar, Skeleton } from '../components/ui';
import { Bow, Sparkle, Sprig } from '../components/decor/Decor';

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

function Medal({ a }) {
  const Icon = ICONS[a.icon] || Trophy;
  return (
    <article className={cn('card relative flex gap-4 overflow-hidden p-5 transition', a.unlocked ? 'hover:-translate-y-0.5 hover:shadow-lift' : 'bg-oat-50/50')}>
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

export default function Achievements() {
  const { version } = useShelf();
  const { data, error, reload } = useApi('/achievements', [version]);
  const groups = data ? [...new Set(data.achievements.map((a) => a.group))] : [];

  return (
    <div className="space-y-9">
      <header className="relative overflow-hidden rounded-3xl border border-cocoa/10 bg-mist/60 px-6 py-8 sm:px-10">
        <Sprig className="absolute -right-2 -bottom-4 hidden h-40 w-32 opacity-90 sm:block" flip />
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
                {list.map((a) => <Medal key={a.id} a={a} />)}
              </div>
            </section>
          );
        })
      )}
    </div>
  );
}
