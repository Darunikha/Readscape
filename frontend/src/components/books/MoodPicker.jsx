import { useState } from 'react';
import { Plus } from 'lucide-react';
import { cn } from '../../lib/utils';

const MOODS = ['Obsessed', 'Cried', 'Slow start', 'Can’t put it down', 'Laughed', 'Swooning', 'Shocked', 'Heartbroken', 'Furious', 'Cosy', 'Confused', 'Bored'];
const MAX = 6;
const same = (a, b) => a.toLowerCase() === b.toLowerCase();

/** The moods on a saved entry. */
export function MoodTags({ moods = [], className }) {
  if (!moods.length) return null;
  return (
    <ul className={cn('flex flex-wrap gap-1.5', className)} aria-label="Moods">
      {moods.map((m) => <li key={m} className="rounded-full bg-mist px-2.5 py-0.5 text-[12px] font-medium text-cocoa-700">{m}</li>)}
    </ul>
  );
}

/** Tap moods on or off, or add your own word. */
export default function MoodPicker({ value, onChange }) {
  const [own, setOwn] = useState('');
  const chosen = (mood) => value.some((m) => same(m, mood));
  const full = value.length >= MAX;
  // ready-made moods first, then any of the reader's own that are switched on
  const options = [...MOODS, ...value.filter((m) => !MOODS.some((x) => same(x, m)))];

  const toggle = (mood) => onChange(chosen(mood) ? value.filter((m) => !same(m, mood)) : full ? value : [...value, mood]);
  const addOwn = () => {
    const mood = own.replace(/\s+/g, ' ').trim();
    if (!mood || full) return;
    const known = MOODS.find((x) => same(x, mood));
    if (!chosen(mood)) onChange([...value, known || mood]);
    setOwn('');
  };

  return (
    <fieldset>
      <legend className="mb-1.5 text-[12.5px] text-cocoa-400">Mood{full ? ` — ${MAX} is the most for one entry` : ''}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((mood) => (
          <button
            key={mood}
            type="button"
            aria-pressed={chosen(mood)}
            disabled={full && !chosen(mood)}
            onClick={() => toggle(mood)}
            className={cn('chip px-3 py-1 text-[12.5px] disabled:opacity-40', chosen(mood) ? 'chip-active' : 'hover:border-cocoa/30 hover:bg-mist/50')}
          >
            {mood}
          </button>
        ))}
        <span className="inline-flex items-center gap-1">
          <input
            value={own}
            onChange={(e) => setOwn(e.target.value)}
            onBlur={addOwn} // so a typed mood isn't lost when you go straight to Add entry
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addOwn(); } }}
            maxLength={30}
            placeholder="Your own…"
            aria-label="Add your own mood"
            className="w-28 rounded-full border border-cocoa/15 bg-oat-50 px-3 py-1 text-[12.5px] outline-none focus:border-silver-600"
          />
          {own.trim() && <button type="button" onClick={addOwn} disabled={full} className="icon-btn size-7 bg-mist/70" aria-label="Add mood"><Plus className="size-3.5" /></button>}
        </span>
      </div>
    </fieldset>
  );
}
