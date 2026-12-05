import { afterEach, describe, expect, it, vi } from 'vitest';
import { testApp } from './helpers';

const google = { clientId: 'client-1', clientSecret: 'secret-1', redirectUri: 'http://localhost:4000/api/v1/auth/google/callback' };

describe('sign-up rules', () => {
  it('accepts only .com or .ac.id addresses and passwords with upper case, lower case and a number', async () => {
    const { api } = await testApp();
    const register = (email: string, password: string) => api.post('/api/v1/auth/register').send({ email, name: 'Ana', password });

    for (const email of ['ana@campus.edu', 'ana@site.co', 'ana', 'ana@site.com.xyz']) expect((await register(email, 'Password123')).status).toBe(422);
    for (const password of ['Pass12', 'password123', 'PASSWORD123', 'Passwordabc']) expect((await register('ana@mail.com', password)).status).toBe(422);
    expect((await register('ana@mail.com', 'Password123')).status).toBe(201);
    expect((await register('budi@student.kampus.ac.id', 'Password123')).status).toBe(201);
  });
});

describe('continue with Google', () => {
  afterEach(() => vi.unstubAllGlobals());

  const answerAs = (claims: Record<string, unknown>) => {
    const payload = Buffer.from(JSON.stringify({ iss: 'https://accounts.google.com', aud: 'client-1', exp: Date.now() / 1000 + 600, email_verified: true, ...claims })).toString('base64url');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ id_token: `h.${payload}.s` }))));
  };

  async function setup() {
    const t = await testApp();
    t.ctx.config.google = google;
    const signIn = async (state?: string) => {
      const start = await t.api.get('/api/v1/auth/google?nonce=nonce-12345');
      const sent = new URL(start.headers.location!);
      const done = await t.api
        .get(`/api/v1/auth/google/callback?code=abc&state=${state ?? sent.searchParams.get('state')}`)
        .set('Cookie', start.headers['set-cookie']![0]!.split(';')[0]!);
      return { sent, result: new URLSearchParams(new URL(done.headers.location!).hash.slice(1)) };
    };
    return { ...t, signIn };
  }

  it('sends the browser to Google, creates the account once and returns a usable session', async () => {
    const { api, ctx, signIn } = await setup();
    answerAs({ sub: 'g-1', email: 'Ana@Gmail.com', name: 'Ana' });

    const first = await signIn();
    expect(first.sent.origin).toBe('https://accounts.google.com');
    expect(first.result.get('nonce')).toBe('nonce-12345');
    const session = await api.post('/api/v1/auth/refresh').send({ refresh_token: first.result.get('google_session') });
    expect(session.body.user).toMatchObject({ email: 'ana@gmail.com', name: 'Ana' });

    await signIn();
    expect((await ctx.db.query('select id from users')).rows).toHaveLength(1);
  });

  it('rejects a forged state and an address that already has a password account', async () => {
    const { api, signIn } = await setup();
    answerAs({ sub: 'g-2', email: 'budi@gmail.com' });
    expect((await signIn('forged')).result.get('auth_error')).toBe('google_failed');
    await api.post('/api/v1/auth/register').send({ email: 'budi@gmail.com', name: 'Budi', password: 'Password123' });
    expect((await signIn()).result.get('auth_error')).toBe('email_taken');
  });

  it('says it is not set up when there is no Google client', async () => {
    const { api } = await testApp();
    const res = await api.get('/api/v1/auth/google?nonce=nonce-12345');
    expect(res.headers.location).toContain('auth_error=google_unavailable');
  });
});

describe('continue with GitHub', () => {
  afterEach(() => vi.unstubAllGlobals());
  const github = { clientId: 'gh-1', clientSecret: 'gh-secret', redirectUri: 'http://localhost:4000/api/v1/auth/github/callback' };

  const answerAs = (id: number, emails: { email: string; primary: boolean; verified: boolean }[], name = 'Cici') =>
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('access_token')) return new Response(JSON.stringify({ access_token: 'tok' }));
        if (url.endsWith('/user/emails')) return new Response(JSON.stringify(emails));
        return new Response(JSON.stringify({ id, login: 'cici', name }));
      }),
    );

  async function setup() {
    const t = await testApp();
    t.ctx.config.github = github;
    const signIn = async () => {
      const start = await t.api.get('/api/v1/auth/github?nonce=nonce-12345');
      const sent = new URL(start.headers.location!);
      const done = await t.api.get(`/api/v1/auth/github/callback?code=abc&state=${sent.searchParams.get('state')}`).set('Cookie', start.headers['set-cookie']![0]!.split(';')[0]!);
      return { sent, result: new URLSearchParams(new URL(done.headers.location!).hash.slice(1)) };
    };
    return { ...t, signIn };
  }

  it('signs in with the verified primary email and creates the account once', async () => {
    const { api, ctx, signIn } = await setup();
    answerAs(42, [
      { email: 'old@mail.com', primary: false, verified: true },
      { email: 'Cici@Mail.com', primary: true, verified: true },
    ]);
    const first = await signIn();
    expect(first.sent.origin).toBe('https://github.com');
    const session = await api.post('/api/v1/auth/refresh').send({ refresh_token: first.result.get('oauth_session') });
    expect(session.body.user).toMatchObject({ email: 'cici@mail.com', name: 'Cici' });
    await signIn();
    expect((await ctx.db.query('select id from users')).rows).toHaveLength(1);
  });

  it('refuses an account without a verified email', async () => {
    const { signIn } = await setup();
    answerAs(43, [{ email: 'x@mail.com', primary: true, verified: false }]);
    expect((await signIn()).result.get('auth_error')).toBe('github_no_email');
  });

  it('says it is not set up when there is no GitHub client', async () => {
    const { api } = await testApp();
    const res = await api.get('/api/v1/auth/github?nonce=nonce-12345');
    expect(res.headers.location).toContain('auth_error=github_unavailable');
  });
});
