'use client';

import { useSyncExternalStore, type ComponentProps, type ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { useAuth } from '@/lib/auth/provider';
import { isAuthor } from '@/lib/auth/types';

const noopSubscribe = () => () => {};

/**
 * False on the server and during hydration, true afterwards. Streamed sections can hydrate after
 * the session has loaded, so anything session-dependent must wait for this to match the HTML.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

/** The session as seen after hydration; `null` while the server HTML is still being matched. */
export function useViewer() {
  const auth = useAuth();
  return useHydrated() ? auth : null;
}

/**
 * Public pages are rendered without the session so nothing personal can end up in a shared
 * response. Viewer-specific bits resolve in the browser: these render nothing until the session
 * is known, and sign-in or sign-up prompts never show to someone who is signed in.
 */
export function ForGuests({ children }: { children: ReactNode }) {
  const viewer = useViewer();
  return viewer?.status === 'anonymous' || viewer?.status === 'expired' ? children : null;
}

/** Authors go straight to a new draft; everyone else to the become-an-author flow (sign-in first). */
export function WriteLink(props: Omit<ComponentProps<typeof Link>, 'href'>) {
  const user = useViewer()?.user;
  return <Link {...props} href={user && isAuthor(user.roles) ? '/creator/articles/new' : '/me/become-author'} />;
}
