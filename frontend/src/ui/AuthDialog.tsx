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

        <button type="button" className="btn dialog__google" onClick={() => startGoogleSignIn(api)}>
          Continue with Google
        </button>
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
