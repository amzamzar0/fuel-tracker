import type { ComponentChildren } from 'preact';
import { useEffect } from 'preact/hooks';
import { Button } from './Button';

/**
 * A panel that slides up from the bottom, like the iOS "new item" sheets.
 * Cancel on the left, the main action on the right.
 */
export function Sheet(props: {
  title: string;
  open: boolean;
  onClose: () => void;
  actionLabel?: string;
  onAction?: () => void;
  actionDisabled?: boolean;
  children: ComponentChildren;
}) {
  // Stop the page behind the sheet from scrolling while it is open.
  useEffect(() => {
    if (!props.open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && props.onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [props.open]);

  if (!props.open) return null;

  return (
    <>
      <div class="sheet-backdrop" onClick={props.onClose} />
      <div class="sheet" role="dialog" aria-modal="true" aria-label={props.title}>
        <div class="sheet-header">
          <Button variant="plain" onClick={props.onClose}>
            Cancel
          </Button>
          <h2>{props.title}</h2>
          {props.actionLabel ? (
            <Button variant="plain" onClick={props.onAction} disabled={props.actionDisabled}>
              {props.actionLabel}
            </Button>
          ) : (
            <span />
          )}
        </div>
        {props.children}
      </div>
    </>
  );
}
