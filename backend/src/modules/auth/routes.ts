import { Router } from 'express';
import { z } from 'zod';
import { AppContext } from '../../context';
import { parse } from '../../lib/validate';
import { requireAuth, userId } from '../../middleware/auth';
import { newPassword, signUpEmail } from './credentials';
import { githubRoutes } from './github';
import { googleRoutes } from './google';
import { getProfile, login, logout, refresh, register, sendEmailCode, updateProfile, verifyEmailCode } from './service';

/** 3 to 30 characters: lower-case letters, digits, dot, dash and underscore, starting with a letter or digit. */
const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9._-]{2,29}$/, 'Use 3 to 30 letters, numbers, dots, dashes or underscores');
/** A small picture the browser already shrank: PNG, JPEG or WebP as a data URL, at most about 300 KB. */
const avatar = z
  .string()
  .max(400_000, 'That picture is too large')
  .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, 'Use a PNG, JPEG or WebP picture');

export function authRoutes(ctx: AppContext) {
  const r = Router();
  r.use(googleRoutes(ctx));
  r.use(githubRoutes(ctx));

  r.post('/auth/register', async (req, res) => {
    const input = parse(z.object({ email: signUpEmail, name: z.string().trim().min(1).max(100), password: newPassword }), req.body);
    res.status(201).json(await register(ctx, input));
  });

  r.post('/auth/login', async (req, res) => {
    const input = parse(z.object({ email: z.string().email(), password: z.string().min(1) }), req.body);
    res.json(await login(ctx, input));
  });

  r.post('/auth/refresh', async (req, res) => {
    const { refresh_token } = parse(z.object({ refresh_token: z.string().min(1) }), req.body);
    res.json(await refresh(ctx, refresh_token));
  });

  r.post('/auth/logout', async (req, res) => {
    const { refresh_token } = parse(z.object({ refresh_token: z.string().min(1) }), req.body);
    await logout(ctx, refresh_token);
    res.status(204).end();
  });

  // Settings > Account Profile
  r.get('/profile', requireAuth, async (req, res) => {
    res.json({ user: await getProfile(ctx, userId(req)) });
  });

  r.put('/profile', requireAuth, async (req, res) => {
    const input = parse(
      z
        .object({
          name: z.string().trim().min(1).max(100).optional(),
          email: signUpEmail.optional(),
          username: username.nullable().optional(),
          avatar: avatar.nullable().optional(),
          current_password: z.string().optional(),
          new_password: newPassword.optional(),
        })
        .refine((b) => [b.name, b.email, b.new_password, b.username, b.avatar].some((v) => v !== undefined), 'nothing to update'),
      req.body,
    );
    res.json({ user: await updateProfile(ctx, userId(req), input) });
  });

  // Confirm the account's email with a 6-digit code (needed before inviting anyone to a project).
  r.post('/profile/verify-email/send', requireAuth, async (req, res) => {
    res.json(await sendEmailCode(ctx, userId(req)));
  });

  r.post('/profile/verify-email', requireAuth, async (req, res) => {
    const { code } = parse(z.object({ code: z.string().trim().regex(/^\d{6}$/, 'The code has 6 digits') }), req.body);
    res.json({ user: await verifyEmailCode(ctx, userId(req), code) });
  });

  return r;
}
