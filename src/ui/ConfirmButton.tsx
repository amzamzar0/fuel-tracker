import { useState } from 'preact/hooks';
import { Button } from './Button';

/**
 * A destructive button that needs two taps: the first changes the label to "Tap again to confirm".
 * Avoids pop-up dialogs, which feel out of place in a home-screen app.
 */
export function ConfirmButton(props: { label: string; confirmLabel?: string; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false);
  return (
    <Button
      variant="danger"
      block
      onClick={() => (armed ? props.onConfirm() : setArmed(true))}
      onBlur={() => setArmed(false)}
    >
      {armed ? props.confirmLabel ?? 'Tap again to confirm' : props.label}
    </Button>
  );
}
