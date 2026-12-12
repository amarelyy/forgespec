import bcrypt from 'bcryptjs';
import { randomInt } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { AppContext } from '../../context';
import { many, one } from '../../db/pool';
import { conflict, HttpError, notFound, unauthorized, unprocessable } from '../../lib/errors';
import { newId, newToken, sha256 } from '../../lib/ids';

export interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  created_at: string;
  username?: string | null;
  avatar?: string | null;
  email_verified_at?: string | null;
  google_sub?: string | null;
  github_id?: string | null;
}

/** Google and GitHub only hand over emails they have verified themselves. */
export const isVerified = (u: UserRow) => !!(u.email_verified_at || u.google_sub || u.github_id);

export const publicUser = (u: UserRow) => ({
  id: u.id,
  email: u.email,
  name: u.name,
  username: u.username ?? null,
  avatar: u.avatar ?? null,
  email_verified: isVerified(u),
  created_at: u.created_at,
});

export async function issueTokens(ctx: AppContext, user: UserRow) {
  const access_token = jwt.sign({ email: user.email, name: user.name }, ctx.config.jwtSecret, {
    subject: user.id,
    expiresIn: ctx.config.accessTokenTtl as any,
  });
  const refresh_token = newToken();
  const expires = new Date(Date.now() + ctx.config.refreshTokenTtlDays * 86_400_000);
  await ctx.db.query('insert into refresh_tokens (id, user_id, token_hash, expires_at) values ($1,$2,$3,$4)', [newId(), user.id, sha256(refresh_token), expires.toISOString()]);
  return { access_token, refresh_token, token_type: 'Bearer' as const, user: publicUser(user) };
}

export async function register(ctx: AppContext, input: { email: string; name: string; password: string }) {
  const email = input.email.trim().toLowerCase();
  if (await one(ctx.db, 'select id from users where email = $1', [email])) throw conflict('EMAIL_TAKEN', 'An account with this email already exists');
  const hash = await bcrypt.hash(input.password, 10);
  const rows = await many<UserRow>(ctx.db, 'insert into users (id, email, name, password_hash) values ($1,$2,$3,$4) returning *', [newId(), email, input.name.trim(), hash]);
  return issueTokens(ctx, rows[0]);
}

// Compared against when the email is unknown so response time does not reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('forgespec-dummy', 10);

export async function login(ctx: AppContext, input: { email: string; password: string }) {
  const user = await one<UserRow>(ctx.db, 'select * from users where email = $1', [input.email.trim().toLowerCase()]);
  const ok = await bcrypt.compare(input.password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !ok) throw unauthorized('Invalid email or password');
  return issueTokens(ctx, user);
}

/** Rotate: the presented refresh token is revoked and a new pair is issued. */
export async function refresh(ctx: AppContext, token: string) {
  const row = await one<{ id: string; user_id: string; expires_at: string; revoked: boolean }>(
    ctx.db,
    'select id, user_id, expires_at, revoked from refresh_tokens where token_hash = $1',
    [sha256(token)],
  );
  if (!row || row.revoked || new Date(row.expires_at) < new Date()) throw unauthorized('Invalid or expired refresh token');
  await ctx.db.query('update refresh_tokens set revoked = true where id = $1', [row.id]);
  const user = await one<UserRow>(ctx.db, 'select * from users where id = $1', [row.user_id]);
  if (!user) throw unauthorized();
  return issueTokens(ctx, user);
}

export async function logout(ctx: AppContext, token: string) {
  await ctx.db.query('update refresh_tokens set revoked = true where token_hash = $1', [sha256(token)]);
}

export async function getProfile(ctx: AppContext, id: string) {
  const user = await one<UserRow>(ctx.db, 'select * from users where id = $1', [id]);
  if (!user) throw notFound('User');
  return publicUser(user);
}

export interface ProfilePatch {
  name?: string;
  /** A new address: it has to be confirmed again with a code before inviting anyone. */
  email?: string;
  username?: string | null;
  avatar?: string | null;
  current_password?: string;
  new_password?: string;
}

