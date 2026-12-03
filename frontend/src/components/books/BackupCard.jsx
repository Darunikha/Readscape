import { useRef, useState } from 'react';
import { Download, ShieldCheck, Upload } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useShelf } from '../../context/ShelfContext';
import { useConfirm } from '../../context/ConfirmContext';
import { useToast } from '../../context/ToastContext';
import { Spinner } from '../ui';
import { pluralize, todayInput, formatDate } from '../../lib/utils';

const LAST_KEY = 'readscape.lastBackup';

/** Download the whole library as a file, or restore it from one. */
export default function BackupCard() {
  const { user } = useAuth();
  const { refreshIndex, bump } = useShelf();
  const confirm = useConfirm();
  const toast = useToast();
  const fileRef = useRef(null);
  const [busy, setBusy] = useState('');
  const [last, setLast] = useState(() => { try { return localStorage.getItem(`${LAST_KEY}.${user._id}`); } catch { return null; } });

  const download = async () => {
    setBusy('download');
    try {
      const data = await api.get('/backup');
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `readscape-backup-${user.username}-${todayInput()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      const now = new Date().toISOString();
      try { localStorage.setItem(`${LAST_KEY}.${user._id}`, now); } catch { /* ignore */ }
      setLast(now);
      toast.success(`Backup downloaded: ${pluralize(data.shelf.length, 'book')} and ${pluralize(data.reviews.length, 'review')}`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy('');
    }
  };

  const restore = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    let data;
    try {
      data = JSON.parse(await file.text());
      if (data?.app !== 'readscape' || !Array.isArray(data.shelf)) throw new Error('not a backup');
    } catch {
      toast.error('That file isn’t a Readscape backup');
      return;
    }
    const ok = await confirm({
      title: 'Restore this backup?',
      message: `It holds ${pluralize(data.shelf.length, 'book')} and ${pluralize(data.reviews?.length || 0, 'review')}, saved ${formatDate(data.exportedAt)}. Books in the file are added or updated to match it. Nothing is deleted.`,
      confirmLabel: 'Restore',
    });
    if (!ok) return;
    setBusy('restore');
    try {
      const { restored } = await api.post('/backup', data);
      await refreshIndex();
      bump();
      toast.success(`Restored ${pluralize(restored.shelf, 'book')}, ${pluralize(restored.reviews, 'review')} and ${pluralize(restored.customShelves, 'custom shelf', 'custom shelves')}${restored.journal || restored.quotes ? `, ${pluralize(restored.journal, 'journal entry', 'journal entries')} and ${pluralize(restored.quotes, 'quote')}` : ''}${restored.skipped ? ` (${restored.skipped} skipped)` : ''}`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy('');
    }
  };

  return (
    <section className="card p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-mist"><ShieldCheck className="size-5 text-silver-700" /></span>
          <div>
            <h2 className="font-serif text-[24px] leading-tight font-semibold">Back up your library</h2>
            <p className="mt-0.5 max-w-xl text-sm text-cocoa-500">Save your shelves, progress, reviews, custom shelves and goals to a file. Keep a copy somewhere safe, like Google Drive.</p>
            <p className="mt-1 text-[12.5px] text-cocoa-400">{last ? `Last downloaded on this device: ${formatDate(last)}` : 'No backup downloaded on this device yet.'}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-primary" onClick={download} disabled={Boolean(busy)}>{busy === 'download' ? <Spinner /> : <Download className="size-4" />}Download backup</button>
          <button type="button" className="btn-secondary" onClick={() => fileRef.current?.click()} disabled={Boolean(busy)}>{busy === 'restore' ? <Spinner /> : <Upload className="size-4" />}Restore</button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={restore} aria-label="Choose a backup file" />
        </div>
      </div>
    </section>
  );
}
