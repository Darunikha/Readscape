import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { bookSummary, coverUrl, SHELVES } from '../lib/utils';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';
import ProgressModal from '../components/books/ProgressModal';
import BookAddedAnimation from '../components/books/BookAddedAnimation';
import GoalCelebration from '../components/books/GoalCelebration';
import ReadWhenModal from '../components/books/ReadWhenModal';

const ShelfContext = createContext(null);

/**
 * Global shelf state: which books are on which shelf (so every book card knows
 * its status), custom shelves, and the reading-progress modal.
 * `version` increments on every change so pages can refetch.
 */
export function ShelfProvider({ children }) {
  const { user } = useAuth();
  const toast = useToast();
  const [entries, setEntries] = useState({}); // olId -> { _id, status }
  const [customShelves, setCustomShelves] = useState([]);
  const [version, setVersion] = useState(0);
  const [progressEntry, setProgressEntry] = useState(null);
  const [addedEvent, setAddedEvent] = useState(null);
  const [whenRequest, setWhenRequest] = useState(null); // asking when a book was read

  /** Asks when a book was finished; resolves to the answer, or null if the reader cancels. */
  const askWhenRead = useCallback((book) => new Promise((resolve) => setWhenRequest({ book, resolve })), []);
  const answerWhen = useCallback((answer) => { setWhenRequest((r) => { r?.resolve(answer); return null; }); }, []);

  /** Plays the shelf animation: a spinning book, or a burning one for DNF (skipped for reduced motion). */
  const celebrate = useCallback((book, label, status) => {
    try { if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch { /* ignore */ }
    const start = () => setAddedEvent({ id: Date.now(), book, label, status });
    if (!book.coverId) { start(); return; }
    // Wait (briefly) for the cover so the spinning book never shows a blank face.
    let started = false;
    const go = () => { if (!started) { started = true; start(); } };
    const img = new Image();
    img.onload = go;
    img.onerror = go;
    img.src = coverUrl(book.coverId, 'M');
    setTimeout(go, 1500);
  }, []);
  const clearAdded = useCallback(() => setAddedEvent(null), []);

  const bump = useCallback(() => setVersion((v) => v + 1), []);

  const refreshIndex = useCallback(async () => {
    if (!user) return;
    try {
      const data = await api.get('/shelf/index');
      setEntries(Object.fromEntries(data.entries.map((e) => [e.olId, e])));
      setCustomShelves(data.customShelves);
    } catch { /* non-critical; cards just won't show status */ }
  }, [user]);

  useEffect(() => {
    if (user) refreshIndex();
    else { setEntries({}); setCustomShelves([]); }
  }, [user, refreshIndex]);

  const setStatus = useCallback(async (book, status) => {
    const existing = entries[book.olId];
    // Choosing Read asks when it was read, so books finished long ago aren't counted as read today.
    let when = {};
    if (status === 'read' && existing?.status !== 'read') {
      when = await askWhenRead(book);
      if (!when) return undefined;
    }
    try {
      const { entry, unchanged } = existing
        ? await api.patch(`/shelf/${existing._id}`, { status, ...(when.readEarlier ? { finishedAt: null } : when) }).then((r) => ({ entry: r.entry }))
        : await api.post('/shelf', { book: bookSummary(book), status, ...when });
      setEntries((m) => ({ ...m, [book.olId]: { _id: entry._id, olId: book.olId, status: entry.status, reread: entry.reread } }));
      if (!unchanged) {
        toast.success(`${existing ? 'Moved' : 'Added'} to ${SHELVES[status].label}${when.readEarlier ? ' — without a date, so it won’t count towards any year' : ''}`);
        celebrate(book, existing ? `Moved to ${SHELVES[status].label}` : `Added to ${SHELVES[status].label}`, status);
        bump();
      }
      return entry;
    } catch (err) {
      toast.error(err.message);
      throw err;
    }
  }, [entries, toast, bump, celebrate, askWhenRead]);

  const removeFromShelves = useCallback(async (book) => {
    const existing = entries[book.olId];
    if (!existing) return;
    try {
      await api.del(`/shelf/${existing._id}`);
      setEntries((m) => { const n = { ...m }; delete n[book.olId]; return n; });
      toast.info(`Removed “${book.title}” from your shelves`);
      bump();
    } catch (err) {
      toast.error(err.message);
    }
  }, [entries, toast, bump]);

  const toggleReread = useCallback(async (book) => {
    const existing = entries[book.olId];
    if (!existing) return;
    try {
      const { entry } = await api.patch(`/shelf/${existing._id}`, { reread: !existing.reread });
      setEntries((m) => ({ ...m, [book.olId]: { _id: entry._id, olId: book.olId, status: entry.status, reread: entry.reread } }));
      toast.success(entry.reread ? `Marked “${book.title}” as a reread` : `Removed the reread tick from “${book.title}”`);
      bump();
    } catch (err) {
      toast.error(err.message);
    }
  }, [entries, toast, bump]);

  const toggleCustom = useCallback(async (shelf, book) => {
    const on = shelf.olIds.includes(book.olId);
    try {
      if (on) await api.del(`/custom-shelves/${shelf._id}/books/${book.olId}`);
      else await api.post(`/custom-shelves/${shelf._id}/books`, { book: bookSummary(book) });
      setCustomShelves((list) => list.map((s) => (s._id === shelf._id
        ? { ...s, olIds: on ? s.olIds.filter((id) => id !== book.olId) : [...s.olIds, book.olId], count: s.count + (on ? -1 : 1) }
        : s)));
      toast.success(on ? `Removed from “${shelf.name}”` : `Added to “${shelf.name}”`);
      if (!on) celebrate(book, `Added to “${shelf.name}”`);
      bump();
    } catch (err) {
      toast.error(err.message);
    }
  }, [toast, bump, celebrate]);

  const createShelf = useCallback(async (name) => {
    const { shelf } = await api.post('/custom-shelves', { name });
    setCustomShelves((list) => [...list, { ...shelf, olIds: [] }]);
    bump();
    return shelf;
  }, [bump]);

  /** Opens the progress modal; accepts a full entry or a book (looks the entry up). */
  const openProgress = useCallback(async (entryOrBook) => {
    if (entryOrBook.book) return setProgressEntry(entryOrBook);
    try {
      const { entry } = await api.get(`/shelf/book/${entryOrBook.olId}`);
      if (entry) setProgressEntry(entry);
    } catch (err) {
      toast.error(err.message);
    }
    return undefined;
  }, [toast]);

  const onEntryChanged = useCallback((entry) => {
    // Choosing DNF in the progress window gets the same send-off as the shelf menu.
    if (entry.status === 'dnf' && entries[entry.book.olId]?.status !== 'dnf') celebrate(entry.book, `Moved to ${SHELVES.dnf.label}`, 'dnf');
    setEntries((m) => ({ ...m, [entry.book.olId]: { _id: entry._id, olId: entry.book.olId, status: entry.status, reread: entry.reread } }));
    bump();
  }, [bump, entries, celebrate]);

  const value = useMemo(() => ({
    entries,
    statusOf: (olId) => entries[olId]?.status || null,
    customShelves,
    version,
    setStatus,
    toggleReread,
    removeFromShelves,
    toggleCustom,
    createShelf,
    refreshIndex,
    openProgress,
    bump,
  }), [entries, customShelves, version, setStatus, toggleReread, removeFromShelves, toggleCustom, createShelf, refreshIndex, openProgress, bump]);

  return (
    <ShelfContext.Provider value={value}>
      {children}
      <ReadWhenModal request={whenRequest} onAnswer={answerWhen} />
      <BookAddedAnimation key={addedEvent?.id} event={addedEvent} onDone={clearAdded} />
      <GoalCelebration version={version} />
      <ProgressModal entry={progressEntry} onClose={() => setProgressEntry(null)} onChanged={onEntryChanged} />
    </ShelfContext.Provider>
  );
}

export const useShelf = () => useContext(ShelfContext);
