/**
 * A small but complete auth app with no dependencies. It is the target of `pnpm demo`.
 * Started with DEMO_BUG=<name> it has exactly one security hole. See bugs.ts.
 * Do not copy it into a product: the data lives in memory and /__test routes are public.
 */
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { encodeBase32, stepAt, totpAt } from '../src/authenticator.ts';
import { isBugName, type BugName } from './bugs.ts';
import { hashPassword, matchesPassword, signJwt, verifyJwt } from './crypto.ts';
import { dashboardPage, adminPage, loginPage, notFoundPage, registerPage } from './pages.ts';

const port = Number(process.env['PORT'] ?? 4100);
const origin = `http://localhost:${port}`;
const chosen = process.env['DEMO_BUG'] ?? '';
if (chosen && !isBugName(chosen)) throw new Error(`Unknown DEMO_BUG "${chosen}"`);
export const bug = (name: BugName): boolean => chosen === name;

const day = 86_400_000;
const limits = { minPassword: 10, maxPassword: 128, perAccount: 5, perIp: 20, mfa: 5 };
const mfaPeriod = 3;
/** Requests to guarded routes each IP may make without a session. Off unless DEMO_VISITOR_LIMIT is set. */
const visitorLimit = Number(process.env['DEMO_VISITOR_LIMIT'] ?? Infinity);
const visits = new Map<string, number>();
const commonPasswords = new Set(
  'password123 1234567890 qwertyuiop password1234 123456789012 qwertyuiop123 passwordpassword'.split(
    ' ',
  ),
);

type Role = 'user' | 'admin';
type User = {
  id: string;
  email: string;
  name: string;
  role: Role;
  passwordHash: string;
  previousHash?: string;
  verified: boolean;
  disabled: boolean;
  mfa?: {
    secret: string;
    active: boolean;
    lastStep: number;
    failures: number;
    backup: Set<string>;
  };
};
type Session = { id: string; userId: string; expiresAt: number; awaitingCode: boolean };
type Note = { id: string; ownerId: string; text: string };

const users: User[] = [];
const sessions = new Map<string, Session>();
const adopted = new Map<string, string>();
const notes = new Map<string, Note>();
const resets = new Map<string, { userId: string; expiresAt: number }>();
const verifications = new Map<string, string>();
const mails: { to: string; text: string }[] = [];
const oauthCodes = new Map<string, string>();
const failuresByAccount = new Map<string, number>();
const failuresByIp = new Map<string, number>();
const pendingEmails = new Set<string>();

const jwtSecret = bug('jwt-weak-secret') ? 'secret' : randomBytes(32).toString('hex');
const dummyHash = await hashPassword('nobody has this password');

const normalise = (email: string) =>
  bug('case-sensitive-email') || bug('case-variant-account')
    ? email.trim()
    : email.trim().toLowerCase();
const findUser = (email: string) => users.find((user) => user.email === normalise(email));
const preparePassword = (password: string) => {
  if (bug('case-insensitive-password')) return password.toLowerCase();
  if (bug('bcrypt-truncation')) return password.slice(0, 72);
  return password;
};

async function addUser(fields: Pick<User, 'email' | 'name'> & { password: string }) {
  const user: User = {
    id: randomUUID(),
    email: normalise(fields.email),
    name: fields.name,
    role: 'user',
    passwordHash: await hashPassword(preparePassword(fields.password)),
    verified: false,
    disabled: false,
  };
  users.push(user);
  return user;
}

const admin = await addUser({
  email: 'admin@demo.test',
  name: 'Admin',
  password: 'correct-horse-battery-staple',
});
Object.assign(admin, { role: 'admin', verified: true });

class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type Access = 'public' | 'user' | 'admin';
type Body = Record<string, unknown>;
type Context = {
  readonly request: IncomingMessage;
  readonly response: ServerResponse;
  readonly path: string;
  readonly query: URLSearchParams;
  readonly cookies: ReadonlyMap<string, string>;
  readonly ip: string;
  readonly body: Body;
  readonly session: Session | undefined;
  readonly user: User | undefined;
};

const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const header = (request: IncomingMessage, name: string): string => {
  const value = request.headers[name];
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
};

