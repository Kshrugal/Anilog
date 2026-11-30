import { useEffect, useRef } from 'react';

const focusable = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], summary, [tabindex="0"]';

export function useDialogFocus<T extends HTMLElement = HTMLDivElement>(onClose: () => void, blocked = false, enabled = true) {
  const dialog = useRef<T>(null);
  const dismiss = useRef({ onClose, blocked });
  useEffect(() => { dismiss.current = { onClose, blocked }; }, [onClose, blocked]);

  useEffect(() => {
    const element = dialog.current;
    if (!enabled || !element) return;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    element.focus({ preventScroll: true });
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!dismiss.current.blocked) dismiss.current.onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const controls = [...element.querySelectorAll<HTMLElement>(focusable)].filter(control => control.getClientRects().length);
      const first = controls[0], last = controls.at(-1);
      const current = document.activeElement;
      if (!first || current === element || !element.contains(current) || current === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.style.overflow = previousOverflow;
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [enabled]);
  return dialog;
}
