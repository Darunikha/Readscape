import { useState } from 'react';
import { Check, Repeat } from 'lucide-react';
import { useShelf } from '../../context/ShelfContext';
import { cn } from '../../lib/utils';

/** The "Reread" tick box. Only shown for books that are on one of your shelves. */
export default function RereadCheckbox({ book, className }) {
  const { entries, toggleReread } = useShelf();
  const [busy, setBusy] = useState(false);
  const entry = entries[book.olId];
  if (!entry) return null;

  const change = async () => {
    setBusy(true);
    await toggleReread(book);
    setBusy(false);
  };

  return (
    <label className={cn('inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-cocoa-700 select-none', busy && 'opacity-60', className)}>
      <input type="checkbox" className="peer sr-only" checked={Boolean(entry.reread)} onChange={change} disabled={busy} />
      <span className={cn(
        'inline-flex size-5 shrink-0 items-center justify-center rounded-md border transition peer-focus-visible:ring-3 peer-focus-visible:ring-mist',
        entry.reread ? 'border-cocoa bg-cocoa text-oat-50' : 'border-cocoa/35 bg-oat-50 text-transparent',
      )}
      >
        <Check className="size-3.5" strokeWidth={3} />
      </span>
      <Repeat className="size-4 text-silver-700" />
      Reread
    </label>
  );
}
