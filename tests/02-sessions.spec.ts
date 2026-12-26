import { createHmac } from 'node:crypto';
import { expect } from '@playwright/test';
import { authCase } from '../src/auth-case.ts';
import { token, untestable, type Kit } from '../src/kit.ts';
import { junkTokens, weakJwtSecrets } from '../src/payloads.ts';

/** Fails with the list of tokens that the server accepted. */
async function expectTokensRefused(kit: Kit, tokens: readonly string[]) {
  const accepted: string[] = [];
  for (const value of tokens) {
    if ((await kit.identity(kit.forged(value))) !== undefined) accepted.push(value);
  }
  expect(accepted, 'the server accepted these tokens').toEqual([]);
}

/** Proves the token works before a case checks that a damaged copy does not. */
async function workingToken(kit: Kit): Promise<string> {
  const user = await kit.newUser();
  const value = await kit.tokenOf(await kit.signIn(user));
  const identity = await kit.identity(kit.forged(value));
  if (identity === undefined) {
    untestable('The session is not carried by this one token, so altered copies prove nothing.');
  }
  return value;
}

authCase('SESS-01', async (kit) => {
  expect(await kit.identity(await kit.client())).toBeUndefined();
});

authCase('SESS-02', async (kit) => {
  const client = await kit.signIn(await kit.newUser());
  const stolen = await kit.credentialsOf(client);
  expect(await kit.identity(stolen)).toBeDefined();
  await kit.feature('logout')(client);
  expect(await kit.identity(stolen), 'the old token still works after logout').toBeUndefined();
});

authCase('SESS-03', async (kit) => {
  const { session, baseURL } = kit.config;
  if (session.kind === 'bearer') return untestable('Bearer tokens cannot be planted as a cookie.');
  const planted = `attacker-${token(16)}`;
  const client = await kit.client();
  await client.context.addCookies([{ name: session.name, value: planted, url: baseURL }]);
  const user = await kit.newUser();
  const attempt = await kit.attempt(user, { client });
  expect(await kit.identity(kit.forged(planted)), 'the planted cookie is signed in').toBe(
    undefined,
  );
  // An app may refuse the login because of the odd cookie. That is safe too.
  if (attempt.signedIn) expect(await kit.tokenOf(client)).not.toBe(planted);
});

authCase('SESS-04', async (kit) => {
  const user = await kit.newUser();
  const tokens: string[] = [];
  for (let login = 0; login < 5; login++) tokens.push(await kit.tokenOf(await kit.signIn(user)));
  expect(new Set(tokens).size, 'every login should get a new token').toBe(tokens.length);
  const shortest = Math.min(...tokens.map((value) => value.length));
  expect(shortest, '128 bits of randomness need at least 22 characters').toBeGreaterThanOrEqual(22);
});

authCase('SESS-05', async (kit) => {
  const value = await workingToken(kit);
  // Stay away from the last base64 digit. It can hold unused bits, so a changed one may decode to the
  // same bytes. Up to two "=" can follow it, and a cookie may spell each of them as "%3D".
  const flipAt = (index: number) =>
    value.slice(0, index) + (value[index] === 'A' ? 'B' : 'A') + value.slice(index + 1);
  await expectTokensRefused(kit, [
    ...junkTokens,
    value.slice(0, Math.floor(value.length / 2)),
    flipAt(2),
    flipAt(Math.floor(value.length / 2)),
    flipAt(value.length - 8),
  ]);
});

authCase('SESS-06', async (kit) => {
  const { session, baseURL } = kit.config;
  if (session.kind === 'bearer') return untestable('This app does not use a session cookie.');
  const { client, reply } = await kit.attempt(await kit.newUser());
  const cookie = (await client.context.cookies(baseURL)).find((c) => c.name === session.name);
  expect(cookie, `a cookie named ${session.name}`).toBeDefined();
  expect(cookie?.httpOnly, 'HttpOnly keeps scripts away from the cookie').toBe(true);
  expect(cookie?.sameSite, 'SameSite should be Lax or Strict').toMatch(/^(Lax|Strict)$/);
  // The cookie jar says Lax even when the server sent no SameSite, so read the header as well.
  const header = reply.headers['set-cookie']
    ?.split('\n')
    .find((line) => line.startsWith(`${session.name}=`));
  if (header) expect(header, 'SameSite should be explicit').toMatch(/;\s*samesite=(lax|strict)/i);
  if (baseURL.startsWith('https:')) expect(cookie?.secure, 'Secure').toBe(true);
});

authCase('SESS-07', async (kit) => {
  const user = await kit.newUser();
  const [laptop, phone] = [await kit.signIn(user), await kit.signIn(user)];
  const next = kit.password();
  await kit.feature('passwordChange')(laptop, { current: user.password, next });
  await kit.signIn({ ...user, password: next });
  expect(await kit.identity(phone), 'the other session survived').toBeUndefined();
});

authCase('SESS-08', async (kit) => {
  const user = await kit.newUser();
  const client = await kit.signIn(user);
  const next = kit.password();
  await kit.feature('passwordChange')(client, { current: kit.password(), next });
  expect((await kit.attempt({ ...user, password: next })).signedIn).toBe(false);
  await kit.signIn(user);
});

