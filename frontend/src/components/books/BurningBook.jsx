import { useMemo } from 'react';
import BookCover from './BookCover';

/*
 * The DNF send-off: the book appears, catches fire from the bottom, chars and
 * burns away behind a ragged glowing edge while embers and ash drift off.
 * Pure CSS/SVG (keyframes live in index.css); it's only a visual effect.
 */
const W = 126;
const H = 188;

const FLAMES = [
  { x: -6, s: 0.8, d: 0 }, { x: 12, s: 1.15, d: 0.18 }, { x: 32, s: 0.9, d: 0.07 }, { x: 50, s: 1.35, d: 0.25 },
  { x: 72, s: 1, d: 0.12 }, { x: 92, s: 1.2, d: 0.03 }, { x: 110, s: 0.75, d: 0.2 },
];

function Flame({ x, s, d }) {
  return (
    <svg
      viewBox="0 0 30 50"
      className="absolute bottom-0 origin-bottom"
      style={{ left: x, width: 30 * s, height: 50 * s, animation: `flame-flicker 0.42s ease-in-out ${d}s infinite alternate` }}
    >
      <path d="M15 0C17 12 29 19 28 33C27 44 21 50 15 50S3 45 2 35C1 25 9 22 10 13C13 17 13 21 15 23C18 16 13 9 15 0Z" fill="#e8662a" opacity="0.92" />
      <path d="M15 16C17 24 24 28 23 37C22 45 19 50 15 50S7 46 7 39C7 32 12 29 12 24C14 27 14 29 16 31C17 26 14 22 15 16Z" fill="#f7a336" />
      <path d="M15 31C17 36 20 38 19 43C18.5 47 17 50 15 50S11 47 11 43C11 39 14 36 15 31Z" fill="#ffe39a" />
    </svg>
  );
}

export default function BurningBook({ book }) {
  // Random but fixed for this animation, so embers don't jump around on re-render.
  const embers = useMemo(() => Array.from({ length: 22 }, () => ({
    left: Math.random() * (W - 6),
    top: 20 + Math.random() * (H - 30),
    size: 2 + Math.random() * 4,
    dx: (Math.random() - 0.5) * 120,
    dy: -(70 + Math.random() * 130),
    delay: 0.45 + Math.random() * 1.3,
    dur: 0.8 + Math.random() * 0.7,
    ash: Math.random() < 0.3,
  })), []);

  return (
    <div className="relative" style={{ width: W, height: H }}>
      {/* warm glow behind the book */}
      <div className="absolute -inset-16 animate-[burn-glow_2.7s_ease-in-out_both] rounded-full bg-[radial-gradient(circle,rgb(255_140_40/0.55),rgb(255_140_40/0)_65%)]" />

      {/* the book, eaten away from the bottom along a ragged edge */}
      <div className="absolute inset-0 animate-[burn-away_2.7s_linear_both]">
        <div className="size-full animate-[burn-char_2.7s_ease-in_both] overflow-hidden rounded-r-[4px] rounded-l-[2px] shadow-book">
          <BookCover book={book} className="!size-full" rounded="rounded-none" shadow={false} />
        </div>
      </div>

      {/* glowing burn line + flames, travelling up in step with the edge */}
      <div className="absolute inset-x-0 h-0 animate-[burn-line_2.7s_linear_both]">
        <div className="absolute inset-x-0 bottom-0 h-9 bg-[linear-gradient(to_top,#ffd36b,#f2742b_28%,rgb(52_24_12/0.9)_55%,rgb(52_24_12/0))] blur-[1px]" />
        <div className="absolute inset-x-0 -bottom-1">
          {FLAMES.map((f) => <Flame key={f.x} {...f} />)}
        </div>
      </div>

      {embers.map((e, i) => (
        <span
          key={i}
          className="absolute rounded-full"
          style={{
            left: e.left,
            top: e.top,
            width: e.size,
            height: e.size,
            opacity: 0,
            background: e.ash ? '#4a3a34' : '#ffb347',
            boxShadow: e.ash ? 'none' : '0 0 6px 2px rgb(255 130 30 / 0.8)',
            '--dx': `${e.dx}px`,
            '--dy': `${e.ash ? -e.dy * 0.6 : e.dy}px`, // ash sinks, embers rise
            animation: `ember ${e.dur}s ease-out ${e.delay}s both`,
          }}
        />
      ))}
    </div>
  );
}
