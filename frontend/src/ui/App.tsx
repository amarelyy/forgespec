import { useCallback, useEffect, useRef, useState } from 'react';
import type { ForgeSpecApi, User } from '../index';
import { api as defaultApi } from './api';
import { AuthDialog, AuthMode } from './AuthDialog';
import { About } from './About';
import { AppDemo } from './AppDemo';
import { ComponentStrip } from './ComponentStrip';
import { Footer } from './Footer';
import { readGoogleReturn } from './googleAuth';
import { Header } from './Header';
import { Hero } from './Hero';
import { LibrarySection } from './LibrarySection';
import { Sprite } from './Sprite';
import { useSearch } from './useSearch';

/** `api` is injectable so tests can run the page without a server. */
export function App({ api = defaultApi, onEnterWorkspace, page = 'home' }: { api?: ForgeSpecApi; onEnterWorkspace?: (to?: string) => void; page?: 'home' | 'about' }) {
  const [user, setUser] = useState<User | null>(null);
  const [dialog, setDialog] = useState<{ mode: AuthMode; reason?: string; email?: string; next?: string } | null>(null);
  const inputRef = useRef<HTMLDivElement>(null);
  const search = useSearch(api);

  // Restore the session if tokens are stored. Guests never see an error here.
  useEffect(() => {
    if (!api.isAuthenticated) return;
    api.auth.profile().then(setUser, () => setUser(null));
  }, [api]);

  const openLogin = useCallback((reason?: string) => setDialog({ mode: 'login', reason }), []);
  // A part picked in the strip is looked up in the Component Library section.
  const [lookup, setLookup] = useState<{ q: string; n: number } | undefined>(undefined);
  // Every "as guest" button goes to the Component Library section and puts the keyboard focus on its parts list.
  const goLibrary = useCallback(() => {
    const section = document.getElementById('library');
    if (!section) return void (window.location.href = '/#library'); // on the About page: back to the home page's library
    section.scrollIntoView({ behavior: 'smooth', block: 'start' });
    inputRef.current?.focus({ preventScroll: true });
  }, []);

  // Coming back from "Continue with Google".
  useEffect(() => {
    const result = readGoogleReturn();
    if (!result) return;
    if ('error' in result) return openLogin(result.error);
    api.auth.finishGoogle(result.token).then(
      (u) => {
        setUser(u);
        onEnterWorkspace?.();
      },
      () => openLogin('Google sign-in did not finish. Try again.'),
    );
  }, [api, openLogin]); // eslint-disable-line react-hooks/exhaustive-deps

  // A workspace address: straight there when signed in, else after logging in.
  const go = (next: string, reason: string) => (user ? onEnterWorkspace?.(next) : setDialog({ mode: 'login', reason, next }));

  const logout = async () => {
    await api.auth.logout().catch(() => undefined);
    setUser(null);
  };

  const authDialog = (
    <AuthDialog
      mode={dialog?.mode ?? null}
      reason={dialog?.reason}
      initialEmail={dialog?.email}
      api={api}
      onModeChange={(mode) => setDialog((d) => ({ mode, next: d?.next }))}
      onClose={() => setDialog(null)}
      onSuccess={(u) => {
        setUser(u);
        const next = dialog?.next;
        setDialog(null);
        onEnterWorkspace?.(next); // signing in takes you to the Dashboard, or to the part you picked
      }}
    />
  );

  // `site` scopes the landing page's type and buttons, so the workspace keeps its own look.
  return (
    <div className="site">
      <Sprite />
      <Header
        api={api}
        user={user}
        onSignIn={() => openLogin()}
        onSignUp={() => setDialog({ mode: 'register' })}
        onLogout={logout}
        onNeedLogin={openLogin}
        onLibrary={goLibrary}
        onEnterWorkspace={onEnterWorkspace}
      />
      <main id="top">
        {page === 'about' ? (
          <About />
        ) : (
        <>
        <Hero onSignUp={(email) => setDialog({ mode: 'register', email })} onSignIn={() => openLogin()} onGuest={goLibrary} />
        <ComponentStrip
          onPick={(mpn) => {
            setLookup((l) => ({ q: mpn, n: (l?.n ?? 0) + 1 }));
            document.getElementById('library')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
        />
        <AppDemo />
        <LibrarySection
          inputRef={inputRef}
          search={search}
          signedIn={!!user}
          request={lookup}
          onOpenWorkspace={(mpn) => go(mpn ? `/library?q=${encodeURIComponent(mpn)}` : '/dashboard', 'Sign in to open your workspace.')}
          onBlank={() => go('/library/new', 'Sign in to make a part.')}
        />
        </>
        )}
      </main>
      <Footer signedIn={!!user} onNeedLogin={openLogin} onLibrary={goLibrary} onGuest={goLibrary} onEnterWorkspace={onEnterWorkspace} />
      {authDialog}
    </div>
  );
}
