import { useRef, useState } from 'react';
import { BookDown, Check, Download, FileUp } from 'lucide-react';
import Modal from '../ui/Modal';
import { ProgressBar, Spinner } from '../ui';
import { api } from '../../lib/api';
import { useShelf } from '../../context/ShelfContext';
import { readGoodreads } from '../../lib/goodreadsCsv';
import { pluralize } from '../../lib/utils';

const BATCH = 10;
const DNF = /^(dnf|did[-_ ]?not[-_ ]?finish(ed)?|abandoned|gave[-_ ]?up|unfinished)$/i;
const shelfOf = (r) => (DNF.test(r.shelf) || r.shelves.some((s) => DNF.test(s)) ? 'Did Not Finish' : r.shelf === 'read' ? 'Read' : r.shelf === 'currently-reading' ? 'Currently Reading' : 'Want to Read');

function ImportDialog({ onClose }) {
  const { refreshIndex, bump } = useShelf();
  const fileRef = useRef(null);
  const cancelled = useRef(false);
  const [step, setStep] = useState('choose'); // choose | preview | running | done
  const [rows, setRows] = useState([]);
  const [options, setOptions] = useState({ reviews: true, shelves: true });
  const [results, setResults] = useState([]);
  const [error, setError] = useState('');

  const pick = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('That file is too large to be a Goodreads export.');
      const parsed = readGoodreads(await file.text());
      if (!parsed.length) throw new Error('There are no books in that file.');
      setRows(parsed);
      setError('');
      setStep('preview');
    } catch (err) {
      setError(err.message);
    }
  };

  const run = async (list) => {
    cancelled.current = false;
    setStep('running');
    setError('');
    const collected = [];
    setResults([]);
    for (let i = 0; i < list.length && !cancelled.current; i += BATCH) {
      const batch = list.slice(i, i + BATCH);
      try {
        const res = await api.post('/import/goodreads', { rows: batch, options });
        collected.push(...res.results.map((r, k) => ({ ...r, row: batch[k] })));
      } catch (err) {
        collected.push(...batch.map((row) => ({ title: row.title, author: row.author, outcome: 'error', row })));
        setError(err.message);
      }
      setResults([...collected]);
    }
    await refreshIndex();
    bump();
    setStep('done');
  };

  const close = () => { cancelled.current = true; if (step === 'running') bump(); onClose(); };

  const count = (outcome) => results.filter((r) => r.outcome === outcome).length;
  const missing = results.filter((r) => r.outcome === 'notfound');
  const failed = results.filter((r) => r.outcome === 'error');
  const byShelf = rows.reduce((m, r) => m.set(shelfOf(r), (m.get(shelfOf(r)) || 0) + 1), new Map());

  const downloadMissing = () => {
    const quote = (s) => `"${String(s || '').replaceAll('"', '""')}"`;
    const csv = ['Title,Author', ...[...missing, ...failed].map((r) => `${quote(r.title)},${quote(r.author)}`)].join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'readscape-not-imported.csv' });
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <Modal open onClose={close} title="Import from Goodreads" size="lg">
      <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={pick} aria-label="Choose your Goodreads CSV file" />

      {step === 'choose' && (
        <div className="space-y-4">
          <ol className="list-decimal space-y-1.5 pl-5 text-[15px] text-cocoa-600">
            <li>On Goodreads (in a computer browser), open <strong>My Books</strong>.</li>
            <li>Choose <strong>Import and export</strong>, then <strong>Export Library</strong>.</li>
            <li>Download the CSV file and choose it here.</li>
          </ol>
          <button type="button" className="btn-primary w-full py-3" onClick={() => fileRef.current?.click()}><FileUp className="size-4" /> Choose CSV file</button>
          {error && <p className="text-sm text-cocoa-700" role="alert">{error}</p>}
        </div>
      )}

      {step === 'preview' && (
        <div className="space-y-4">
          <p className="text-cocoa-600">Found <strong className="font-semibold text-cocoa">{pluralize(rows.length, 'book')}</strong> in your file.</p>
          <div className="flex flex-wrap gap-2">
            {[...byShelf].map(([name, n]) => <span key={name} className="chip bg-mist/60">{name} · {n}</span>)}
          </div>
          <div className="space-y-2 rounded-2xl border border-cocoa/10 bg-oat-100/60 p-4 text-sm">
            <label className="flex items-center gap-2.5"><input type="checkbox" className="size-4 accent-cocoa" checked={options.reviews} onChange={(e) => setOptions({ ...options, reviews: e.target.checked })} />Import my ratings and reviews <span className="text-cocoa-400">(visible to other readers if your profile is public)</span></label>
            <label className="flex items-center gap-2.5"><input type="checkbox" className="size-4 accent-cocoa" checked={options.shelves} onChange={(e) => setOptions({ ...options, shelves: e.target.checked })} />Turn my other Goodreads shelves into custom shelves</label>
          </div>
          <p className="text-[13px] text-cocoa-400">Books already in your library are left as they are. {rows.length > 100 && 'A large library takes a few minutes; keep this window open.'}</p>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => setStep('choose')}>Choose another file</button>
            <button type="button" className="btn-primary" onClick={() => run(rows)} autoFocus>Import {pluralize(rows.length, 'book')}</button>
          </div>
        </div>
      )}

      {step === 'running' && (
        <div className="space-y-4" role="status">
          <p className="flex items-center gap-2 text-cocoa-600"><Spinner /> Filling your shelves… {results.length} of {rows.length}</p>
          <ProgressBar value={(results.length / rows.length) * 100} />
          <p className="truncate text-[13px] text-cocoa-400">{results.at(-1)?.title || 'Looking up your first books…'}</p>
          <div className="flex justify-end"><button type="button" className="btn-secondary" onClick={() => { cancelled.current = true; }}>Stop after this batch</button></div>
        </div>
      )}

      {step === 'done' && (
        <div className="space-y-4">
          <p className="flex items-center gap-2 font-serif text-2xl font-semibold"><Check className="size-6 text-silver-700" /> {results.length < rows.length ? 'Import stopped' : 'Import complete'}</p>
          <div className="grid grid-cols-3 gap-3 text-center">
            {[['Added', count('added'), 'bg-mist'], ['Already there', count('exists'), 'bg-oat'], ['Not imported', missing.length + failed.length, 'bg-cocoa-100']].map(([label, n, tone]) => (
              <div key={label} className={`rounded-2xl px-2 py-3 ${tone}`}><p className="font-serif text-3xl font-semibold">{n}</p><p className="text-[12.5px] text-cocoa-500">{label}</p></div>
            ))}
          </div>
          {results.some((r) => r.reviewed) && <p className="text-sm text-cocoa-500">{pluralize(results.filter((r) => r.reviewed).length, 'rating')} imported.</p>}
          {missing.length + failed.length > 0 && (
            <div>
              <p className="mb-1.5 text-sm text-cocoa-600">{missing.length > 0 && `${pluralize(missing.length, 'book')} couldn’t be matched confidently. `}{failed.length > 0 && `${pluralize(failed.length, 'book')} failed because the catalogue didn’t respond.`}</p>
              <ul className="max-h-40 overflow-y-auto rounded-xl border border-cocoa/10 bg-oat-100/50 px-3 py-2 text-[13px] text-cocoa-600">
                {[...missing, ...failed].map((r, i) => <li key={`${r.title}${i}`} className="truncate">{r.title}{r.author && ` — ${r.author}`}</li>)}
              </ul>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" className="btn-secondary btn-sm" onClick={downloadMissing}><Download className="size-3.5" /> Download this list</button>
                {failed.length > 0 && <button type="button" className="btn-secondary btn-sm" onClick={() => run(failed.map((r) => r.row))}>Retry the failed ones</button>}
              </div>
            </div>
          )}
          {error && <p className="text-sm text-cocoa-700" role="alert">{error}</p>}
          <div className="flex justify-end"><button type="button" className="btn-primary" onClick={onClose}>Done</button></div>
        </div>
      )}
    </Modal>
  );
}

/** Button that opens the Goodreads import window. */
export default function GoodreadsImport({ className = 'btn-secondary', label = 'Import from Goodreads' }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}><BookDown className="size-4" /> {label}</button>
      {open && <ImportDialog onClose={() => setOpen(false)} />}
    </>
  );
}
