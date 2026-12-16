import { useEffect } from 'react';

function isEditableTarget(target) {
  if (!target) return false;
  const tagName = target.tagName;
  return (
    tagName === 'INPUT' ||
    tagName === 'TEXTAREA' ||
    tagName === 'SELECT' ||
    Boolean(target.isContentEditable)
  );
}

/**
 * Keyboard navigation shortcuts for the Workbench:
 * - j / ArrowDown: select next event
 * - k / ArrowUp: select previous event
 * - r: open replay drawer for active event
 * - /: focus event stream search input
 * - Escape: close open overlays or blur search
 */
export function useKeyboardNav({
  enabled = true,
  isOverlayOpen = false,
  onNext,
  onPrev,
  onReplay,
  onFocusSearch,
  onEscape,
}) {
  useEffect(() => {
    if (!enabled) return undefined;

    const handleKeyDown = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.key === 'Escape') {
        if (isOverlayOpen) {
          event.preventDefault();
          onEscape?.();
        } else if (isEditableTarget(event.target)) {
          event.target.blur();
        }
        return;
      }

      if (isOverlayOpen) return;

      if (event.key === '/' && !isEditableTarget(event.target)) {
        event.preventDefault();
        onFocusSearch?.();
        return;
      }

      if (isEditableTarget(event.target)) return;

      if (event.key === 'j' || event.key === 'ArrowDown') {
        event.preventDefault();
        onNext?.();
      } else if (event.key === 'k' || event.key === 'ArrowUp') {
        event.preventDefault();
        onPrev?.();
      } else if (event.key === 'r' || event.key === 'R') {
        event.preventDefault();
        onReplay?.();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled, isOverlayOpen, onNext, onPrev, onReplay, onFocusSearch, onEscape]);
}
