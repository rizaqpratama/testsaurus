'use client';

export const BEFORE_APP_NAVIGATION = 'testsaurus:before-navigation';

/** Let the current editor veto programmatic navigation from the app shell. */
export function allowAppNavigation(href: string): boolean {
  return window.dispatchEvent(new CustomEvent(BEFORE_APP_NAVIGATION, { detail: { href }, cancelable: true }));
}
