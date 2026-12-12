import { createApp } from './app';
import { loadConfig } from './config';
import { createProvider } from './modules/distributor/create';
import { AppContext } from './context';
import { createPgDb } from './db/pool';
import { migrate } from './db/migrate';
import { ensureAdminUser } from './modules/auth/admin';
import { newPassword } from './modules/auth/credentials';
import { DistributorAdapter } from './modules/distributor/adapter';
import { purgeExpiredExports } from './modules/export/service';
import { ConsoleMailer, SmtpMailer } from './modules/notifications/mailer';
import { LocalStorage } from './storage/storage';

async function main() {
  const config = loadConfig();
  const db = createPgDb(config.databaseUrl);
  await migrate(db);
  if (config.admin) {
    console.log(`Admin account ${config.admin.email}: ${await ensureAdminUser(db, config.admin)}`);
    if (!newPassword.safeParse(config.admin.password).success) console.warn('ADMIN_PASSWORD is weaker than what sign-up requires. Use a stronger one on a public server.');
  }

  const ctx: AppContext = {
    config,
    db,
    distributor: new DistributorAdapter(db, createProvider(config.distributor)),
    storage: new LocalStorage(config.storageDir),
    mailer: config.smtp ? new SmtpMailer(config.smtp) : new ConsoleMailer(),
  };

  console.log(config.smtp ? `Email: sending through ${config.smtp.host}` : 'Email: not set up, messages are only logged (set SMTP_HOST to send for real)');

  const server = createApp(ctx).listen(config.port, () => {
    console.log(`ForgeSpec API on :${config.port} (distributor: ${ctx.distributor.providerName})`);
  });

  const sweep = setInterval(() => purgeExpiredExports(ctx).catch((e) => console.error('[purge]', e)), 60 * 60_000);
  const stop = () => {
    clearInterval(sweep);
    server.close(() => db.close().finally(() => process.exit(0)));
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
