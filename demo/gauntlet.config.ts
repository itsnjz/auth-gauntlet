import { defineConfig, type Client, type User } from '../src/config.ts';

const port = process.env['PORT'] ?? '4100';

const post = (path: string, data: object) => (client: Client) => client.http.post(path, { data });

const mail = async (client: Client, email: string): Promise<string> => {
  const reply = await client.http.get(`/__test/mail?to=${encodeURIComponent(email)}`);
  return (await reply.json()).text;
};
const tokenIn = (text: string) => /token=([\w-]+)/.exec(text)?.[1] ?? '';

const register = (client: Client, user: User, extra: Record<string, unknown> = {}) =>
  post('/api/register', { ...user, ...extra })(client);
const activate = async (client: Client, user: User) => {
  await post('/api/verify', { token: tokenIn(await mail(client, user.email)) })(client);
};

export default defineConfig({
  baseURL: `http://localhost:${port}`,
  server: {
    command: `node ${process.env['DEMO_SERVER'] ?? 'demo/server.ts'}`,
    env: { PORT: port, DEMO_BUG: process.env['DEMO_BUG'] ?? '' },
  },
  session: { kind: 'cookie', name: 'session' },
  passwordPolicy: { min: 10, max: 128 },
  clientHeaders: (ip) => ({ 'x-demo-ip': ip }),

  login: (client, { email, password }) => post('/api/login', { email, password })(client),
  provisionUser: async (client, user) => {
    const reply = await register(client, user);
    await activate(client, user);
    return reply;
  },
  whoamiPath: '/api/me',
  protectedRoutes: [
    { path: '/dashboard', marker: 'Your balance is' },
    { path: '/api/me', marker: (user) => user.email },
  ],

  features: {
    logout: post('/api/logout', {}),
    registration: { submit: register, activate },
    commonPasswordCheck: true,
    emailVerification: {
      readMail: mail,
      extractToken: tokenIn,
      confirm: (client, token) => post('/api/verify', { token })(client),
    },
    passwordReset: {
      request: (client, email) => post('/api/reset/request', { email })(client),
      readMail: mail,
      extractToken: tokenIn,
      submit: (client, input) => post('/api/reset', input)(client),
      expireToken: async (client, token) => {
        await post('/__test/expire-reset', { token })(client);
      },
    },
    passwordChange: (client, input) => post('/api/password', input)(client),
    sessionExpiry: {
      expire: async (client) => {
        await post('/__test/expire-session', {})(client);
      },
    },
    concurrentSessions: 'allowed',
    rememberMe: (client, credentials, remember) =>
      post('/api/login', { ...credentials, remember })(client),
    accountDisable: async (client, { email }) => {
      await post('/__test/user', { email, disabled: true })(client);
    },
    accountLockout: { maxAttempts: 5 },
    ipRateLimit: { maxAttempts: 20 },
    roles: {
      admin: { email: 'admin@demo.test', password: 'correct-horse-battery-staple' },
      adminRoutes: [
        { path: '/admin', marker: 'Revenue this month' },
        { path: '/api/admin/users', marker: 'All customer accounts' },
      ],
    },
    roleChange: async (client, { email }, role) => {
      await post('/__test/user', { email, role })(client);
    },
    profileUpdate: (client, fields) => post('/api/profile', fields)(client),
    ownedResource: {
      create: async (client, text) =>
        (await (await post('/api/notes', { text })(client)).json()).id,
      readPath: (id) => `/api/notes/${id}`,
      listPath: '/api/notes',
      update: (client, id, text) => client.http.put(`/api/notes/${id}`, { data: { text } }),
      remove: (client, id) => client.http.delete(`/api/notes/${id}`),
    },
    crossSitePost: {
      path: '/api/profile',
      fields: { name: 'Hacked by CSRF' },
      changed: async (client) =>
        (await (await client.http.get('/api/me')).text()).includes('Hacked by CSRF'),
    },
    jwt: true,
    mfa: {
      periodSeconds: 3,
      maxAttempts: 5,
      enroll: async (client, _user, authenticator) => {
        const { secret, backupCodes } = await (await post('/api/mfa/enroll', {})(client)).json();
        await post('/api/mfa/confirm', { code: await authenticator.code(secret) })(client);
        return { secret, backupCodes };
      },
      submitCode: (client, code) => post('/api/mfa/verify', { code })(client),
      submitBackupCode: (client, backupCode) => post('/api/mfa/verify', { backupCode })(client),
      disableWithoutProof: post('/api/mfa/disable', {}),
    },
    oauth: {
      start: async (client) => {
        const reply = await client.http.get('/api/oauth/start', { maxRedirects: 0 });
        return reply.headers()['location'] ?? '';
      },
      callbackPath: '/api/oauth/callback',
      issueCode: async (client) => {
        const email = 'admin@demo.test';
        const reply = await post('/__test/oauth-code', { email })(client);
        return { code: (await reply.json()).code, email };
      },
    },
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
    performance: { concurrentLogins: 20, p95Ms: 2_000 },
  },
});