function send(
  { response }: Context,
  status: number,
  body: string | object,
  headers: Record<string, string> = {},
) {
  const isPage = typeof body === 'string';
  response.writeHead(status, {
    'content-type': isPage ? 'text/html; charset=utf-8' : 'application/json',
    'cache-control': bug('public-cache') ? 'public, max-age=3600' : 'private, no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'same-origin',
    ...(bug('framable')
      ? {}
      : { 'x-frame-options': 'DENY', 'content-security-policy': "frame-ancestors 'none'" }),
    ...headers,
  });
  response.end(isPage ? body : JSON.stringify(body));
}

const redirect = (context: Context, location: string) =>
  send(context, 303, '', { location: encodeURI(decodeURI(location)) });

// Sessions

function setSessionCookie({ response }: Context, value: string, maxAge?: number) {
  const parts = [
    `session=${value}`,
    'Path=/',
    ...(bug('readable-cookie') ? [] : ['HttpOnly']),
    ...(bug('no-samesite') ? [] : ['SameSite=Lax']),
    ...(maxAge === undefined ? [] : [`Max-Age=${maxAge}`]),
  ];
  response.appendHeader('set-cookie', parts.join('; '));
}

function startSession(
  context: Context,
  user: User,
  { remember = false, awaitingCode = false } = {},
) {
  if (bug('one-session')) endSessions(user.id);
  const existing = [...sessions.values()].find((session) => session.userId === user.id);
  const id = bug('same-token') && existing ? existing.id : randomUUID();
  const lifetime = remember ? 30 * day : day / 2;
  sessions.set(id, { id, userId: user.id, expiresAt: Date.now() + lifetime, awaitingCode });

  const planted = context.cookies.get('session');
  if (bug('session-fixation') && planted) {
    adopted.set(planted, id);
    return;
  }
  const issuedAt = bug('same-token') ? 1_700_000_000 : Math.floor(Date.now() / 1000);
  const jwt = signJwt(
    {
      sid: id,
      sub: user.id,
      role: user.role,
      iat: issuedAt,
      ...(bug('jwt-forever') ? {} : { exp: Math.floor((Date.now() + lifetime) / 1000) }),
      ...(bug('same-token') ? { exp: 4_000_000_000 } : {}),
      ...(bug('jwt-hash') ? { passwordHash: user.passwordHash } : {}),
    },
    jwtSecret,
  );
  setSessionCookie(
    context,
    jwt,
    remember && !bug('remember-ignored') ? (30 * day) / 1000 : undefined,
  );
}

function endSessions(userId: string, except?: string) {
  for (const session of sessions.values()) {
    if (session.userId === userId && session.id !== except) sessions.delete(session.id);
  }
}

function readSession(value: string | undefined): { session: Session; user: User } | undefined {
  if (value === undefined) return undefined;
  const claims = verifyJwt(value, jwtSecret, {
    allowNone: bug('jwt-none'),
    skipSignature: bug('jwt-unverified'),
  });
  const id = claims?.['sid'] ?? adopted.get(value);
  const session = sessions.get(text(id));
  if (!session && bug('junk-token') && !claims) {
    return {
      session: { id: '', userId: admin.id, expiresAt: 0, awaitingCode: false },
      user: admin,
    };
  }
  if (!session) return undefined;
  if (session.expiresAt < Date.now() && !bug('immortal-session')) return undefined;
  const user = users.find((candidate) => candidate.id === session.userId);
  if (!user || (user.disabled && !bug('disabled-session') && !bug('disabled-login')))
    return undefined;
  if (bug('stale-role') && claims?.['role'] === 'admin')
    return { session, user: { ...user, role: 'admin' } };
  return { session, user };
}

// Signing in

let currentUser: User | undefined;

/** The query that string concatenation turns into a way in. */
function injectableLogin(email: string, password: string): User | undefined {
  const database = new DatabaseSync(':memory:');
  database.exec('CREATE TABLE users (id TEXT, email TEXT, password TEXT)');
  const insert = database.prepare('INSERT INTO users VALUES (?, ?, ?)');
  for (const user of users) insert.run(user.id, user.email, user.passwordHash);
  try {
    const row = database
      .prepare(`SELECT id FROM users WHERE email = '${email}' AND password = '${password}'`)
      .get();
    return users.find((user) => user.id === row?.['id']);
  } catch {
    return undefined;
  } finally {
    database.close();
  }
}

