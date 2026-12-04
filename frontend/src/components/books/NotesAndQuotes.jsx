import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { Lock, NotebookPen, Pencil, Quote as QuoteIcon, Trash2 } from 'lucide-react';
import MoodPicker, { MoodTags } from './MoodPicker';
import JournalLocked, { prefersStillness } from './JournalLocked';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { useConfirm } from '../../context/ConfirmContext';
import { useToast } from '../../context/ToastContext';
import { cn } from '../../lib/utils';
import { ErrorState, Skeleton, Spinner } from '../ui';

const SHOWN_AT_FIRST = 4;
const preview = (text) => `“${text.slice(0, 120)}${text.length > 120 ? '…' : ''}”`;
const entryDate = (iso) => new Date(iso).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

/** The text of one saved quote, as a pull-quote with its page. */
export function QuoteText({ quote, className }) {
  return (
    <figure className={cn('relative border-l-2 border-silver pl-4', className)}>
      <blockquote className="font-serif text-[19px] leading-snug whitespace-pre-line text-cocoa-800 italic">“{quote.text}”</blockquote>
      {quote.page && <figcaption className="mt-1.5 text-[12.5px] text-cocoa-400">page {quote.page}</figcaption>}
    </figure>
  );
}

/** Writing box with an optional page number, used for journal entries and quotes alike. */
function WritingForm({ initial, initialText = '', onSave, onCancel, submitLabel, label, placeholder, emptyError, maxLength, rows, textClass, withMoods = false }) {
  const [text, setText] = useState(initialText);
  const [moods, setMoods] = useState(initial?.moods || []);
  const [page, setPage] = useState(initial?.page ? String(initial.page) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim() && !moods.length) { setError(emptyError); return; }
    setBusy(true);
    setError('');
    try {
      await onSave(text.trim(), page ? Number(page) : null, moods);
      if (!initial) { setText(''); setPage(''); setMoods([]); }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-2.5">
      <textarea
        value={text}
        onChange={(e) => { setText(e.target.value); setError(''); }}
        rows={rows}
        maxLength={maxLength}
        placeholder={placeholder}
        aria-label={label}
        className={cn('input resize-y', textClass)}
      />
      {withMoods && <MoodPicker value={moods} onChange={(m) => { setMoods(m); setError(''); }} />}
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={page}
          onChange={(e) => setPage(e.target.value.replace(/\D/g, '').slice(0, 5))}
          inputMode="numeric"
          placeholder="Page (optional)"
          aria-label={`${label} page number`}
          className="input w-36 py-2 text-sm"
        />
        <span className="ml-auto flex gap-2">
          {onCancel && <button type="button" className="btn-ghost btn-sm" onClick={onCancel}>Cancel</button>}
          <button type="submit" className="btn-primary btn-sm" disabled={busy}>{busy && <Spinner />}{submitLabel}</button>
        </span>
      </div>
      {error && <p className="text-sm text-cocoa-700" role="alert">{error}</p>}
    </form>
  );
}

const JOURNAL_FIELD = { label: 'Journal entry', placeholder: 'How are you feeling about it right now?', emptyError: 'Write something or pick a mood first', maxLength: 10000, textClass: 'leading-relaxed', withMoods: true };
const QUOTE_FIELD = { label: 'Quote', placeholder: 'A line you want to keep…', emptyError: 'Write the quote first', maxLength: 1500, textClass: 'font-serif text-[17px] leading-snug italic' };

function ItemActions({ what, onEdit, onDelete }) {
  return (
    <span className="flex shrink-0 gap-0.5 opacity-60 transition group-focus-within:opacity-100 group-hover:opacity-100">
      <button type="button" className="icon-btn size-8" onClick={onEdit} aria-label={`Edit ${what}`} title="Edit"><Pencil className="size-3.5" /></button>
      <button type="button" className="icon-btn size-8" onClick={onDelete} aria-label={`Delete ${what}`} title="Delete"><Trash2 className="size-3.5" /></button>
    </span>
  );
}

/** One saved item that can be edited in place. */
function Editable({ item, text, field, what, rows, onChange, onDelete, children }) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <li className="rounded-xl bg-oat-100/70 p-3">
        <WritingForm
          {...field}
          initial={item}
          initialText={text}
          rows={rows}
          submitLabel="Save"
          onCancel={() => setEditing(false)}
          onSave={async (value, page, moods) => { await onChange(item, value, page, moods); setEditing(false); }}
        />
      </li>
    );
  }
  return (
    <li className="group flex items-start gap-2 rounded-xl px-1 py-1.5">
      {children}
      <ItemActions what={what} onEdit={() => setEditing(true)} onDelete={() => onDelete(item)} />
    </li>
  );
}

