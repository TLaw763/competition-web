/**
 * For a button or a panel that disappears: `ref={focusWhenGone("a", "b")}`.
 * If it had the keyboard focus, itself or inside it, that moves to the first of these elements still on
 * the page, instead of back to the top. They need an id and, for a heading, tabIndex -1.
 */
export function focusWhenGone(...ids: string[]) {
  return (gone: HTMLElement | null) => () => {
    if (!gone?.contains(document.activeElement)) return;
    queueMicrotask(() => {
      // Only drawn again: it is still there.
      if (gone.isConnected) return;
      for (const id of ids) {
        const next = document.getElementById(id);
        if (next) return next.focus();
      }
    });
  };
}
