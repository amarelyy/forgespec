import { describe, expect, it } from 'vitest';
import { testApp } from './helpers';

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
