import { describe, expect, it } from 'vitest';
import { ensureAdminUser } from '../src/modules/auth/admin';
import { testApp } from './helpers';

describe('admin account from environment', () => {
  it('creates the account once, lets it log in, and never resets the password', async () => {
    const { ctx, api } = await testApp();
    const login = (password: string) => api.post('/api/v1/auth/login').send({ email: 'admin@email.com', password });

    expect(await ensureAdminUser(ctx.db, { email: ' Admin@Email.com ', password: 'first-secret', name: '' })).toBe('created');
    const ok = await login('first-secret');
    expect(ok.status).toBe(200);
    expect(ok.body.user).toMatchObject({ email: 'admin@email.com', name: 'Admin' });

    expect(await ensureAdminUser(ctx.db, { email: 'admin@email.com', password: 'second-secret', name: 'Other' })).toBe('exists');
    expect((await login('second-secret')).status).toBe(401);
    expect((await login('first-secret')).status).toBe(200);
  });
});
