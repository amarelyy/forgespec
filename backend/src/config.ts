import 'dotenv/config';

const env = process.env;

/** GITHUB_REDIRECT_URL is accepted too, since the two names are easy to mix up. */
const githubRedirect = env.GITHUB_REDIRECT_URI || env.GITHUB_REDIRECT_URL;

export interface Config {
  env: string;
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  accessTokenTtl: string;
  refreshTokenTtlDays: number;
  corsOrigin: string;
  storageDir: string;
  exportTtlHours: number;
  distributor: { provider: 'mock' | 'nexar' | 'digikey'; nexarClientId?: string; nexarClientSecret?: string; digikeyClientId?: string; digikeyClientSecret?: string };
  /** Account to create on start; off unless both ADMIN_EMAIL and ADMIN_PASSWORD are set. */
  admin?: { email: string; password: string; name: string };
  /** Where the web app lives; Google sign-in sends the browser back here. */
  appUrl: string;
  /** Real email; off (mail is only logged) unless SMTP_HOST is set. */
  smtp?: { host: string; port: number; secure: boolean; user?: string; pass?: string; from: string };
  /** "Continue with Google"; off unless the client id, secret and redirect URI are all set. */
  google?: { clientId: string; clientSecret: string; redirectUri: string };
  /** "Continue with GitHub"; off unless the client id, secret and redirect URI are all set. */
  github?: { clientId: string; clientSecret: string; redirectUri: string };
}

export function loadConfig(overrides: Partial<Config> = {}): Config {
  const config: Config = {
    env: env.NODE_ENV ?? 'development',
    port: Number(env.PORT ?? 4000),
    databaseUrl: env.DATABASE_URL ?? 'postgres://forgespec:forgespec@localhost:5432/forgespec',
    jwtSecret: env.JWT_SECRET || 'dev-only-secret-change-me',
    accessTokenTtl: env.ACCESS_TOKEN_TTL ?? '15m',
    refreshTokenTtlDays: Number(env.REFRESH_TOKEN_TTL_DAYS ?? 7),
    corsOrigin: env.CORS_ORIGIN ?? 'http://localhost:5173',
    storageDir: env.STORAGE_DIR ?? './storage-data',
    exportTtlHours: Number(env.EXPORT_TTL_HOURS ?? 24),
    distributor: {
      provider: env.DISTRIBUTOR_PROVIDER === 'nexar' || env.DISTRIBUTOR_PROVIDER === 'digikey' ? env.DISTRIBUTOR_PROVIDER : 'mock',
      nexarClientId: env.NEXAR_CLIENT_ID,
      nexarClientSecret: env.NEXAR_CLIENT_SECRET,
      digikeyClientId: env.DIGIKEY_CLIENT_ID,
      digikeyClientSecret: env.DIGIKEY_CLIENT_SECRET,
    },
    admin: env.ADMIN_EMAIL && env.ADMIN_PASSWORD ? { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD, name: env.ADMIN_NAME ?? 'Admin' } : undefined,
    appUrl: (env.APP_URL ?? (env.CORS_ORIGIN ?? 'http://localhost:5173').split(',')[0]!).trim().replace(/\/+$/, ''),
    smtp: env.SMTP_HOST
      ? {
          host: env.SMTP_HOST,
          port: Number(env.SMTP_PORT ?? 587),
          secure: env.SMTP_SECURE === 'true' || env.SMTP_PORT === '465',
          user: env.SMTP_USER || undefined,
          pass: env.SMTP_PASS || undefined,
          from: env.SMTP_FROM ?? (env.SMTP_USER ? `ForgeSpec <${env.SMTP_USER}>` : 'ForgeSpec <no-reply@localhost>'),
        }
      : undefined,
    google:
      env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REDIRECT_URI
        ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET, redirectUri: env.GOOGLE_REDIRECT_URI }
        : undefined,
    github:
      env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET && githubRedirect
        ? { clientId: env.GITHUB_CLIENT_ID, clientSecret: env.GITHUB_CLIENT_SECRET, redirectUri: githubRedirect }
        : undefined,
    ...overrides,
  };
  if (config.env === 'production' && config.jwtSecret === 'dev-only-secret-change-me') {
    throw new Error('JWT_SECRET must be set in production');
  }
  return config;
}