export async function updateProfile(ctx: AppContext, id: string, input: ProfilePatch) {
  const user = await one<UserRow>(ctx.db, 'select * from users where id = $1', [id]);
  if (!user) throw notFound('User');
  let hash = user.password_hash;
  if (input.new_password) {
    if (!input.current_password || !(await bcrypt.compare(input.current_password, user.password_hash))) {
      throw unprocessable('WRONG_PASSWORD', 'Current password is incorrect');
    }
    hash = await bcrypt.hash(input.new_password, 10);
  }
  const username = input.username === undefined ? (user.username ?? null) : input.username;
  if (username && username !== user.username && (await one(ctx.db, 'select 1 from users where username = $1 and id <> $2', [username, id]))) {
    throw conflict('USERNAME_TAKEN', 'That username is already taken');
  }
  const avatar = input.avatar === undefined ? (user.avatar ?? null) : input.avatar;
  const email = input.email?.trim().toLowerCase() ?? user.email;
  const newEmail = email !== user.email;
  if (newEmail && (await one(ctx.db, 'select 1 from users where email = $1 and id <> $2', [email, id]))) {
    throw conflict('EMAIL_TAKEN', 'An account with this email already exists');
  }
  const rows = await many<UserRow>(
    ctx.db,
    `update users set name = $2, password_hash = $3, username = $4, avatar = $5, email = $6,
            email_verified_at = case when $7 then null else email_verified_at end
      where id = $1 returning *`,
    [id, input.name?.trim() ?? user.name, hash, username, avatar, email, newEmail],
  );
  if (newEmail) await ctx.db.query('delete from email_codes where user_id = $1', [id]);
  if (input.new_password) await ctx.db.query('update refresh_tokens set revoked = true where user_id = $1', [id]);
  return publicUser(rows[0]);
}

const CODE_TTL_MS = 15 * 60_000;
const RESEND_AFTER_MS = 60_000;
const MAX_TRIES = 5;

/**
 * Email a 6-digit code that proves the address belongs to this account. Without mail set up (local development) the
 * code is also returned, so the flow can be tried; in production it only ever goes by email.
 */
export async function sendEmailCode(ctx: AppContext, id: string) {
  const user = await one<UserRow>(ctx.db, 'select * from users where id = $1', [id]);
  if (!user) throw notFound('User');
  if (isVerified(user)) throw conflict('ALREADY_VERIFIED', 'This email is already verified');
  const last = await one<{ sent_at: string }>(ctx.db, 'select sent_at from email_codes where user_id = $1', [id]);
  if (last && Date.now() - new Date(last.sent_at).getTime() < RESEND_AFTER_MS) {
    throw new HttpError(429, 'TOO_SOON', 'A code was just sent. Wait a minute before asking for another one.');
  }
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  await ctx.db.query('delete from email_codes where user_id = $1', [id]);
  await ctx.db.query('insert into email_codes (user_id, code_hash, expires_at) values ($1,$2,$3)', [id, sha256(code), new Date(Date.now() + CODE_TTL_MS).toISOString()]);
  await ctx.mailer.send(
    user.email,
    'Your ForgeSpec verification code',
    `Your ForgeSpec code is ${code}. It works for 15 minutes.

If you did not ask for it, you can ignore this email.`,
  );
  const showCode = ctx.config.env !== 'production' && !ctx.config.smtp;
  return { sent_to: user.email, ...(showCode ? { dev_code: code } : {}) };
}

export async function verifyEmailCode(ctx: AppContext, id: string, code: string) {
  const row = await one<{ code_hash: string; expires_at: string; attempts: number }>(ctx.db, 'select code_hash, expires_at, attempts from email_codes where user_id = $1', [id]);
  if (!row || new Date(row.expires_at) < new Date()) throw unprocessable('CODE_EXPIRED', 'That code has expired. Ask for a new one.');
  if (row.attempts >= MAX_TRIES) throw unprocessable('TOO_MANY_TRIES', 'Too many wrong codes. Ask for a new one.');
  if (sha256(code.trim()) !== row.code_hash) {
    await ctx.db.query('update email_codes set attempts = attempts + 1 where user_id = $1', [id]);
    throw unprocessable('WRONG_CODE', 'That code is not right. Check the email and try again.');
  }
  await ctx.db.query('delete from email_codes where user_id = $1', [id]);
  const rows = await many<UserRow>(ctx.db, 'update users set email_verified_at = now() where id = $1 returning *', [id]);
  return publicUser(rows[0]);
}

/** Sharing a project needs a confirmed email, so invitations always come from a real, reachable person. */
export async function requireVerified(ctx: AppContext, id: string) {
  const user = await one<UserRow>(ctx.db, 'select * from users where id = $1', [id]);
  if (!user || !isVerified(user)) throw new HttpError(403, 'EMAIL_NOT_VERIFIED', 'Verify your email in Profile settings before inviting anyone');
}
