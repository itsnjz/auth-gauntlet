import { expect } from '@playwright/test';
import { authCase } from '../src/auth-case.ts';
import type { User } from '../src/config.ts';
import { isSuccess } from '../src/http.ts';
import { token, untestable, type Attempt, type Kit } from '../src/kit.ts';
import {
  internalsPattern,
  jwtPattern,
  serverSecretPatterns,
  sqlInjections,
} from '../src/payloads.ts';

type LooseCredentials = { email: unknown; password: unknown };

/**
 * A new account for every value, so that the app's own lockout cannot refuse the login first and
 * make the case look like a pass.
 */
async function onFreshAccounts<T>(
  kit: Kit,
  values: readonly T[],
  credentials: (value: T, user: User) => LooseCredentials,
): Promise<LooseCredentials[]> {
  const attempts: LooseCredentials[] = [];
  for (const value of values) attempts.push(credentials(value, await kit.newUser()));
  return attempts;
}

/** Tries each set of credentials and expects a clean refusal every time. */
async function expectAllRefused(kit: Kit, attempts: readonly LooseCredentials[]) {
  const accepted: string[] = [];
  const crashed: string[] = [];
  for (const credentials of attempts) {
    const label = JSON.stringify(credentials)?.slice(0, 160);
    const { signedIn, reply } = await kit.attempt(credentials);
    if (signedIn) accepted.push(label);
    if (reply.status >= 500 || internalsPattern.test(reply.body)) {
      crashed.push(`${label} -> ${reply.status} ${reply.body.slice(0, 120)}`);
    }
  }
  expect(accepted, 'these credentials signed someone in').toEqual([]);
  expect(crashed, 'these credentials caused a server error').toEqual([]);
}

authCase('LOGIN-01', async (kit) => {
  const user = await kit.newUser();
  await kit.signIn(user);
});

authCase('LOGIN-02', async (kit) => {
  const user = await kit.newUser();
  await kit.signIn(user);
  await expectAllRefused(kit, [{ ...user, password: kit.password() }]);
});

authCase('LOGIN-03', async (kit) => {
  await expectAllRefused(kit, [kit.draftUser()]);
});

authCase('LOGIN-04', async (kit) => {
  const [alice, bob] = [await kit.newUser(), await kit.newUser()];
  await kit.signIn(alice);
  await expectAllRefused(kit, [{ email: bob.email, password: alice.password }]);
});

authCase('LOGIN-05', async (kit) => {
  const { password } = await kit.newUser();
  await expectAllRefused(kit, [
    ...(await onFreshAccounts(kit, ['', '   ', null, undefined], (blank, { email }) => ({
      email,
      password: blank,
    }))),
    { email: '', password },
    { email: null, password },
    { email: undefined, password },
    { email: '', password: '' },
  ]);
});

authCase('LOGIN-06', async (kit) => {
  await kit.signIn(await kit.newUser());
  const flipCase = (text: string) =>
    text.replace(/[a-z]/gi, (c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase()));
  const nearMisses: ((password: string) => string)[] = [
    flipCase,
    (password) => password.toLowerCase(),
    (password) => password.slice(0, -1),
    (password) => `${password}x`,
    (password) => `${password} `,
  ];
  await expectAllRefused(
    kit,
    await onFreshAccounts(kit, nearMisses, (change, { email, password }) => ({
      email,
      password: change(password),
    })),
  );
});

authCase('LOGIN-07', async (kit) => {
  const user = await kit.newUser();
  await kit.signIn({ ...user, email: user.email.toUpperCase() });
});

authCase('LOGIN-08', async (kit) => {
  const values = [{ $ne: null }, { $gt: '' }, { length: 20 }, {}, [], [''], true, 1, 0];
  const results: Attempt[] = [];
  const accepted: string[] = [];
  const attempts = await onFreshAccounts(kit, values, (password, { email }) => ({
    email,
    password,
  }));
  for (const { email, password } of attempts) {
    try {
      const attempt = await kit.attempt({ email, password });
      results.push(attempt);
      if (attempt.signedIn) accepted.push(JSON.stringify(password));
    } catch (error) {
      // A login action that sends a form or types into a page cannot send an object at all.
      if (!(error instanceof TypeError)) throw error;
    }
  }
  if (results.length === 0) untestable('The configured login action can only send text.');
  expect(accepted, 'these values worked as a password').toEqual([]);
  expect(results.map(({ reply }) => reply.status).filter((status) => status >= 500)).toEqual([]);
});

authCase('LOGIN-09', async (kit) => {
  const inPassword = await onFreshAccounts(kit, sqlInjections, (payload, { email }) => ({
    email,
    password: payload,
  }));
  const inEmail = await onFreshAccounts(kit, sqlInjections, (payload, { email }) => ({
    email: `${email}${payload}`,
    password: 'x',
  }));
  const inBoth = sqlInjections.map((payload) => ({ email: payload, password: payload }));
  await expectAllRefused(kit, [...inPassword, ...inEmail, ...inBoth]);
});

authCase('LOGIN-10', async (kit) => {
  const { email } = await kit.newUser();
  const long = 'a'.repeat(100_000);
  await expectAllRefused(kit, [
    { email, password: long },
    { email: `${long}@example.com`, password: 'x' },
  ]);
});

authCase('LOGIN-11', async (kit) => {
  const user = await kit.newUser({ password: `Gx9! é ü 你好 🔑 <b>&"'\\%${token(3)}` });
  await kit.signIn(user);
  await expectAllRefused(kit, [
    { email: user.email, password: user.password.replace('你好', '再见') },
  ]);
});