async function checkPassword(email: string, password: string): Promise<User | undefined> {
  if (bug('sql-injection')) {
    const injected = injectableLogin(email, password);
    if (injected) return injected;
  }
  const user = findUser(email);
  if (!user) {
    if (bug('unknown-email-welcome')) {
      return Object.assign(await addUser({ email, password, name: 'New' }), { verified: true });
    }
    // Same amount of work as a real check, so timing gives nothing away.
    if (!bug('login-timing')) await matchesPassword(password, dummyHash);
    return undefined;
  }
  if (bug('any-password')) return user;
  if (bug('password-of-anyone')) {
    for (const other of users) if (await matchesPassword(password, other.passwordHash)) return user;
    return undefined;
  }
  const typed = bug('mangled-password') ? password.replace(/[^\x20-\x7e]/g, '') : password;
  if (await matchesPassword(preparePassword(typed), user.passwordHash)) return user;
  if (user.previousHash && (await matchesPassword(password, user.previousHash))) return user;
  return undefined;
}

type LoginResult = 'signed-in' | 'code-needed';

async function logIn(context: Context): Promise<LoginResult> {
  const email = text(context.body['email']);
  const password = text(context.body['password']);
  const account = normalise(email);
  if (bug('slow-login')) await new Promise((resolve) => setTimeout(resolve, 3_000));

  const raw = context.body['password'];
  const known = findUser(email);
  if (known && bug('object-password') && typeof raw === 'object' && raw !== null) {
    startSession(context, known);
    return 'signed-in';
  }
  if (known && bug('blank-password') && password === '') {
    startSession(context, known);
    return 'signed-in';
  }

  if (!email.trim() || !password.trim()) throw new HttpError(400, 'Enter your email and password.');
  if (bug('long-input-crash') && password.length > 10_000) throw new Error('out of memory');

  const ipFailures = failuresByIp.get(context.ip) ?? 0;
  const accountFailures = failuresByAccount.get(account) ?? 0;
  const accountLocked = accountFailures >= limits.perAccount && !bug('no-lockout');
  const ipLocked = ipFailures >= limits.perIp && !bug('no-ip-limit');
  if (ipLocked || (accountLocked && (known || !bug('lockout-reveals')))) {
    throw new HttpError(429, 'Too many attempts. Try again in 15 minutes.');
  }

  const tooLong = email.length > 254 || password.length > 1_000;
  let user = tooLong ? undefined : await checkPassword(email, password);
  if (user?.disabled && !bug('disabled-login')) user = undefined;
  if (!user) {
    failuresByIp.set(context.ip, ipFailures + 1);
    failuresByAccount.set(account, (failuresByAccount.get(account) ?? 0) + 1);
    if (bug('login-names-problem') && !known) {
      throw new HttpError(401, 'No account with that email.');
    }
    throw new HttpError(401, 'The email or password is wrong.');
  }
  if (!user.verified && !bug('unverified-login')) {
    throw new HttpError(403, 'Confirm your email first. We sent you a link.');
  }
  if (!bug('lockout-never-resets')) failuresByAccount.delete(account);

  if (bug('shared-current-user')) {
    currentUser = user;
    await new Promise((resolve) => setTimeout(resolve, 20));
    user = currentUser;
  }
  if (bug('login-broken')) return 'signed-in';
  const awaitingCode = Boolean(user.mfa?.active) && !bug('mfa-optional');
  startSession(context, user, { remember: Boolean(context.body['remember']), awaitingCode });
  return awaitingCode ? 'code-needed' : 'signed-in';
}

// Registration and password rules

function assertPassword(password: string) {
  const min = limits.minPassword + (bug('minimum-off-by-one') ? 1 : 0);
  if (password.length < min && !bug('short-password')) {
    throw new HttpError(400, `Use at least ${limits.minPassword} characters.`);
  }
  if (password.length > limits.maxPassword && !bug('no-maximum')) {
    throw new HttpError(400, `Use at most ${limits.maxPassword} characters.`);
  }
  if (commonPasswords.has(password.toLowerCase()) && !bug('common-passwords')) {
    throw new HttpError(400, 'That password is on every list of leaked passwords.');
  }
}

