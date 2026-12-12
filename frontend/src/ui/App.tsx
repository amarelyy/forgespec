import { useCallback, useEffect, useRef, useState } from 'react';
import type { ForgeSpecApi, User } from '../index';
import { api as defaultApi } from './api';
import { AuthDialog, AuthMode } from './AuthDialog';
import { AppDemo } from './AppDemo';
import { Footer } from './Footer';
import { readGoogleReturn } from './googleAuth';
import { Header } from './Header';
import { Hero } from './Hero';
import { LibrarySection } from './LibrarySection';
import { Sprite } from './Sprite';
import { useSearch } from './useSearch';

/** `api` is injectable so tests can run the page without a server. */
export function App({ api = defaultApi, onEnterWorkspace }: { api?: ForgeSpecApi; onEnterWorkspace?: (to?: string) => void }) {
  const [user, setUser] = useState<User | null>(null);
  const [dialog, setDialog] = useState<{ mode: AuthMode; reason?: string; email?: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const search = useSearch(api);

  // Restore the session if tokens are stored. Guests never see an error here.
  useEffect(() => {
    if (!api.isAuthenticated) return;
    api.auth.profile().then(setUser, () => setUser(null));
  }, [api]);

  const openLogin = useCallback((reason?: string) => setDialog({ mode: 'login', reason }), []);
  // Every "as guest" button goes to the Component Library section and puts the cursor in its search box.
  const goLibrary = useCallback(() => {
    document.getElementById('library')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
      onModeChange={(mode) => setDialog({ mode })}
      onClose={() => setDialog(null)}
      onSuccess={(u) => {
        setUser(u);
        setDialog(null);
        onEnterWorkspace?.(); // signing in takes you to the Dashboard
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
        <Hero onSignUp={(email) => setDialog({ mode: 'register', email })} onSignIn={() => openLogin()} onGuest={goLibrary} />
        <AppDemo />
        <LibrarySection inputRef={inputRef} search={search} signedIn={!!user} onNeedLogin={openLogin} onGuest={goLibrary} onSignUp={() => setDialog({ mode: 'register' })} />
      </main>
      <Footer signedIn={!!user} onNeedLogin={openLogin} onLibrary={goLibrary} onGuest={goLibrary} onEnterWorkspace={onEnterWorkspace} />
      {authDialog}
    </div>
  );
}
