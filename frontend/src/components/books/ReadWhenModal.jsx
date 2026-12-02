import { useEffect, useState } from 'react';
import { CalendarDays, History, Sparkles } from 'lucide-react';
import Modal from '../ui/Modal';
import BookCover from './BookCover';
import { cn, todayInput } from '../../lib/utils';

const CHOICES = [
  { value: 'now', icon: Sparkles, title: 'I just finished it', note: 'Counts towards this year’s reading goal and stats.' },
  { value: 'date', icon: CalendarDays, title: 'I finished it on a certain day', note: 'Counts for the year you pick.' },
  { value: 'earlier', icon: History, title: 'I read it a while ago', note: 'Added to Read without a date. It won’t count towards any year or your goal.' },
];

/**
 * Asked whenever a book is marked as Read, so books finished years ago
 * don't get today's date.
 */
export default function ReadWhenModal({ request, onAnswer }) {
  const [choice, setChoice] = useState('now');
  const [date, setDate] = useState(todayInput());

  useEffect(() => { if (request) { setChoice('now'); setDate(todayInput()); } }, [request]);
  // Escape closes only this question, not a window underneath it (like Add books).
  useEffect(() => {
    if (!request) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onAnswer(null); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [request, onAnswer]);
  if (!request) return null;
  const { book } = request;

  const confirm = (e) => {
    e.preventDefault();
    if (choice === 'earlier') onAnswer({ readEarlier: true });
    else if (choice === 'date' && date) onAnswer({ finishedAt: date });
    else onAnswer({});
  };

  return (
    <Modal open onClose={() => onAnswer(null)} title="When did you read it?" size="sm">
      <form onSubmit={confirm} className="space-y-4">
        <div className="flex items-center gap-3">
          <BookCover book={book} size="S" className="w-12 shrink-0" />
          <p className="min-w-0 font-serif text-[19px] leading-snug font-semibold">{book.title}</p>
        </div>

        <div className="space-y-2" role="radiogroup" aria-label="When you finished">
          {CHOICES.map(({ value, icon: Icon, title, note }) => (
            <label
              key={value}
              className={cn(
                'flex cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition',
                choice === value ? 'border-cocoa/40 bg-mist/50' : 'border-cocoa/10 hover:bg-oat-100/70',
              )}
            >
              <input type="radio" name="when" value={value} checked={choice === value} onChange={() => setChoice(value)} className="mt-1 size-4 accent-cocoa" />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 font-medium text-cocoa"><Icon className="size-4 text-cocoa-400" />{title}</span>
                <span className="mt-0.5 block text-[13px] text-cocoa-500">{note}</span>
                {value === 'date' && choice === 'date' && (
                  <input
                    type="date"
                    value={date}
                    max={todayInput()}
                    onChange={(e) => setDate(e.target.value)}
                    className="input mt-2.5 w-full"
                    aria-label="Date finished"
                    autoFocus
                  />
                )}
              </span>
            </label>
          ))}
        </div>

        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={() => onAnswer(null)}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={choice === 'date' && !date}>Add to Read</button>
        </div>
      </form>
    </Modal>
  );
}
