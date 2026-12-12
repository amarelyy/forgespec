import { useState } from 'react';

type Theme = 'light' | 'dark';
const KEY = 'forgespec-theme';

/** The theme in use now: the visitor's own pick if they made one, else their system setting. */
export function currentTheme(): Theme {
  const set = document.documentElement.dataset.theme;
  if (set === 'light' || set === 'dark') return set;
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/**
 * Sun or moon: switches light and dark, and remembers the pick in this browser.
 * `asMenuItem` draws it as a row in a menu, with its words beside the icon.
 */
export function ThemeToggle({ asMenuItem }: { asMenuItem?: boolean } = {}) {
  const [theme, setTheme] = useState<Theme>(() => currentTheme());
  const next: Theme = theme === 'dark' ? 'light' : 'dark';
  const flip = () => {
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // Private windows can refuse storage; the switch still works for this visit.
    }
    setTheme(next);
  };
  return (
    <button
      type="button"
      className={asMenuItem ? 'theme-item' : 'theme-btn'}
      role={asMenuItem ? 'menuitem' : undefined}
      aria-label={asMenuItem ? undefined : `Switch to ${next} mode`}
      title={asMenuItem ? undefined : `Switch to ${next} mode`}
      onClick={flip}
    >
      {asMenuItem && <span>{next === 'dark' ? 'Dark mode' : 'Light mode'}</span>}
      <svg viewBox="0 0 24 24" aria-hidden="true" className="ico">
        {theme === 'dark' ? (
          // Showing dark now: offer the sun.
          <>
            <circle cx="12" cy="12" r="4.2" />
            <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" />
          </>
        ) : (
          <path d="M20.2 14.6A8.3 8.3 0 1 1 9.4 3.8a6.6 6.6 0 0 0 10.8 10.8z" />
        )}
      </svg>
    </button>
  );
}