async function register({ body }: Context) {
  const [email, password, name] = [text(body['email']), text(body['password']), text(body['name'])];
  if (!bug('blank-registration')) {
    if (!email.trim() || !password || !name.trim())
      throw new HttpError(400, 'Fill in every field.');
    if (!bug('any-email') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new HttpError(400, 'Enter a valid email address.');
    }
    assertPassword(password);
  }
  if (bug('register-lost')) return;

  const key = normalise(email);
  const existing = findUser(email);
  if (existing && bug('register-overwrites')) {
    existing.passwordHash = await hashPassword(password);
    return;
  }
  if (existing || pendingEmails.has(key)) throw new HttpError(409, 'That email is already in use.');
  // Reserve the email before the first await, the way a UNIQUE constraint would.
  if (!bug('signup-race')) pendingEmails.add(key);
  try {
    const user = await addUser({ email, password, name });
    if (bug('register-role')) Object.assign(user, { role: body['role'] ?? user.role });
    const token = randomBytes(24).toString('hex');
    verifications.set(token, user.id);
    mails.push({ to: user.email, text: `Confirm: ${origin}/verify?token=${token}` });
  } finally {
    pendingEmails.delete(key);
  }
}

// Multi-factor authentication

function acceptsCode(user: User, code: string): boolean {
  const { mfa } = user;
  if (!mfa || bug('mfa-broken')) return false;
  if (bug('mfa-any-code')) return true;
  const now = stepAt(Date.now(), mfaPeriod);
  const reach = bug('mfa-wide-window') ? 100 : 1;
  for (let step = now - reach; step <= now + reach; step++) {
    if (totpAt(mfa.secret, step) !== code) continue;
    if (step <= mfa.lastStep && !bug('mfa-replay') && !bug('mfa-wide-window')) return false;
    mfa.lastStep = step;
    return true;
  }
  return false;
}

function finishMfa({ session, user, body }: Context) {
  if (!session?.awaitingCode || !user?.mfa) throw new HttpError(401, 'Sign in first.');
  if (user.mfa.failures >= limits.mfa && !bug('mfa-unlimited')) {
    throw new HttpError(429, 'Too many wrong codes. Try again in 15 minutes.');
  }
  const backup = text(body['backupCode']);
  const accepted = backup ? user.mfa.backup.has(backup) : acceptsCode(user, text(body['code']));
  if (!accepted) {
    user.mfa.failures++;
    throw new HttpError(401, 'That code is not right.');
  }
  if (!bug('backup-reusable')) user.mfa.backup.delete(backup);
  user.mfa.failures = 0;
  session.awaitingCode = false;
}

// Small helpers for the routes

const signedIn = ({ user }: Context): User => {
  if (!user) throw new HttpError(401, 'Sign in first.');
  return user;
};

const localPath = (next: string): string => {
  if (bug('open-redirect') && next) return next;
  if (bug('next-ignored')) return '/dashboard';
  // Resolve it the way a browser would and keep it only when it stays on this site.
  const url = URL.parse(next, origin);
  const safe = url?.origin === origin && next.startsWith('/') && !url.pathname.startsWith('//');
  return safe ? url.pathname + url.search : '/dashboard';
};

const publicOrigin = ({ request }: Context, flaw: BugName): string =>
  bug(flaw) ? `http://${header(request, 'x-forwarded-host') || header(request, 'host')}` : origin;

const profile = (user: User) =>
  bug('hash-in-profile')
    ? user
    : { id: user.id, email: user.email, name: user.name, role: user.role };

const ownNote = ({ path, user }: Context, flaw: BugName): Note => {
  const note = notes.get(path.split('/').at(-1) ?? '');
  const allowed = note && (note.ownerId === user?.id || bug(flaw) || bug('public-notes'));
  if (!allowed) throw new HttpError(404, 'There is no such note.');
  return note;
};

// Routes

type Route = { readonly access: Access; readonly run: (context: Context) => unknown };

const ok = (context: Context, extra: object = {}) => send(context, 200, { ok: true, ...extra });

