/**
 * The only file you edit. Describe your app here, then run `pnpm test`.
 *
 * Every feature starts as `undecided`, and its cases fail until you do one of two things:
 *   - describe it, using the comment above it as a guide, or
 *   - write notApplicable('why this app does not have it').
 *
 * demo/gauntlet.config.ts and examples/nextjs-better-auth/gauntlet.config.ts are complete examples.
 */
import { defineConfig, undecided } from './src/config.ts';

export default defineConfig({
  // No default on purpose. The suite attacks whatever runs here, so name your app yourself, for
  // example 'http://localhost:3000'. Use a production build with a throwaway database.
  baseURL: process.env['GAUNTLET_BASE_URL'] ?? '',

  // Optional. Leave it out when the app is already running.
  // server: { command: 'pnpm --dir .. start' },

  // The cookie that holds the session. For APIs with tokens use:
  // { kind: 'bearer', readToken: (reply) => JSON.parse(reply.body).accessToken }
  session: { kind: 'cookie', name: 'session' },

  passwordPolicy: { min: 8, max: 128 },

  // Your rate limiter must see each test client as another visitor. In the test environment, let
  // it read the IP from a header that your production proxy always overwrites. See docs/INTEGRATION.md.
  // clientHeaders: (ip) => ({ 'x-forwarded-for': ip }),

  // No login endpoint, for example with server actions? Use loginWithForm('/login') from
  // './src/form-login.ts'.
  // The host check covers baseURL only. If this calls a hosted provider such as Auth0, the attacks go
  // there. Read docs/INTEGRATION.md first.
  login: (client, { email, password }) =>
    client.http.post('/api/login', { data: { email, password } }),

  // Create an account that can sign in right away. Confirm the email here if your app needs it.
  provisionUser: (client, { email, password, name }) =>
    client.http.post('/api/register', { data: { email, password, name } }),

  // Returns the signed-in user's email. Returns no email to anyone else.
  whoamiPath: '/api/me',

  // List every page and endpoint that needs a login. `marker` is text only a signed-in user sees.
  protectedRoutes: [{ path: '/dashboard', marker: 'Your projects' }],

  // Accept one failing case for now. The report prints the reason.
  // waive: { 'MFA-04': 'Waiting for the fix in issue 123' },

  features: {
    // logout: (client) => client.http.post('/api/logout'),
    logout: undecided,

    // { submit: (client, user, extra) => client.http.post('/api/register', { data: { ...user, ...extra } }) }
    registration: undecided,
    // true, when passwords like "password123" are refused
    commonPasswordCheck: undecided,
    // { readMail, extractToken, confirm }
    emailVerification: undecided,

    // { request, readMail, extractToken, submit, expireToken }
    // readMail can ask a local mail catcher such as Mailpit, or read your database.
    passwordReset: undecided,
    // (client, { current, next }) => client.http.post('/api/password', { data: { current, next } })
    passwordChange: undecided,

    // { expire: async (client) => { /* set expires_at of this session to the past */ } }
    sessionExpiry: undecided,
    // 'allowed' or 'latest-only'
    concurrentSessions: undecided,
    // (client, credentials, remember) => client.http.post('/api/login', { data: { ...credentials, remember } })
    rememberMe: undecided,
    // async (client, user) => { /* suspend this account */ }
    accountDisable: undecided,

    // { maxAttempts: 5 }
    accountLockout: undecided,
    // { maxAttempts: 20 }
    ipRateLimit: undecided,

    // { admin: { email, password }, adminRoutes: [{ path: '/admin', marker: 'All customers' }] }
    roles: undecided,
    // async (client, user, role) => { /* change the role in the database */ }
    roleChange: undecided,
    // (client, fields) => client.http.patch('/api/profile', { data: fields })
    profileUpdate: undecided,
    // { create, readPath, listPath, update, remove } for something one user owns
    ownedResource: undecided,

    // { path, fields, changed } for an endpoint that accepts form posts
    crossSitePost: undecided,
    // true, when the session token is a JWT
    jwt: undecided,
    // { enroll, submitCode, submitBackupCode, disableWithoutProof, maxAttempts }
    mfa: undecided,
    // { start, callbackPath, issueCode }
    oauth: undecided,

    // { path: '/login', landsOn: '/dashboard' }
    loginForm: undecided,
    // { path, submitMismatched }
    registerForm: undecided,
    // { parameter: 'next' }
    returnTo: undecided,

    // { concurrentLogins: 20, p95Ms: 1500 }
    performance: undecided,
  },
});
