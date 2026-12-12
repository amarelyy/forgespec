import bcrypt from 'bcryptjs';
import { Request, Router } from 'express';
import { AppContext } from '../../context';
import { one } from '../../db/pool';
import { newId, newToken } from '../../lib/ids';
import { signUpEmail } from './credentials';
import { issueTokens, UserRow } from './service';

const COOKIE = 'fs_github';
const COOKIE_PATH = '/api/v1/auth/github';
const UA = { 'User-Agent': 'ForgeSpec', Accept: 'application/vnd.github+json' };

const readCookie = (req: Request, name: string) =>
  req.headers.cookie
    ?.split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${name}=`))
    ?.slice(name.length + 1);

interface GithubPerson {
  id: string;
  name: string;
  email: string | null;
}

/** Swap the code for a token, then read who it belongs to and their verified primary email. */
async function whoIs(github: NonNullable<AppContext['config']['github']>, code: string): Promise<GithubPerson | null> {
  const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: github.clientId, client_secret: github.clientSecret, code, redirect_uri: github.redirectUri }),
  });
  if (!tokenRes.ok) return null;
  const { access_token } = (await tokenRes.json()) as { access_token?: string };
  if (!access_token) return null;
  const auth = { ...UA, Authorization: `Bearer ${access_token}` };
  const [userRes, emailRes] = await Promise.all([fetch('https://api.github.com/user', { headers: auth }), fetch('https://api.github.com/user/emails', { headers: auth })]);
  if (!userRes.ok) return null;
  const u = (await userRes.json()) as { id?: number; login?: string; name?: string | null };
  if (!u.id) return null;
  const emails = emailRes.ok ? ((await emailRes.json()) as { email: string; primary: boolean; verified: boolean }[]) : [];
  const primary = emails.find((e) => e.primary && e.verified) ?? emails.find((e) => e.verified);
  return { id: String(u.id), name: u.name || u.login || '', email: primary?.email?.toLowerCase() ?? null };
}

/**
 * "Continue with GitHub": the same round trip as Google. The browser comes back to the app with a refresh token in
 * the URL fragment, which the app exchanges straight away.
 */
export function githubRoutes(ctx: AppContext) {
  const r = Router();
  const back = (params: Record<string, string>) => `${ctx.config.appUrl}/#${new URLSearchParams(params)}`;

  r.get('/auth/github', (req, res) => {
    const github = ctx.config.github;
    const nonce = String(req.query.nonce ?? '');
    if (!github) return res.redirect(back({ auth_error: 'github_unavailable' }));
    if (!/^[A-Za-z0-9-]{8,64}$/.test(nonce)) return res.redirect(back({ auth_error: 'github_failed' }));
    const state = newToken();
    res.cookie(COOKIE, `${state}.${nonce}`, { httpOnly: true, sameSite: 'lax', secure: ctx.config.env === 'production', maxAge: 600_000, path: COOKIE_PATH });
    const query = new URLSearchParams({ client_id: github.clientId, redirect_uri: github.redirectUri, scope: 'read:user user:email', state, allow_signup: 'true' });
    res.redirect(`https://github.com/login/oauth/authorize?${query}`);
  });

  r.get('/auth/github/callback', async (req, res) => {
    const github = ctx.config.github;
    const [state, nonce] = (readCookie(req, COOKIE) ?? '').split('.');
    res.clearCookie(COOKIE, { path: COOKIE_PATH });
    const code = req.query.code;
    if (!github || !state || !nonce || req.query.state !== state || typeof code !== 'string') {
      return res.redirect(back({ auth_error: 'github_failed' }));
    }
    const person = await whoIs(github, code).catch(() => null);
    if (!person) return res.redirect(back({ auth_error: 'github_failed' }));

    let user = await one<UserRow>(ctx.db, 'select * from users where github_id = $1', [person.id]);
    if (!user) {
      if (!person.email) return res.redirect(back({ auth_error: 'github_no_email' }));
      const email = signUpEmail.safeParse(person.email);
      if (!email.success) return res.redirect(back({ auth_error: 'email_not_allowed' }));
      // Never attach GitHub to an existing account: sign-up does not prove who owns an address.
      if (await one(ctx.db, 'select id from users where email = $1', [email.data])) return res.redirect(back({ auth_error: 'email_taken' }));
      const unusable = await bcrypt.hash(newToken(), 10);
      user = await one<UserRow>(ctx.db, 'insert into users (id, email, name, password_hash, github_id) values ($1,$2,$3,$4,$5) returning *', [
        newId(),
        email.data,
        (person.name || email.data.split('@')[0]!).slice(0, 100),
        unusable,
        person.id,
      ]);
    }
    const session = await issueTokens(ctx, user!);
    res.redirect(back({ oauth_session: session.refresh_token, nonce }));
  });

  return r;
}
