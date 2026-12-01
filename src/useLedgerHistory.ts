import { useLayoutEffect, useRef } from 'react';
import { flushSync } from 'react-dom';

interface Position {
  view: string;
  depth: number;
}

function backButtons() {
  return Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-ledger-back]'));
}

function layerDepth(buttons: HTMLButtonElement[]) {
  return buttons.reduce((depth, button) => depth + Number(button.dataset.ledgerBack || 1), 0);
}

function position(): Position | undefined {
  return window.history.state?.siLedgerView;
}

/** Give each screen and open layer a same-document browser history entry. */
export function useLedgerHistory(view: string, onNavigate: (view: string) => void) {
  const current = useRef({ view, onNavigate });
  const syncRef = useRef<() => void>(() => {});

  useLayoutEffect(() => {
    current.current = { view, onNavigate };
  }, [view, onNavigate]);

  useLayoutEffect(() => {
    syncRef.current();
  }, [view]);

  useLayoutEffect(() => {
    let removingLayers = false;
    let restoring = false;

    function write(next: Position, replace = false) {
      const state = { ...window.history.state, siLedgerView: next };
      if (replace) window.history.replaceState(state, '');
      else window.history.pushState(state, '');
    }

    function sync() {
      if (removingLayers || restoring) return;
      const active = position();
      const nextView = current.current.view;
      const depth = layerDepth(backButtons());
      if (!active) {
        write({ view: nextView, depth: 0 }, true);
      } else if (active.depth && (nextView !== active.view || depth < active.depth)) {
        // Close buttons and successful saves remove their obsolete history layers.
        removingLayers = true;
        window.history.go((nextView === active.view ? depth : 0) - active.depth);
        return;
      } else if (nextView !== active.view) {
        write({ view: nextView, depth: 0 }, nextView === 'locked' || active.view === 'locked');
      }

      for (let index = (position()?.depth ?? 0) + 1; index <= depth; index++) {
        write({ view: nextView, depth: index });
      }
    }

    function restore(event: PopStateEvent) {
      if (removingLayers) {
        removingLayers = false;
        sync();
        return;
      }

      const target: Position | undefined = event.state?.siLedgerView;
      if (!target) return;
      restoring = true;
      try {
        const depth = target.view === current.current.view ? target.depth : 0;
        let buttons = backButtons();
        while (layerDepth(buttons) > depth) {
          const close = buttons.at(-1);
          if (!close || close.disabled) {
            // A pending save may temporarily block dismissal.
            window.history.forward();
            return;
          }
          flushSync(() => close.click());
          const remaining = backButtons();
          if (layerDepth(remaining) >= layerDepth(buttons)) break;
          buttons = remaining;
        }

        if (target.view !== 'locked' && current.current.view !== 'locked' && target.view !== current.current.view) {
          flushSync(() => current.current.onNavigate(target.view));
        }
        // Forward can revisit a closed form's entry. Keep the screen without reviving the draft.
        const rendered = { view: current.current.view, depth: layerDepth(backButtons()) };
        if (rendered.view !== target.view || rendered.depth !== target.depth) write(rendered, true);
      } finally {
        restoring = false;
      }
    }

    write({ view: current.current.view, depth: 0 }, true);
    syncRef.current = sync;
    const observer = new MutationObserver(sync);
    observer.observe(document.getElementById('root') ?? document.body, { childList: true, subtree: true });
    window.addEventListener('popstate', restore);
    sync();
    return () => {
      syncRef.current = () => {};
      observer.disconnect();
      window.removeEventListener('popstate', restore);
    };
  }, []);
}
