import { useEffect, useRef } from 'react';

const stack: HTMLElement[] = [];
let originalOverflow = '';
const focusable = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], summary, [tabindex="0"]';

export function useDialogFocus<T extends HTMLElement = HTMLDivElement>(onClose: () => void, blocked = false, enabled = true) {
  const dialog = useRef<T>(null);
  const dismiss = useRef({ onClose, blocked });
  useEffect(() => { dismiss.current = { onClose, blocked }; }, [onClose, blocked]);

  useEffect(() => {
    const element = dialog.current;
    if (!enabled || !element) return;
    const previousFocus = document.activeElement;
    if (!stack.length) originalOverflow = document.body.style.overflow;
    stack.push(element);
    document.body.style.overflow = 'hidden';
    const overlay = element.closest<HTMLElement>('.media-detail-overlay,.pie-overlay') || element.parentElement;
    const viewport = window.visualViewport;
    let frame = 0;
    const fit = () => {
      if (!viewport || !overlay || viewport.scale !== 1) return;
      overlay.style.setProperty('--dialog-height', viewport.height+'px');
      overlay.style.setProperty('--dialog-top', viewport.offsetTop+'px');
      overlay.toggleAttribute('data-dialog-viewport', true);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const field = document.activeElement;
        if (field instanceof HTMLElement && element.contains(field) && field.matches('input,textarea,select')) {
          const rect = field.getBoundingClientRect();
          if (rect.bottom > viewport.offsetTop + viewport.height || rect.top < viewport.offsetTop)
            field.scrollIntoView({block:'nearest',inline:'nearest'});
        }
      });
    };
    fit();
    viewport?.addEventListener('resize',fit);
    viewport?.addEventListener('scroll',fit);
    if (!element.contains(previousFocus)) element.focus({ preventScroll: true });
    const handleKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || stack.at(-1) !== element) return;
      // Native modals (including release notes) own Escape and Tab while on top.
      const native = document.activeElement?.closest('dialog[open]');
      if (native && !native.contains(element)) return;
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
      cancelAnimationFrame(frame);
      viewport?.removeEventListener('resize',fit);
      viewport?.removeEventListener('scroll',fit);
      overlay?.removeAttribute('data-dialog-viewport');
      overlay?.style.removeProperty('--dialog-height');
      overlay?.style.removeProperty('--dialog-top');
      const top = stack.at(-1) === element;
      stack.splice(stack.indexOf(element),1);
      if (!stack.length) document.body.style.overflow = originalOverflow;
      if (top && previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [enabled]);
  return dialog;
}
