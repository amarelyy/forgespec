import bcrypt from 'bcryptjs';
import { Db, one } from '../../db/pool';
import { newId } from '../../lib/ids';

export interface AdminAccount {
  email: string;
  password: string;
  name: string;
}

/**
 * Creates the operator's account from ADMIN_EMAIL / ADMIN_PASSWORD when it does not exist yet.
 * An existing account is never changed, so restarting does not reset a password.
 * This is an ordinary user: project roles are still decided per project.
 */
export async function ensureAdminUser(db: Db, admin: AdminAccount): Promise<'created' | 'exists'> {
  const email = admin.email.trim().toLowerCase();
  // The operator chose this address in the server's settings, so it counts as verified (it may not receive mail).
  if (await one(db, 'select id from users where email = $1', [email])) {
    await db.query('update users set email_verified_at = coalesce(email_verified_at, now()) where email = $1', [email]);
    return 'exists';
  }
  const hash = await bcrypt.hash(admin.password, 10);
  await db.query('insert into users (id, email, name, password_hash, email_verified_at) values ($1,$2,$3,$4,now())', [newId(), email, admin.name.trim() || 'Admin', hash]);
  return 'created';
}