const routes: Record<string, Route> = {
  'GET /': { access: 'public', run: (c) => redirect(c, '/login') },
  'GET /login': {
    access: 'public',
    run: (c) =>
      send(
        c,
        200,
        loginPage({ bug, next: c.query.get('next') ?? '', error: c.query.get('error') }),
      ),
  },
  'POST /login': {
    access: 'public',
    run: async (c) => {
      const next = text(c.body['next']);
      try {
        await logIn(c);
      } catch (error) {
        if (!(error instanceof HttpError)) throw error;
        const message = bug('silent-error') || bug('silent-empty-form') ? null : error.message;
        return send(c, error.status, loginPage({ bug, next, error: message }));
      }
      redirect(c, bug('lands-nowhere') ? '/login' : localPath(next));
    },
  },
  'GET /register': { access: 'public', run: (c) => send(c, 200, registerPage({ error: null })) },
  'POST /register': {
    access: 'public',
    run: async (c) => {
      try {
        if (c.body['password'] !== c.body['confirmation'] && !bug('confirmation-ignored')) {
          throw new HttpError(400, 'The two passwords are different.');
        }
        await register(c);
      } catch (error) {
        if (!(error instanceof HttpError)) throw error;
        return send(c, error.status, registerPage({ error: error.message }));
      }
      redirect(c, '/login');
    },
  },
  'GET /dashboard': {
    access: 'user',
    run: (c) => send(c, 200, dashboardPage({ bug, name: c.user?.name ?? '' })),
  },
  'GET /admin': { access: 'admin', run: (c) => send(c, 200, adminPage()) },
  'GET /app.js': {
    access: 'public',
    run: (c) => {
      // Joined at run time so that secret scanners do not flag this repository.
      const leaked = bug('secret-in-bundle')
        ? `const key = "${'sk_' + 'live_'}${'a1B2'.repeat(6)}";`
        : '';
      send(c, 200, `${leaked}document.documentElement.dataset.ready = "true";`, {
        'content-type': 'text/javascript',
      });
    },
  },

  'POST /api/login': {
    access: 'public',
    run: async (c) => ok(c, { next: await logIn(c) }),
  },
  'POST /api/logout': {
    access: 'public',
    run: (c) => {
      if (c.session && !bug('logout-cookie-only')) sessions.delete(c.session.id);
      setSessionCookie(c, '', 0);
      ok(c);
    },
  },
  'GET /api/me': {
    access: 'user',
    run: (c) => {
      const wanted = c.query.get('userId');
      const other = users.find((user) => user.id === wanted || user.email === wanted);
      send(c, 200, { user: profile((bug('user-id-parameter') && other) || signedIn(c)) });
    },
  },
  'POST /api/profile': {
    access: 'user',
    run: (c) => {
      const user = signedIn(c);
      if (bug('profile-role')) Object.assign(user, c.body);
      const name = text(c.body['name']).trim();
      if (name) user.name = name;
      send(c, 200, { user: profile(user) });
    },
  },
  'POST /api/password': {
    access: 'user',
    run: async (c) => {
      const user = signedIn(c);
      const current = text(c.body['current']);
      if (!bug('change-without-current') && !(await matchesPassword(current, user.passwordHash))) {
        throw new HttpError(403, 'The current password is wrong.');
      }
      assertPassword(text(c.body['next']));
      user.passwordHash = await hashPassword(text(c.body['next']));
      if (!bug('change-keeps-sessions')) endSessions(user.id, c.session?.id);
      ok(c);
    },
  },
  'GET /api/admin/users': {
    access: 'admin',
    run: (c) => send(c, 200, { title: 'All customer accounts', count: users.length }),
  },

  'POST /api/register': {
    access: 'public',
    run: async (c) => {
      await register(c);
      send(c, 201, { ok: true });
    },
  },
  'POST /api/verify': {
    access: 'public',
    run: (c) => {
      const token = text(c.body['token']);
      const id = verifications.get(token);
      const user = users.find((candidate) => candidate.id === id);
      if (user) user.verified = true;
      else if (bug('any-verification')) for (const each of users) each.verified = true;
      else throw new HttpError(400, 'That link is not valid.');
      verifications.delete(token);
      ok(c);
    },
  },

  'POST /api/reset/request': {
    access: 'public',
    run: (c) => {
      const user = findUser(text(c.body['email']));
      const message = 'If that account exists, a link is on its way.';
      if (!user) {
        if (bug('reset-names-problem')) throw new HttpError(404, 'No account with that email.');
        return ok(c, { message });
      }
      if (!bug('reset-older-valid')) {
        for (const [key, reset] of resets) if (reset.userId === user.id) resets.delete(key);
      }
      const token = bug('reset-guessable')
        ? String(randomInt(100_000, 1_000_000))
        : randomBytes(32).toString('hex');
      resets.set(token, { userId: user.id, expiresAt: Date.now() + day / 24 });
      const link = `${publicOrigin(c, 'reset-host')}/reset?token=${token}`;
      mails.push({ to: user.email, text: `Reset: ${link}` });
      ok(c, { message, ...(bug('reset-in-response') ? { debug: token } : {}) });
    },
  },
  'POST /api/reset': {
    access: 'public',
    run: async (c) => {
      const token = text(c.body['token']);
      const password = text(c.body['password']);
      const latest = [...resets.values()].at(-1);
      const reset = resets.get(token) ?? (bug('reset-any-token') && !token ? latest : undefined);
      const user = users.find((candidate) => candidate.id === reset?.userId);
      const expired = reset && reset.expiresAt < Date.now() && !bug('reset-immortal');
      if (!reset || !user || expired) throw new HttpError(400, 'That link is not valid any more.');
      if (!bug('reset-short-password')) assertPassword(password);
      if (!bug('reset-reusable')) resets.delete(token);
      if (bug('reset-keeps-old')) user.previousHash = user.passwordHash;
      user.passwordHash = await hashPassword(preparePassword(password));
      if (!bug('reset-keeps-sessions')) endSessions(user.id);
      ok(c);
    },
  },

  'POST /api/mfa/enroll': {
    access: 'user',
    run: (c) => {
      const secret = encodeBase32(randomBytes(20));
      const backup = new Set(Array.from({ length: 8 }, () => randomBytes(5).toString('hex')));
      signedIn(c).mfa = { secret, active: false, lastStep: -1, failures: 0, backup };
      ok(c, { secret, backupCodes: [...backup] });
    },
  },
  'POST /api/mfa/confirm': {
    access: 'user',
    run: (c) => {
      const { mfa } = signedIn(c);
      const now = stepAt(Date.now(), mfaPeriod);
      const step = [now - 1, now].find((s) => mfa && totpAt(mfa.secret, s) === c.body['code']);
      if (!mfa || step === undefined) throw new HttpError(400, 'That code is not right.');
      Object.assign(mfa, { active: true, lastStep: step });
      ok(c);
    },
  },
  'POST /api/mfa/verify': {
    access: 'public',
    run: (c) => {
      finishMfa(c);
      ok(c);
    },
  },
  'POST /api/mfa/disable': {
    access: 'user',
    run: async (c) => {
      const user = signedIn(c);
      const proven = await matchesPassword(text(c.body['password']), user.passwordHash);
      if (!proven && !bug('mfa-disable-freely')) throw new HttpError(403, 'Enter your password.');
      delete user.mfa;
      ok(c);
    },
  },

  'GET /api/oauth/start': {
    access: 'public',
    run: (c) => {
      const state = randomBytes(24).toString('hex');
      c.response.appendHeader('set-cookie', `oauth_state=${state}; Path=/; HttpOnly; SameSite=Lax`);
      const url = new URL('https://idp.example/authorize');
      url.searchParams.set('client_id', 'demo');
      url.searchParams.set('redirect_uri', `${publicOrigin(c, 'oauth-host')}/api/oauth/callback`);
      if (!bug('oauth-no-state')) url.searchParams.set('state', state);
      redirect(c, url.href);
    },
  },
  'GET /api/oauth/callback': {
    access: 'public',
    run: (c) => {
      if (c.query.has('error')) {
        if (bug('oauth-cancel-crash')) throw new Error('no code');
        return redirect(c, '/login?error=Sign-in+was+cancelled.');
      }
      const state = c.query.get('state');
      const honest = Boolean(state) && state === c.cookies.get('oauth_state');
      if (!honest && !bug('oauth-state-unchecked')) return redirect(c, '/login?error=Try+again.');
      const code = c.query.get('code') ?? '';
      const user = findUser(oauthCodes.get(code) ?? '');
      oauthCodes.delete(code);
      if (!user) return redirect(c, '/login?error=Try+again.');
      startSession(c, user);
      redirect(c, '/dashboard');
    },
  },

  'GET /api/notes': {
    access: bug('public-notes') ? 'public' : 'user',
    run: (c) => {
      const all = bug('list-everything') || bug('public-notes');
      ok(c, { notes: [...notes.values()].filter((n) => all || n.ownerId === c.user?.id) });
    },
  },
  'POST /api/notes': {
    access: 'user',
    run: (c) => {
      const note = { id: randomUUID(), ownerId: signedIn(c).id, text: text(c.body['text']) };
      notes.set(note.id, note);
      send(c, 201, note);
    },
  },
  'GET /api/notes/:id': {
    access: bug('public-notes') ? 'public' : 'user',
    run: (c) => ok(c, { note: ownNote(c, 'idor-read') }),
  },
  'PUT /api/notes/:id': {
    access: 'user',
    run: (c) => {
      ownNote(c, 'idor-write').text = text(c.body['text']);
      ok(c);
    },
  },
  'DELETE /api/notes/:id': {
    access: 'user',
    run: (c) => {
      notes.delete(ownNote(c, 'idor-delete').id);
      ok(c);
    },
  },

  // Test controls. A real app would do this with a database update from the test config.
  'GET /__test/mail': {
    access: 'public',
    run: (c) => {
      const to = normalise(c.query.get('to') ?? '');
      ok(c, { text: mails.findLast((mail) => mail.to === to)?.text ?? '' });
    },
  },
  'POST /__test/expire-session': {
    access: 'user',
    run: (c) => {
      if (c.session) c.session.expiresAt = 0;
      ok(c);
    },
  },
  'POST /__test/expire-reset': {
    access: 'public',
    run: (c) => {
      const reset = resets.get(text(c.body['token']));
      if (reset) reset.expiresAt = 0;
      ok(c);
    },
  },
  'POST /__test/user': {
    access: 'public',
    run: (c) => {
      const user = findUser(text(c.body['email']));
      if (!user) throw new HttpError(404, 'No such user.');
      if (typeof c.body['disabled'] === 'boolean') user.disabled = c.body['disabled'];
      if (c.body['role'] === 'admin' || c.body['role'] === 'user') user.role = c.body['role'];
      ok(c);
    },
  },
  'POST /__test/oauth-code': {
    access: 'public',
    run: (c) => {
      const code = randomBytes(12).toString('hex');
      oauthCodes.set(code, text(c.body['email']));
      ok(c, { code });
    },
  },
};