authCase('LEAK-01', async (kit) => {
  const user = await kit.newUser();
  const { client, reply, signedIn } = await kit.attempt(user);
  expect(signedIn).toBe(true);
  const headers = await kit.credentialsOf(client);
  const bodies: [string, string][] = [['login reply', reply.body]];
  for (const path of [kit.config.whoamiPath, ...kit.config.protectedRoutes.map((r) => r.path)]) {
    bodies.push([path, (await kit.raw(path, { headers })).body]);
  }
  const hash =
    /\$2[aby]\$\d\d\$|\$argon2|\$scrypt\$|pbkdf2|"(password|passwd|pwd|pass)_?(hash|digest|salt)?"\s*:\s*"[^"]/i;
  const leaks = bodies.filter(([, body]) => body.includes(user.password) || hash.test(body));
  expect(leaks, 'these responses contain a password or a hash').toEqual([]);
});

authCase('LEAK-02', async (kit) => {
  const json = { 'content-type': 'application/json' };
  const { whoamiPath, protectedRoutes } = kit.config;
  const paths = [whoamiPath, ...protectedRoutes.map((route) => route.path)];
  const requests = [
    ...paths.map((path) => ({ path, method: 'POST', headers: json, body: '{"broken":' })),
    ...paths.map((path) => ({ path: `${path}?x=%E0%A4%A`, method: 'GET', headers: json })),
    { path: '/%E0%A4%A', method: 'GET', headers: {} },
    { path: `/gauntlet-${token()}`, method: 'GET', headers: {} },
  ];
  const leaks: string[] = [];
  for (const { path, ...request } of requests) {
    const { status, body } = await kit.raw(path, request);
    // Development servers print stack traces in HTML error pages on purpose. JSON never should.
    const match = internalsPattern.exec(body);
    if (match) leaks.push(`${request.method} ${path} -> ${status} ${match[0].trim()}`);
  }
  expect(leaks, 'these replies show server internals. Is this a production build?').toEqual([]);
});

authCase('LEAK-03', async (kit) => {
  const page = await (await kit.client()).page();
  const sources: Promise<[string, string]>[] = [];
  page.on('response', (response) => {
    if (!['document', 'script', 'fetch', 'xhr'].includes(response.request().resourceType())) return;
    sources.push(
      response.text().then(
        (text): [string, string] => [response.url(), text],
        (): [string, string] => [response.url(), ''],
      ),
    );
  });
  await page.goto(kit.feature('loginForm').path, { waitUntil: 'networkidle' });
  const found: string[] = [];
  for (const [url, text] of await Promise.all(sources)) {
    for (const [name, pattern] of Object.entries(serverSecretPatterns)) {
      if (pattern.test(text)) found.push(`${name} in ${url}`);
    }
    for (const [jwt] of text.matchAll(jwtPattern)) {
      const payload = Buffer.from(jwt.split('.')[1] ?? '', 'base64url').toString();
      if (payload.includes('service_role')) found.push(`Supabase service_role key in ${url}`);
    }
  }
  expect(sources.length).toBeGreaterThan(0);
  expect(found, 'server secrets reached the browser').toEqual([]);
});

authCase('LEAK-04', async (kit) => {
  const files: Record<string, RegExp> = {
    '/.env': /^\s*[A-Z][A-Z0-9_]+\s*=/m,
    '/.env.local': /^\s*[A-Z][A-Z0-9_]+\s*=/m,
    '/.env.production': /^\s*[A-Z][A-Z0-9_]+\s*=/m,
    '/.git/config': /\[core\]/,
    '/.git/HEAD': /^ref: refs\//,
  };
  const served: string[] = [];
  for (const [path, contents] of Object.entries(files)) {
    const reply = await kit.raw(path);
    if (isSuccess(reply) && contents.test(reply.body)) served.push(path);
  }
  expect(served, 'these files are public').toEqual([]);
});

const withoutNoise = (body: string, email: string) =>
  body
    .replaceAll(email, '<email>')
    .replaceAll(encodeURIComponent(email), '<email>')
    .replace(/[\w-]{20,}/g, '<token>');

authCase('ENUM-01', async (kit) => {
  const user = await kit.newUser();
  const stranger = kit.draftUser();
  const known = (await kit.attempt({ ...user, password: kit.password() })).reply;
  const unknown = (await kit.attempt(stranger)).reply;
  expect(
    { status: unknown.status, body: withoutNoise(unknown.body, stranger.email) },
    'a wrong password and an unknown email should get the same answer',
  ).toEqual({ status: known.status, body: withoutNoise(known.body, user.email) });
});

authCase('ENUM-02', async (kit) => {
  const measure = async (credentials: LooseCredentials) => {
    const client = await kit.client();
    const start = performance.now();
    await kit.attempt(credentials, { client });
    return performance.now() - start;
  };
  const median = (numbers: number[]) =>
    numbers.toSorted((a, b) => a - b)[Math.floor(numbers.length / 2)] ?? 0;

  await measure(kit.draftUser());
  const known: number[] = [];
  const unknown: number[] = [];
  for (let round = 0; round < 7; round++) {
    // A new account each round keeps account lockout out of the measurement.
    const user = await kit.newUser();
    known.push(await measure({ ...user, password: kit.password() }));
    unknown.push(await measure(kit.draftUser()));
  }
  const gap = median(known) - median(unknown);
  expect(
    gap > 15 && median(unknown) < median(known) / 2,
    `a wrong password took ${median(known).toFixed(0)} ms, an unknown email ` +
      `${median(unknown).toFixed(0)} ms. Hash a dummy password when there is no account.`,
  ).toBe(false);
});
