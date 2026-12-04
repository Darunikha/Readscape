import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Bow, Sparkle } from '../decor/Decor';

const DURATION_MS = 3600;

export const prefersStillness = () => {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};

/**
 * Plays after a journal entry is saved: the page you wrote goes into your diary,
 * the cover swings shut and a padlock clicks closed.
 */
export default function JournalLocked({ text, onDone }) {
  useEffect(() => {
    const t = setTimeout(onDone, DURATION_MS);
    return () => clearTimeout(t);
  }, [onDone]);

  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[75] flex items-center justify-center" role="status" aria-live="polite">
      <div className="absolute inset-0 animate-[diary-veil_3.6s_ease-in-out_both] bg-[radial-gradient(circle_at_center,rgb(249_231_199/0.95),rgb(104_79_72/0.45)_85%)]" />
      <div className="relative flex animate-[diary-stage_3.6s_ease-in-out_both] flex-col items-center gap-9">
        <div className="relative h-[270px] w-[200px] animate-[diary-click_3.6s_ease-out_both]" style={{ perspective: 1100 }}>
          {/* back cover and pages */}
          <span className="absolute inset-0 rounded-l-md rounded-r-2xl bg-cocoa-700 shadow-[0_22px_40px_-14px_rgb(70_40_20/0.7)]" />
          <div className="absolute top-2 right-2 bottom-2 left-3 overflow-hidden rounded-r-xl bg-oat-50 shadow-[inset_8px_0_12px_-8px_rgb(70_40_20/0.35)]">
            <div className="animate-[diary-page_3.6s_ease-out_both] px-4 pt-5">
              <p className="line-clamp-6 font-serif text-[15px] leading-6 break-words text-cocoa-700 italic [background:repeating-linear-gradient(transparent_0_23px,rgb(147_168_173/0.45)_23px_24px)]">
                {text || 'Dear diary…'}
              </p>
              {[0, 1, 2].map((i) => <span key={i} className="mt-6 block h-px bg-silver/45" />)}
            </div>
          </div>

          {/* front cover, hinged on the left */}
          <div className="absolute inset-0 origin-left animate-[diary-cover_3.6s_cubic-bezier(0.55,0,0.25,1)_both] [transform-style:preserve-3d]">
            <div className="absolute inset-0 flex flex-col items-center rounded-l-md rounded-r-2xl bg-cocoa pt-12 [backface-visibility:hidden]">
              <span className="absolute inset-y-0 left-3 w-px bg-oat/30" />
              <span className="absolute inset-3 left-6 rounded-r-xl border border-oat/40" />
              <Bow className="h-10 w-14" fill="#F9E7C7" />
              <span className="mt-3 font-serif text-[25px] font-semibold text-oat">My journal</span>
              <span className="mt-1 text-[10px] tracking-[0.25em] text-oat-200/80 uppercase">private</span>
            </div>
            {/* inside of the cover, seen while the book is open */}
            <div className="absolute inset-0 rounded-l-2xl rounded-r-md bg-cocoa-100 [backface-visibility:hidden] [transform:rotateY(180deg)]" />
          </div>

          {/* strap and padlock */}
          <span className="absolute top-[178px] -right-3 h-9 w-[88px] origin-right animate-[diary-strap_3.6s_ease-out_both] rounded-l-lg bg-cocoa-800 shadow-soft" />
          <svg viewBox="0 0 64 80" className="absolute top-[150px] right-[34px] h-[80px] w-[64px] animate-[diary-lock_3.6s_ease-out_both] drop-shadow-[0_4px_5px_rgb(40_20_10/0.45)]" aria-hidden>
            <g className="animate-[diary-shackle_3.6s_cubic-bezier(0.6,0,0.9,0.5)_both]">
              <path d="M17 40V26a15 15 0 0 1 30 0v14" fill="none" stroke="#93A8AD" strokeWidth="7" strokeLinecap="round" />
              <path d="M17 38V26a15 15 0 0 1 15-15" fill="none" stroke="#D6E9ED" strokeWidth="2" strokeLinecap="round" />
            </g>
            <rect x="7" y="36" width="50" height="40" rx="9" fill="#F0D7AB" stroke="#684F48" strokeWidth="2" />
            <path d="M14 43c6-3 18-4 28-2" fill="none" stroke="#FEFAF3" strokeWidth="3" strokeLinecap="round" />
            <circle cx="32" cy="54" r="5.5" fill="#684F48" />
            <path d="M32 56v10" stroke="#684F48" strokeWidth="4.5" strokeLinecap="round" />
          </svg>
          {[['-top-3 -right-6', 'size-5'], ['top-[120px] -left-9', 'size-4'], ['bottom-3 -right-9', 'size-3.5'], ['-top-6 left-8', 'size-3']].map(([place, size]) => (
            <span key={place} className={`absolute ${place} animate-[diary-sparkle_3.6s_ease-out_both]`}><Sparkle className={size} color="#FEFAF3" /></span>
          ))}
        </div>

        <p className="animate-[diary-words_3.6s_ease-out_both] rounded-full bg-oat-50 px-5 py-2 text-center font-serif text-[19px] font-semibold text-cocoa shadow-lift">
          Locked away — only you can read it
        </p>
      </div>
    </div>,
    document.body,
  );
}