if (bug('env-served')) {
  routes['GET /.env'] = {
    access: 'public',
    run: (c) => send(c, 200, 'APP_NAME=demo\nAUTH_KEY=hunter2\n', { 'content-type': 'text/plain' }),
  };
}

/** The guard. Every route states who may use it, and nothing runs before this says yes. */
function assertAllowed(context: Context, access: Access) {
  const { request, user, session } = context;
  if (access === 'public') return;
  if (!user) {
    const count = (visits.get(context.ip) ?? 0) + 1;
    visits.set(context.ip, count);
    if (count > visitorLimit) throw new HttpError(429, 'Too many requests. Slow down.');
  }

  const flags = [context.cookies.get('isLoggedIn'), context.cookies.get('loggedIn')];
  const rawPath = (request.url ?? '').split('?')[0];
  const skipped =
    (bug('guard-get-only') && request.method !== 'GET') ||
    (bug('guard-exact-path') && rawPath !== context.path) ||
    (bug('trusts-middleware-header') && header(request, 'x-middleware-subrequest')) ||
    (bug('trusts-role-header') && header(request, 'x-user-role') === 'admin') ||
    (bug('rsc-payload') && header(request, 'rsc')) ||
    (bug('any-bearer') && header(request, 'authorization').startsWith('Bearer')) ||
    (bug('trusts-flag-cookie') && flags.includes('true')) ||
    (bug('cookie-presence') && context.cookies.has('session'));
  if (skipped) return;

  if (!user) throw new HttpError(401, 'Sign in first.');
  if (session?.awaitingCode) throw new HttpError(401, 'Enter your code first.');
  if (access === 'admin' && user.role !== 'admin' && !bug('admin-unchecked')) {
    throw new HttpError(403, 'Admins only.');
  }
}