/** A private, dated journal and favourite quotes for one book. Only the signed-in reader can see them. */
export default function NotesAndQuotes({ olId }) {
  const toast = useToast();
  const confirm = useConfirm();
  const { data, error, reload, setData } = useApi(`/books/${olId}/notes`, [olId]);
  const [showAll, setShowAll] = useState(false);
  const [locking, setLocking] = useState(null); // the entry being locked away
  const unlockScreen = useCallback(() => setLocking(null), []);
  const { hash } = useLocation();
  const top = useRef(null);
  // Arriving from the Quotes tab (…#notes) scrolls here once the section has loaded.
  useEffect(() => {
    if (hash === '#notes' && data) top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [hash, Boolean(data)]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setShowAll(false); }, [olId]);

  const addEntry = async (body, page, moods) => {
    const { entry } = await api.post(`/books/${olId}/journal`, { body, page, moods });
    setData((d) => ({ ...d, entries: [entry, ...d.entries] }));
    if (prefersStillness()) toast.success('Added to your journal');
    else setLocking({ id: entry._id, text: entry.body || entry.moods.join(', ') });
  };

  const changeEntry = async (item, body, page, moods) => {
    const { entry } = await api.patch(`/journal/${item._id}`, { body, page, moods });
    setData((d) => ({ ...d, entries: d.entries.map((e) => (e._id === item._id ? entry : e)) }));
  };

  const addQuote = async (text, page) => {
    const { quote } = await api.post(`/books/${olId}/quotes`, { text, page });
    setData((d) => ({ ...d, quotes: [...d.quotes, quote] }));
    toast.success('Quote saved');
  };

  const changeQuote = async (item, text, page) => {
    const { quote } = await api.patch(`/quotes/${item._id}`, { text, page });
    setData((d) => ({ ...d, quotes: d.quotes.map((q) => (q._id === item._id ? quote : q)) }));
  };

  /** Asks first, then removes the item from the server and the list. */
  const remover = (kind, list, path, textOf) => async (item) => {
    const ok = await confirm({ title: `Delete this ${kind}?`, message: preview(textOf(item)), confirmLabel: 'Delete', danger: true });
    if (!ok) return;
    try {
      await api.del(`${path}/${item._id}`);
      setData((d) => ({ ...d, [list]: d[list].filter((x) => x._id !== item._id) }));
      toast.info(`${kind[0].toUpperCase()}${kind.slice(1)} deleted`);
    } catch (err) {
      toast.error(err.message);
    }
  };
  const deleteEntry = remover('entry', 'entries', '/journal', (e) => e.body || e.moods.join(', '));
  const deleteQuote = remover('quote', 'quotes', '/quotes', (q) => q.text);

  const entries = data?.entries || [];
  const visible = showAll ? entries : entries.slice(0, SHOWN_AT_FIRST);

  return (
    <section id="notes" ref={top} className="scroll-mt-24 space-y-5">
      {locking && <JournalLocked key={locking.id} text={locking.text} onDone={unlockScreen} />}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <h2 className="section-title">My journal & quotes</h2>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-mist/70 px-3 py-1 text-[12px] font-medium text-cocoa-600"><Lock className="size-3" /> Only you can see these</span>
      </div>

      {error && !data ? <ErrorState error={error} onRetry={reload} /> : !data ? (
        <div className="grid gap-6 lg:grid-cols-2"><Skeleton className="h-56 rounded-2xl" /><Skeleton className="h-56 rounded-2xl" /></div>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <div className="card p-5 sm:p-6">
            <h3 className="flex items-center gap-2 font-serif text-[22px] font-semibold"><NotebookPen className="size-5 text-cocoa-400" /> Journal <span className="font-sans text-sm font-normal text-cocoa-400">{entries.length || ''}</span></h3>
            <p className="mt-1 mb-3 text-[13.5px] text-cocoa-400">Each entry is dated, so you can look back at how you felt along the way. <Link to="/journal" className="font-medium text-silver-700 hover:underline">See your whole journal</Link></p>
            <WritingForm {...JOURNAL_FIELD} rows={4} submitLabel="Add entry" onSave={addEntry} />

            {entries.length > 0 && (
              <ol className="mt-5 space-y-3 border-t border-cocoa/10 pt-4">
                {visible.map((e) => (
                  <Editable key={e._id} item={e} text={e.body} field={JOURNAL_FIELD} what="entry" rows={5} onChange={changeEntry} onDelete={deleteEntry}>
                    <article className="min-w-0 flex-1 border-l-2 border-cocoa-200 pl-4">
                      <p className="text-[12px] font-semibold tracking-wide text-silver-700 uppercase">
                        <time dateTime={e.createdAt}>{entryDate(e.createdAt)}</time>{e.page ? ` · page ${e.page}` : ''}
                      </p>
                      <MoodTags moods={e.moods} className="mt-1.5" />
                      {e.body && <p className="mt-1.5 leading-relaxed break-words whitespace-pre-line text-cocoa-800">{e.body}</p>}
                    </article>
                  </Editable>
                ))}
              </ol>
            )}
            {entries.length > SHOWN_AT_FIRST && (
              <button type="button" className="mt-3 text-sm font-medium text-silver-700 hover:underline" onClick={() => setShowAll(!showAll)}>
                {showAll ? 'Show fewer' : `Show all ${entries.length} entries`}
              </button>
            )}
          </div>

          <div className="card p-5 sm:p-6">
            <h3 className="flex items-center gap-2 font-serif text-[22px] font-semibold"><QuoteIcon className="size-5 text-cocoa-400" /> Favourite quotes <span className="font-sans text-sm font-normal text-cocoa-400">{data.quotes.length || ''}</span></h3>
            {data.quotes.length > 0 && (
              <ul className="mt-3 space-y-2">
                {data.quotes.map((q) => (
                  <Editable key={q._id} item={q} text={q.text} field={QUOTE_FIELD} what="quote" rows={4} onChange={changeQuote} onDelete={deleteQuote}>
                    <QuoteText quote={q} className="min-w-0 flex-1" />
                  </Editable>
                ))}
              </ul>
            )}
            <div className={cn(data.quotes.length ? 'mt-4 border-t border-cocoa/10 pt-4' : 'mt-3')}>
              {!data.quotes.length && <p className="mb-3 text-[14px] text-cocoa-400">Save the lines you never want to forget.</p>}
              <WritingForm {...QUOTE_FIELD} rows={3} submitLabel="Add quote" onSave={addQuote} />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
