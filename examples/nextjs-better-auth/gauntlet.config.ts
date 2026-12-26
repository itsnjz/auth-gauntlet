/** Next.js App Router with Better Auth. Run from the repository root: pnpm example */
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { defineConfig, notApplicable, type Client, type User } from '../../src/config.ts';

const directory = fileURLToPath(new URL('.', import.meta.url));
const baseURL = 'http://localhost:4300';
const adminPassword = 'correct-horse-battery-staple';

/** Test controls are plain database updates, so the app needs no test-only endpoints. */
const database = <T>(use: (db: DatabaseSync) => T): T => {
  const db = new DatabaseSync(`${directory}/example.sqlite`);
  db.exec('PRAGMA busy_timeout = 5000');
  try {
    return use(db);
  } finally {
    db.close();
  }
};

// Better Auth refuses cookie requests without an Origin header. Browsers always send one.
const post =
  (path: string, data: object = {}) =>
  (client: Client) =>
    client.http.post(path, { data, headers: { origin: baseURL } });

const newestMail = async (_client: Client, email: string): Promise<string> =>
  database((db) => {
    const row = db
      .prepare('SELECT body FROM mail WHERE recipient = ? ORDER BY id DESC')
      .get(email.toLowerCase());
    return typeof row?.['body'] === 'string' ? row['body'] : '';
  });

const register = (client: Client, user: User, extra: Record<string, unknown> = {}) =>
  post('/api/auth/sign-up/email', { ...user, ...extra })(client);
const verificationToken = (mail: string) => /token=([\w.-]+)/.exec(mail)?.[1] ?? '';
const confirm = (client: Client, token: string) =>
  client.http.get(`/api/auth/verify-email?token=${encodeURIComponent(token)}`);
const activate = async (client: Client, user: User) => {
  await confirm(client, verificationToken(await newestMail(client, user.email)));
};

export default defineConfig({
  baseURL,
  server: {
    command: 'pnpm --dir examples/nextjs-better-auth start',
    env: {
      BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
      ADMIN_PASSWORD: adminPassword,
      // Only for this run: lets each test client pass for another visitor.
      CLIENT_IP_HEADER: 'x-demo-ip',
    },
  },
  session: { kind: 'cookie', name: 'better-auth.session_token' },
  passwordPolicy: { min: 10, max: 128 },
  clientHeaders: (ip) => ({ 'x-demo-ip': ip }),

  login: (client, { email, password }) =>
    post('/api/auth/sign-in/email', { email, password })(client),
  provisionUser: async (client, user) => {
    const reply = await register(client, user);
    await activate(client, user);
    return reply;
  },
  whoamiPath: '/api/auth/get-session',
  protectedRoutes: [
    { path: '/dashboard', marker: 'Your balance is' },
    { path: '/api/auth/get-session', marker: (user) => user.email },
  ],

  waive: {
    'MFA-04': 'Waiting for https://github.com/better-auth/better-auth/pull/13538',
  },

  features: {
    logout: post('/api/auth/sign-out'),
    registration: { submit: register, activate },
    commonPasswordCheck: notApplicable('The haveIBeenPwned plugin is not installed'),
    emailVerification: { readMail: newestMail, extractToken: verificationToken, confirm },
    passwordReset: {
      request: (client, email) => post('/api/auth/request-password-reset', { email })(client),
      readMail: async (client, email) => {
        const mail = await newestMail(client, email);
        return mail.startsWith('Reset') ? mail : '';
      },
      extractToken: (mail) => /reset-password\/([\w-]+)/.exec(mail)?.[1] ?? '',
      submit: (client, { token, password }) =>
        post('/api/auth/reset-password', { token, newPassword: password })(client),
      expireToken: async (_client, token) =>
        database((db) => {
          db.prepare('UPDATE verification SET expiresAt = ? WHERE identifier = ?').run(
            new Date(0).toISOString(),
            `reset-password:${token}`,
          );
        }),
    },
    passwordChange: (client, { current, next }) =>
      post('/api/auth/change-password', {
        currentPassword: current,
        newPassword: next,
        revokeOtherSessions: true,
      })(client),
    sessionExpiry: {
      expire: async (client) => {
        const cookies = await client.context.cookies(baseURL);
        const value = cookies.find((c) => c.name === 'better-auth.session_token')?.value ?? '';
        const token = decodeURIComponent(value).split('.')[0] ?? '';
        database((db) => {
          db.prepare('UPDATE session SET expiresAt = ? WHERE token = ?').run(
            new Date(0).toISOString(),
            token,
          );
        });
      },
    },
    concurrentSessions: 'allowed',
    rememberMe: (client, credentials, rememberMe) =>
      post('/api/auth/sign-in/email', { ...credentials, rememberMe })(client),
    accountDisable: notApplicable('The app has no way to suspend an account'),
    accountLockout: notApplicable('Better Auth limits logins per IP address, not per account'),
    ipRateLimit: { maxAttempts: 3 },
    roles: {
      admin: { email: 'admin@demo.test', password: adminPassword },
      adminRoutes: [
        { path: '/admin', marker: 'Revenue this month' },
        { path: '/api/admin/users', marker: 'All customer accounts' },
      ],
    },
    roleChange: async (_client, { email }, role) =>
      database((db) => {
        db.prepare('UPDATE user SET role = ? WHERE email = ?').run(role, email);
      }),
    profileUpdate: (client, fields) => post('/api/auth/update-user', fields)(client),
    ownedResource: {
      create: async (client, text) =>
        (await (await post('/api/notes', { text })(client)).json()).id,
      readPath: (id) => `/api/notes/${id}`,
      listPath: '/api/notes',
      update: (client, id, text) => client.http.put(`/api/notes/${id}`, { data: { text } }),
      remove: (client, id) => client.http.delete(`/api/notes/${id}`),
    },
    crossSitePost: notApplicable('No endpoint accepts form posts. The API reads JSON only'),
    jwt: notApplicable('Sessions are random tokens stored in the database'),
    mfa: {
      maxAttempts: 10,
      enroll: async (client, user, authenticator) => {
        const { password } = user;
        const reply = await post('/api/auth/two-factor/enable', { password })(client);
        const { totpURI, backupCodes } = await reply.json();
        const secret = new URL(totpURI).searchParams.get('secret') ?? '';
        await post('/api/auth/two-factor/verify-totp', {
          code: await authenticator.code(secret),
        })(client);
        return { secret, backupCodes };
      },
      submitCode: (client, code) => post('/api/auth/two-factor/verify-totp', { code })(client),
      submitBackupCode: (client, code) =>
        post('/api/auth/two-factor/verify-backup-code', { code })(client),
      disableWithoutProof: post('/api/auth/two-factor/disable'),
    },
    oauth: notApplicable('No social provider is set up'),
    loginForm: { path: '/login', landsOn: '/dashboard' },
    registerForm: {
      path: '/register',
      submitMismatched: async (page, user, confirmation) => {
        await page.getByLabel('Name').fill(user.name);
        await page.getByLabel('Email').fill(user.email);
        await page.getByLabel('Password', { exact: true }).fill(user.password);
        await page.getByLabel('Repeat the password').fill(confirmation);
        await page.getByRole('button', { name: 'Create account' }).click();
      },
    },
    returnTo: { parameter: 'next' },
    performance: { concurrentLogins: 20, p95Ms: 3_000 },
  },
});