async function readBody(request: IncomingMessage): Promise<Body> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > 1_000_000) throw new HttpError(413, 'That is too much data.');
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  if (header(request, 'content-type').includes('application/x-www-form-urlencoded')) {
    return Object.fromEntries(new URLSearchParams(raw));
  }
  const parsed: unknown = JSON.parse(raw);
  return typeof parsed === 'object' && parsed !== null ? { ...parsed } : {};
}

/** One spelling per path, so the guard and the router always look at the same thing. */
function canonicalPath(url: string): string {
  const path = decodeURIComponent(url.split(/[?#]/)[0] ?? '');
  const tidy = path.toLowerCase().replace(/\/{2,}/g, '/');
  return tidy.length > 1 ? tidy.replace(/\/$/, '') : tidy;
}

function findRoute(method: string, path: string): Route | undefined {
  const pattern = path.replace(/^(\/api\/notes)\/[^/]+$/, '$1/:id');
  const exact = routes[`${method} ${pattern}`];
  if (exact) return exact;
  // A router that lets any method reach a page is what makes a GET-only guard dangerous.
  return bug('guard-get-only') ? routes[`GET ${pattern}`] : undefined;
}

function sendError(context: Context, error: unknown) {
  const { request } = context;
  const isPage = !context.path.startsWith('/api') && !context.path.startsWith('/__test');
  if (error instanceof HttpError) {
    if (isPage && error.status === 401) {
      return redirect(context, `/login?next=${encodeURIComponent(context.path)}`);
    }
    return send(
      context,
      error.status,
      isPage ? notFoundPage(error.message) : { error: error.message },
    );
  }
  if (bug('stack-traces')) return send(context, 500, { error: (error as Error).stack });
  const badRequest = error instanceof SyntaxError || error instanceof URIError;
  if (!badRequest) console.error(request.method, request.url, error);
  send(context, badRequest ? 400 : 500, {
    error: badRequest ? 'That request makes no sense.' : 'Something went wrong on our side.',
  });
}

const server = createServer(async (request, response) => {
  const cookies = new Map(
    header(request, 'cookie')
      .split(/;\s*/)
      .map((pair): [string, string] => {
        const at = pair.indexOf('=');
        return [pair.slice(0, at), pair.slice(at + 1)];
      }),
  );
  const forwarded = bug('trusts-forwarded-for') ? header(request, 'x-forwarded-for') : '';
  let found = readSession(cookies.get('session'));
  if (!found && bug('default-user')) {
    found = {
      session: { id: '', userId: admin.id, expiresAt: 0, awaitingCode: false },
      user: admin,
    };
  }
  let context: Context = {
    request,
    response,
    path: '/',
    query: new URLSearchParams((request.url ?? '').split('?').slice(1).join('?')),
    cookies,
    // x-demo-ip stands in for a real client address. It exists so tests can play many visitors.
    ip: forwarded || header(request, 'x-demo-ip') || (request.socket.remoteAddress ?? ''),
    body: {},
    session: found?.session,
    user: found?.user,
  };
  if (bug('cors-reflect') && header(request, 'origin')) {
    response.setHeader('access-control-allow-origin', header(request, 'origin'));
    response.setHeader('access-control-allow-credentials', 'true');
  }
  try {
    context = { ...context, path: canonicalPath(request.url ?? '/') };
    context = { ...context, body: await readBody(request) };
    const route = findRoute(request.method ?? 'GET', context.path);
    if (!route) throw new HttpError(404, 'There is nothing here.');
    if (bug('client-side-guard') && context.path === '/dashboard' && !context.user) {
      return send(context, 200, dashboardPage({ bug, name: '' }));
    }
    assertAllowed(context, route.access);
    await route.run(context);
  } catch (error) {
    if (!response.headersSent) sendError(context, error);
  }
});

server.listen(port, () => console.log(`Demo on ${origin}${chosen ? ` with bug "${chosen}"` : ''}`));
