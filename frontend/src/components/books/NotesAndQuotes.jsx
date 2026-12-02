import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { Check, Lock, NotebookPen, Pencil, Quote as QuoteIcon, Trash2, X } from 'lucide-react';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { useConfirm } from '../../context/ConfirmContext';
import { useToast } from '../../context/ToastContext';
import { cn } from '../../lib/utils';
import { ErrorState, Skeleton, Spinner } from '../ui';

const NOTE_MAX = 10000;
const QUOTE_MAX = 1500;

/** The text of one saved quote, as a pull-quote with its page. */
export function QuoteText({ quote, className }) {
  return (
    <figure className={cn('relative border-l-2 border-silver pl-4', className)}>
      <blockquote className="font-serif text-[19px] leading-snug whitespace-pre-line text-cocoa-800 italic">“{quote.text}”</blockquote>
      {quote.page && <figcaption className="mt-1.5 text-[12.5px] text-cocoa-400">page {quote.page}</figcaption>}
    </figure>
  );
}

function QuoteForm({ initial, onSave, onCancel, submitLabel }) {
  const [text, setText] = useState(initial?.text || '');
  const [page, setPage] = useState(initial?.page ? String(initial.page) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim()) { setError('Write the quote first'); return; }
    setBusy(true);
    setError('');
    try {
      await onSave({ text: text.trim(), page: page ? Number(page) : null });
      if (!initial) { setText(''); setPage(''); }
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
        rows={initial ? 4 : 3}
        maxLength={QUOTE_MAX}
        placeholder="A line you want to keep…"
        aria-label="Quote"
        className="input resize-y font-serif text-[17px] leading-snug italic"
      />
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={page}
          onChange={(e) => setPage(e.target.value.replace(/\D/g, '').slice(0, 5))}
          inputMode="numeric"
          placeholder="Page (optional)"
          aria-label="Page number"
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

function QuoteItem({ quote, onChange, onDelete }) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <li className="rounded-xl bg-oat-100/70 p-3">
        <QuoteForm
          initial={quote}
          submitLabel="Save"
          onCancel={() => setEditing(false)}
          onSave={async (values) => { await onChange(quote, values); setEditing(false); }}
        />
      </li>
    );
  }
  return (
    <li className="group flex items-start gap-2 rounded-xl px-1 py-1.5">
      <QuoteText quote={quote} className="min-w-0 flex-1" />
      <span className="flex shrink-0 gap-0.5 opacity-60 transition group-focus-within:opacity-100 group-hover:opacity-100">
        <button type="button" className="icon-btn size-8" onClick={() => setEditing(true)} aria-label="Edit quote" title="Edit"><Pencil className="size-3.5" /></button>
        <button type="button" className="icon-btn size-8" onClick={() => onDelete(quote)} aria-label="Delete quote" title="Delete"><Trash2 className="size-3.5" /></button>
      </span>
    </li>
  );
}

/** Private notes and favourite quotes for one book. Only the signed-in reader can see them. */
export default function NotesAndQuotes({ olId }) {
  const toast = useToast();
  const confirm = useConfirm();
  const { data, error, reload, setData } = useApi(`/books/${olId}/notes`, [olId]);
  const { hash } = useLocation();
  const top = useRef(null);
  // Arriving from the Quotes tab (…#notes) scrolls here once the section has loaded.
  useEffect(() => {
    if (hash === '#notes' && data) top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [hash, Boolean(data)]); // eslint-disable-line react-hooks/exhaustive-deps
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const saved = data?.note?.body || '';

  useEffect(() => { if (data) setDraft(data.note?.body || ''); }, [data?.note?.body, olId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setJustSaved(false); }, [draft]);

  const dirty = draft.trim() !== saved;

  const saveNote = async () => {
    setSaving(true);
    try {
      const { note } = await api.put(`/books/${olId}/notes`, { body: draft });
      setData((d) => ({ ...d, note }));
      setDraft(note?.body || '');
      setJustSaved(true);
      toast.success(note ? 'Note saved' : 'Note removed');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const addQuote = async (values) => {
    const { quote } = await api.post(`/books/${olId}/quotes`, values);
    setData((d) => ({ ...d, quotes: [...d.quotes, quote] }));
    toast.success('Quote saved');
  };

  const changeQuote = async (quote, values) => {
    const res = await api.patch(`/quotes/${quote._id}`, values);
    setData((d) => ({ ...d, quotes: d.quotes.map((q) => (q._id === quote._id ? res.quote : q)) }));
  };

  const deleteQuote = async (quote) => {
    const ok = await confirm({ title: 'Delete this quote?', message: `“${quote.text.slice(0, 120)}${quote.text.length > 120 ? '…' : ''}”`, confirmLabel: 'Delete', danger: true });
    if (!ok) return;
    try {
      await api.del(`/quotes/${quote._id}`);
      setData((d) => ({ ...d, quotes: d.quotes.filter((q) => q._id !== quote._id) }));
      toast.info('Quote deleted');
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <section id="notes" ref={top} className="scroll-mt-24 space-y-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <h2 className="section-title">My notes & quotes</h2>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-mist/70 px-3 py-1 text-[12px] font-medium text-cocoa-600"><Lock className="size-3" /> Only you can see these</span>
      </div>

      {error && !data ? <ErrorState error={error} onRetry={reload} /> : !data ? (
        <div className="grid gap-6 lg:grid-cols-2"><Skeleton className="h-56 rounded-2xl" /><Skeleton className="h-56 rounded-2xl" /></div>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <div className="card p-5 sm:p-6">
            <h3 className="flex items-center gap-2 font-serif text-[22px] font-semibold"><NotebookPen className="size-5 text-cocoa-400" /> Notes</h3>
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={7}
              maxLength={NOTE_MAX}
              placeholder="Thoughts, theories, things to remember — just for you."
              aria-label="Private notes"
              className="input mt-3 resize-y leading-relaxed"
            />
            <div className="mt-3 flex items-center justify-between gap-3">
              <span className="text-[12.5px] text-cocoa-400">
                {justSaved ? <span className="inline-flex items-center gap-1 text-silver-700"><Check className="size-3.5" /> Saved</span>
                  : saved && data.note?.updatedAt ? `Last saved ${new Date(data.note.updatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
              </span>
              <span className="flex gap-2">
                {dirty && <button type="button" className="btn-ghost btn-sm" onClick={() => setDraft(saved)}><X className="size-3.5" /> Undo</button>}
                <button type="button" className="btn-primary btn-sm" onClick={saveNote} disabled={!dirty || saving}>{saving && <Spinner />}Save note</button>
              </span>
            </div>
          </div>

          <div className="card p-5 sm:p-6">
            <h3 className="flex items-center gap-2 font-serif text-[22px] font-semibold"><QuoteIcon className="size-5 text-cocoa-400" /> Favourite quotes <span className="font-sans text-sm font-normal text-cocoa-400">{data.quotes.length || ''}</span></h3>
            {data.quotes.length > 0 && (
              <ul className="mt-3 space-y-2">
                {data.quotes.map((q) => <QuoteItem key={q._id} quote={q} onChange={changeQuote} onDelete={deleteQuote} />)}
              </ul>
            )}
            <div className={cn(data.quotes.length ? 'mt-4 border-t border-cocoa/10 pt-4' : 'mt-3')}>
              {!data.quotes.length && <p className="mb-3 text-[14px] text-cocoa-400">Save the lines you never want to forget.</p>}
              <QuoteForm submitLabel="Add quote" onSave={addQuote} />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
