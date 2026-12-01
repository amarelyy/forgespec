import { z } from 'zod';

/** What a new account may use. Logging in is not checked against these, so existing accounts keep working. */
const ALLOWED_EMAIL = /\.(com|ac\.id)$/i;
const EMAIL_MESSAGE = 'use an email ending in .com or .ac.id';
const PASSWORD_MESSAGE = 'at least 8 characters, with an uppercase letter, a lowercase letter and a number';

export const signUpEmail = z.string().trim().email('enter a valid email').max(200).regex(ALLOWED_EMAIL, EMAIL_MESSAGE);

export const newPassword = z
  .string()
  .min(8, PASSWORD_MESSAGE)
  .max(128)
  .regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, PASSWORD_MESSAGE);