authCase('SESS-09', async (kit) => {
  const client = await kit.signIn(await kit.newUser());
  await kit.feature('sessionExpiry').expire(client);
  expect(await kit.identity(client), 'the expired session still works').toBeUndefined();
});

authCase('SESS-10', async (kit) => {
  const user = await kit.newUser();
  const first = await kit.signIn(user);
  await kit.signIn(user);
  const firstStillWorks = (await kit.identity(first)) !== undefined;
  expect(firstStillWorks).toBe(kit.feature('concurrentSessions') === 'allowed');
});

authCase('SESS-11', async (kit) => {
  const user = await kit.newUser();
  await kit.signIn(user);
  await kit.feature('accountDisable')(await kit.client(), user);
  expect((await kit.attempt(user)).signedIn).toBe(false);
});

authCase('SESS-12', async (kit) => {
  const user = await kit.newUser();
  const client = await kit.signIn(user);
  await kit.feature('accountDisable')(await kit.client(), user);
  expect(await kit.identity(client), 'the open session survived').toBeUndefined();
});

authCase('SESS-13', async (kit) => {
  const client = await kit.signIn(await kit.newUser());
  const headers = await kit.credentialsOf(client);
  const cacheable: string[] = [];
  for (const path of [kit.config.whoamiPath, ...kit.config.protectedRoutes.map((r) => r.path)]) {
    const reply = await kit.raw(path, { headers });
    const policy = reply.headers['cache-control'] ?? '(no Cache-Control header)';
    const safe = /no-store|private/.test(policy) && !/public|s-maxage/.test(policy);
    if (!safe) cacheable.push(`${path}: ${policy}`);
  }
  expect(cacheable, 'send Cache-Control: private, no-store').toEqual([]);
});

authCase('SESS-14', async (kit) => {
  const { session, baseURL } = kit.config;
  if (session.kind === 'bearer') return untestable('This app does not use a session cookie.');
  const user = await kit.newUser();
  const expiry = async (remember: boolean) => {
    const client = await kit.client();
    await kit.feature('rememberMe')(client, user, remember);
    const cookie = (await client.context.cookies(baseURL)).find((c) => c.name === session.name);
    if (!cookie) throw new Error(`No ${session.name} cookie when remember is ${remember}.`);
    // Playwright reports -1 for a cookie that ends with the browser session.
    return cookie.expires === -1 ? 0 : cookie.expires;
  };
  const [remembered, notRemembered] = [await expiry(true), await expiry(false)];
  const day = 24 * 60 * 60;
  expect(remembered, 'a remembered login should last over a day').toBeGreaterThan(
    Date.now() / 1000 + day,
  );
  expect(remembered - notRemembered, 'and longer than a normal one').toBeGreaterThan(day / 2);
});

type Jwt = { header: Record<string, unknown>; payload: Record<string, unknown>; parts: string[] };

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

async function workingJwt(kit: Kit): Promise<Jwt> {
  const value = await workingToken(kit);
  const parts = value.split('.');
  if (parts.length !== 3) throw new Error('The session token is not a JWT. Turn features.jwt off.');
  const decode = (part = '') => JSON.parse(Buffer.from(part, 'base64url').toString());
  return { header: decode(parts[0]), payload: decode(parts[1]), parts };
}

authCase('JWT-01', async (kit) => {
  const { header, parts } = await workingJwt(kit);
  await expectTokensRefused(
    kit,
    ['none', 'None', 'NONE', 'nOnE'].flatMap((alg) => {
      const unsigned = `${encode({ ...header, alg })}.${parts[1]}`;
      return [`${unsigned}.`, `${unsigned}.${parts[2]}`];
    }),
  );
});

authCase('JWT-02', async (kit) => {
  const { payload, parts } = await workingJwt(kit);
  const changed = encode({ ...payload, gauntlet: true });
  await expectTokensRefused(kit, [
    `${parts[0]}.${changed}.${parts[2]}`,
    `${parts[0]}.${changed}.`,
    `${parts[0]}.${parts[1]}.`,
    `${parts[0]}.${parts[1]}`,
  ]);
});

authCase('JWT-03', async (kit) => {
  const { header, parts } = await workingJwt(kit);
  const algorithm = /^HS(256|384|512)$/.exec(String(header['alg']))?.[1];
  if (!algorithm) return untestable(`${header['alg']} tokens are not signed with a shared secret.`);
  const secret = weakJwtSecrets.find(
    (candidate) =>
      createHmac(`sha${algorithm}`, candidate)
        .update(`${parts[0]}.${parts[1]}`)
        .digest('base64url') === parts[2],
  );
  expect(secret, 'anyone can sign tokens with this secret').toBeUndefined();
});

authCase('JWT-04', async (kit) => {
  const { payload } = await workingJwt(kit);
  const keys = JSON.stringify(payload).match(/"[^"]*(passw|pwd|hash|salt|secret)[^"]*"\s*:/gi);
  expect(keys, 'anyone can read a JWT, so these fields are public').toBeNull();
});

authCase('JWT-05', async (kit) => {
  const { payload } = await workingJwt(kit);
  expect(payload['exp'], 'exp').toEqual(expect.any(Number));
  const days = (Number(payload['exp']) - Date.now() / 1000) / 86_400;
  expect(days, 'days until the token expires').toBeLessThanOrEqual(90);
});
