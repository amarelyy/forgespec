import { FormEvent, useEffect, useRef, useState } from 'react';
import { ApiError } from '../index';
import type { ForgeSpecApi, User } from '../index';
import { startGoogleSignIn } from './googleAuth';

export type AuthMode = 'login' | 'register';

interface Props {
  mode: AuthMode | null;
  /** Why the dialog opened, e.g. a guest tried to save a part. */
  reason?: string;
  /** Email typed somewhere else first (the hero's sign-up field). */
  initialEmail?: string;
  api: Pick<ForgeSpecApi, 'auth'>;
  onModeChange: (m: AuthMode) => void;
  onClose: () => void;
  onSuccess: (user: User) => void;
}

/** Native <dialog>: focus trapping, Escape and backdrop are handled by the browser. */
export function AuthDialog({ mode, reason, initialEmail, api, onModeChange, onClose, onSuccess }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (mode && !d.open) {
      d.showModal();
      // Without this the browser focuses the first tab, which looks like the wrong one is selected.
      d.querySelector<HTMLInputElement>(mode === 'register' ? '#auth-name' : '#auth-email')?.focus();
    }
    if (!mode && d.open) d.close();
    setError(null);
    setFields({});
  }, [mode]);

  // Coming from the hero's sign-up field: start with that email filled in.
  useEffect(() => {
    if (mode && initialEmail) setEmail(initialEmail);
  }, [mode, initialEmail]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFields({});
    try {
      const user = mode === 'register' ? await api.auth.register({ email, name, password }) : await api.auth.login({ email, password });
      setPassword('');
      onSuccess(user);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.code === 'VALIDATION_ERROR' ? 'Please fix the highlighted fields.' : err.message);
        setFields(err.fieldErrors);
      } else setError('Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const register = mode === 'register';

  return (
    <dialog ref={ref} className="dialog" aria-labelledby="auth-title" onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="dialog__tabs" role="tablist" aria-label="Account">
        {(['login', 'register'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            id={`auth-tab-${m}`}
            aria-selected={mode === m}
            aria-controls="auth-form"
            tabIndex={mode === m ? 0 : -1}
            onClick={() => onModeChange(m)}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
              const next = m === 'login' ? 'register' : 'login';
              onModeChange(next);
              document.getElementById(`auth-tab-${next}`)?.focus();
            }}
          >
            {m === 'login' ? 'Sign In' : 'Sign Up'}
          </button>
        ))}
      </div>
      <form className="dialog__body" id="auth-form" role="tabpanel" aria-labelledby={`auth-tab-${register ? 'register' : 'login'}`} onSubmit={submit} noValidate>
        <h2 id="auth-title">{register ? 'Create your account' : 'Sign in to ForgeSpec'}</h2>
        {reason && <p className="dialog__reason">{reason}</p>}

        {error && (
          <div className="notice notice--error" role="alert">
            {error}
          </div>
        )}

        <div className="dialog__providers">
          <button type="button" className="btn dialog__google" onClick={() => startGoogleSignIn(api, 'google')}>
            <svg className="dialog__logo" viewBox="0 0 48 48" aria-hidden="true">
              <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
              <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
              <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
              <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
            </svg>
            Continue with Google
          </button>
          <button type="button" className="btn dialog__google" onClick={() => startGoogleSignIn(api, 'github')}>
            <svg className="dialog__logo" viewBox="0 0 16 16" aria-hidden="true">
              <path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
            </svg>
            Continue with GitHub
          </button>
        </div>
        <p className="dialog__or">or use your email</p>

        {register && (
          <Field id="auth-name" label="Name" value={name} onChange={setName} error={fields.name} autoComplete="name" />
        )}
        <Field
          id="auth-email"
          label="Email"
          type="email"
          value={email}
          onChange={setEmail}
          error={fields.email}
          hint={register ? 'Must end in .com or .ac.id' : undefined}
          autoComplete="email"
        />
        <Field
          id="auth-password"
          label="Password"
          type="password"
          value={password}
          onChange={setPassword}
          error={fields.password}
          hint={register ? 'At least 8 characters, with upper case, lower case and a number' : undefined}
          autoComplete={register ? 'new-password' : 'current-password'}
        />

        <div className="dialog__actions">
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn--primary" disabled={busy}>
            {busy ? 'Please wait…' : register ? 'Create account' : 'Sign In'}
          </button>
        </div>

      </form>
    </dialog>
  );
}

function Field(props: { id: string; label: string; value: string; onChange: (v: string) => void; type?: string; error?: string; hint?: string; autoComplete?: string }) {
  const { id, label, value, onChange, type = 'text', error, hint, autoComplete } = props;
  const describedBy = error ? `${id}-err` : hint ? `${id}-hint` : undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} type={type} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={!!error} aria-describedby={describedBy} autoComplete={autoComplete} />
      {error ? (
        <span id={`${id}-err`} className="field__error">
          {error}
        </span>
      ) : hint ? (
        <span id={`${id}-hint`} className="field__hint">
          {hint}
        </span>
      ) : null}
    </div>
  );
}
