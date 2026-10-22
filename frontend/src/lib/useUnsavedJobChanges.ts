'use client';

import { useEffect } from 'react';
import { BEFORE_APP_NAVIGATION } from './navigation-guard';

/** Protect links, browser history, and refresh/close while a job draft is dirty. */
export function useUnsavedJobChanges(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const message = 'Discard unsaved job settings changes?';
    const currentUrl = window.location.href;
    const currentState = window.history.state;
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    const click = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!link || event.defaultPrevented || link.target === '_blank' || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const next = new URL(link.href, window.location.href);
      if (next.pathname === window.location.pathname && next.search === window.location.search) return;
      if (!window.confirm(message)) { event.preventDefault(); event.stopImmediatePropagation(); }
    };
    const programmatic = (event: Event) => {
      if (event.defaultPrevented) return;
      const href = (event as CustomEvent<{ href: string }>).detail.href;
      const next = new URL(href, currentUrl);
      if (next.pathname === window.location.pathname && next.search === window.location.search) return;
      if (!window.confirm(message)) event.preventDefault();
    };
    const pop = (event: PopStateEvent) => {
      if (window.confirm(message)) return;
      // Capture before Next's popstate listener; restore this draft's route
      // without allowing the attempted history navigation to unmount it.
      event.stopImmediatePropagation();
      window.history.pushState(currentState, '', currentUrl);
    };
    window.addEventListener(BEFORE_APP_NAVIGATION, programmatic);
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('click', click, true);
    window.addEventListener('popstate', pop, true);
    return () => {
      window.removeEventListener(BEFORE_APP_NAVIGATION, programmatic);
      window.removeEventListener('beforeunload', beforeUnload);
      document.removeEventListener('click', click, true);
      window.removeEventListener('popstate', pop, true);
    };
  }, [dirty]);
}
