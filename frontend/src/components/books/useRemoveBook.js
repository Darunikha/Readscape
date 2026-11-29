import { useShelf } from '../../context/ShelfContext';
import { useConfirm } from '../../context/ConfirmContext';
import { SHELVES } from '../../lib/utils';

/**
 * Asks for confirmation, then takes a book off the reader's shelf
 * (Currently Reading, Read, Want to Read or DNF).
 */
export function useRemoveBook() {
  const { removeFromShelves, statusOf } = useShelf();
  const confirm = useConfirm();

  return async (book) => {
    const shelf = SHELVES[statusOf(book.olId)]?.label;
    const ok = await confirm({
      title: shelf ? `Remove from ${shelf}?` : 'Remove from your shelves?',
      message: `“${book.title}” and its reading progress will be removed from your bookshelf. Your review (if any) is kept.`,
      confirmLabel: 'Remove',
      danger: true,
    });
    if (ok) await removeFromShelves(book);
  };
}
