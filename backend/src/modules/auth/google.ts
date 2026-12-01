import bcrypt from 'bcryptjs';
import { Request, Router } from 'express';
import { AppContext } from '../../context';
import { one } from '../../db/pool';
import { newId, newToken } from '../../lib/ids';
import { signUpEmail } from './credentials';
import { issueTokens, UserRow } from './service';

const COOKIE = 'fs_google';
const COOKIE_PATH = '/api/v1/auth/google';

interface GoogleClaims {
  iss: string;
  aud: string;
  exp: number;
  sub: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
}

const readCookie = (req: Request, name: string) =>
  req.headers.cookie
    ?.split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${name}=`))
    ?.slice(name.length + 1);

/** Swap the code for an ID token. It comes straight from Google over TLS, so its claims are checked but not its signature. */
async function exchangeCode(google: NonNullable<AppContext['config']['google']>, code: string): Promise<GoogleClaims | null> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: google.clientId,
      client_secret: google.clientSecret,
      redirect_uri: google.redirectUri,
      grant_type: 'authorization_code',
    }),
  });
  if (!res.ok) return null;
  const { id_token } = (await res.json()) as { id_token?: string };
  const payload = id_token?.split('.')[1];
  if (!payload) return null;
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as GoogleClaims;
  const valid =
    ['https://accounts.google.com', 'accounts.google.com'].includes(claims.iss) &&
    claims.aud === google.clientId &&
    claims.exp * 1000 > Date.now() &&
    !!claims.sub &&
    !!claims.email &&
    claims.email_verified === true;
  return valid ? claims : null;
}

/**
 * "Continue with Google": the browser is sent to Google, comes back to the callback, and is returned to the app
 * with a refresh token in the URL fragment, which the app immediately exchanges (that also revokes it).
 */
export function googleRoutes(ctx: AppContext) {
  const r = Router();
  const back = (params: Record<string, string>) => `${ctx.config.appUrl}/#${new URLSearchParams(params)}`;

  r.get('/auth/google', (req, res) => {
    const google = ctx.config.google;
    const nonce = String(req.query.nonce ?? '');
    if (!google) return res.redirect(back({ auth_error: 'google_unavailable' }));
    if (!/^[A-Za-z0-9-]{8,64}$/.test(nonce)) return res.redirect(back({ auth_error: 'google_failed' }));
    const state = newToken();
    res.cookie(COOKIE, `${state}.${nonce}`, { httpOnly: true, sameSite: 'lax', secure: ctx.config.env === 'production', maxAge: 600_000, path: COOKIE_PATH });
    const query = new URLSearchParams({
      client_id: google.clientId,
      redirect_uri: google.redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      prompt: 'select_account',
    });
    res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${query}`);
  });

  r.get('/auth/google/callback', async (req, res) => {
    const google = ctx.config.google;
    const [state, nonce] = (readCookie(req, COOKIE) ?? '').split('.');
    res.clearCookie(COOKIE, { path: COOKIE_PATH });
    const code = req.query.code;
    if (!google || !state || !nonce || req.query.state !== state || typeof code !== 'string') {
      return res.redirect(back({ auth_error: 'google_failed' }));
    }
    const claims = await exchangeCode(google, code).catch(() => null);
    if (!claims) return res.redirect(back({ auth_error: 'google_failed' }));

    let user = await one<UserRow>(ctx.db, 'select * from users where google_sub = $1', [claims.sub]);
    if (!user) {
      const email = signUpEmail.safeParse(claims.email!.toLowerCase());
      if (!email.success) return res.redirect(back({ auth_error: 'email_not_allowed' }));
      // Never attach Google to an existing password account: sign-up does not prove who owns an address.
      if (await one(ctx.db, 'select id from users where email = $1', [email.data])) return res.redirect(back({ auth_error: 'email_taken' }));
      const unusable = await bcrypt.hash(newToken(), 10);
      user = await one<UserRow>(ctx.db, 'insert into users (id, email, name, password_hash, google_sub) values ($1,$2,$3,$4,$5) returning *', [
        newId(),
        email.data,
        (claims.name ?? email.data.split('@')[0]!).slice(0, 100),
        unusable,
        claims.sub,
      ]);
    }
    const session = await issueTokens(ctx, user!);
    res.redirect(back({ google_session: session.refresh_token, nonce }));
  });

  return r;
}
