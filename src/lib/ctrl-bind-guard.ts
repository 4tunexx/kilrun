/**
 * Ctrl is bindable (crouch is a common Ctrl bind), but browsers reserve
 * Ctrl+W / Ctrl+T / Ctrl+N: crouch-walking forward would close the tab.
 * While any game action is on Ctrl this
 *  - locks those keys to the page when the game is fullscreen (Keyboard Lock API), and
 *  - asks "Leave site?" instead of silently closing, in a regular tab.
 * The desktop editor app is unaffected. Returns a cleanup function.
 */
export function guardCtrlBinding(isCtrlBound: () => boolean): () => void {
  if (typeof window === 'undefined') return () => {};

  const lock = () => {
    const kb = (navigator as Navigator & { keyboard?: { lock?: (codes: string[]) => Promise<void>; unlock?: () => void } })
      .keyboard;
    if (!kb?.lock) return;
    if (document.fullscreenElement && isCtrlBound()) {
      void kb.lock(['ControlLeft', 'ControlRight', 'KeyW', 'KeyT', 'KeyN']).catch(() => {});
    } else {
      kb.unlock?.();
    }
  };
  const beforeUnload = (e: BeforeUnloadEvent) => {
    if (!isCtrlBound()) return;
    e.preventDefault();
    e.returnValue = '';
  };

  document.addEventListener('fullscreenchange', lock);
  window.addEventListener('beforeunload', beforeUnload);
  lock();
  return () => {
    document.removeEventListener('fullscreenchange', lock);
    window.removeEventListener('beforeunload', beforeUnload);
    (navigator as Navigator & { keyboard?: { unlock?: () => void } }).keyboard?.unlock?.();
  };
}
