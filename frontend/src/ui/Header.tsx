import type { ForgeSpecApi, User } from '../index';
import { HeaderSearch } from './HeaderSearch';
import { ThemeToggle } from './ThemeToggle';
import { Wordmark } from './Sprite';
import { SiteNav } from './SiteNav';
import { UserMenu } from './UserMenu';

interface Props {
  api: Pick<ForgeSpecApi, 'library'>;
  user: User | null;
  onSignIn: () => void;
  onSignUp: () => void;
  onLogout: () => void;
  onNeedLogin: (reason: string) => void;
  onLibrary: () => void;
  /** Signed in: opens the workspace (the Dashboard). */
  onEnterWorkspace?: (to?: string) => void;
}

/** GitHub-style header: logo (home), two menus, a wide search, then Sign in and Sign up (signed in: Open Workspace and the account menu). */
export function Header({ api, user, onSignIn, onSignUp, onLogout, onNeedLogin, onLibrary, onEnterWorkspace }: Props) {
  return (
    <header className="nav">
      <div className="wrap">
        <a className="logo" href="/" aria-label="ForgeSpec, home">
          <Wordmark />
        </a>

        <SiteNav signedIn={!!user} onNeedLogin={onNeedLogin} onLibrary={onLibrary} onEnterWorkspace={onEnterWorkspace} />

        <div className="nav-end">
          <HeaderSearch api={api} signedIn={!!user} onNeedLogin={onNeedLogin} onLibrary={onLibrary} />
          <ThemeToggle />
          <nav className="nav-cta" aria-label="Account">
            {user ? (
              <>
                {onEnterWorkspace && (
                  <button type="button" className="btn btn-primary nav-guest" onClick={() => onEnterWorkspace()}>
                    Open Workspace
                  </button>
                )}
                <UserMenu user={user} onLogout={onLogout} />
              </>
            ) : (
              <>
                <button type="button" className="nav-signin" onClick={onSignIn}>
                  Sign in
                </button>
                <button type="button" className="btn btn-outline nav-signup" onClick={onSignUp}>
                  Sign up
                </button>
              </>
            )}
          </nav>
        </div>
      </div>
    </header>
  );
}
