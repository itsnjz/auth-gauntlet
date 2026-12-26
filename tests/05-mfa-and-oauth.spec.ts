import { expect } from '@playwright/test';
import { authCase } from '../src/auth-case.ts';
import { Authenticator } from '../src/authenticator.ts';
import type { Client, User } from '../src/config.ts';
import { toReply } from '../src/http.ts';
import { token, type Kit } from '../src/kit.ts';
import { evilHost } from '../src/payloads.ts';

// A 30 second period means waiting for fresh codes, so these cases need more time than the rest.
const setup = async (kit: Kit) => {
  const mfa = kit.feature('mfa');
  const authenticator = new Authenticator(mfa.periodSeconds ?? 30);
  const user = await kit.newUser();
  const { secret, backupCodes } = await mfa.enroll(await kit.signIn(user), user, authenticator);

  /** Password accepted, code not entered yet. */
  const halfway = async (account: User = user): Promise<Client> => {
    const { client, signedIn } = await kit.attempt(account);
    expect(signedIn, 'the password alone signed the user in').toBe(false);
    return client;
  };
  /** For bearer apps the code reply carries the real token, so pick it up from there. */
  const finish = async (
    client: Client,
    submit: 'submitCode' | 'submitBackupCode',
    code: string,
    { mayThrottle = false } = {},
  ) => {
    const result = await mfa[submit](client, code);
    return kit.identity(await kit.asSession(client, await toReply(result)), { mayThrottle });
  };
  return { mfa, authenticator, user, secret, backupCodes, halfway, finish };
};

authCase('MFA-01', async (kit) => {
  const { authenticator, user, secret, halfway, finish } = await setup(kit);
  const code = await authenticator.code(secret);
  expect(await finish(await halfway(), 'submitCode', code)).toBe(user.email);
});

authCase('MFA-02', async (kit) => {
  const { user, halfway } = await setup(kit);
  const headers = await kit.credentialsOf(await halfway());
  for (const route of kit.config.protectedRoutes) {
    const reply = await kit.raw(route.path, { headers });
    expect(reply.body, `${route.path} opened without a code`).not.toContain(
      kit.marker(route, user),
    );
  }
});

authCase('MFA-03', async (kit) => {
  const { authenticator, secret, halfway, finish } = await setup(kit);
  const accepted: string[] = [];
  for (const code of [authenticator.wrongCode(secret), '', ' ', 'null', 'undefined', '0']) {
    if (await finish(await halfway(), 'submitCode', code)) accepted.push(JSON.stringify(code));
  }
  expect(accepted, 'these codes were accepted').toEqual([]);
});

authCase('MFA-04', async (kit) => {
  const { authenticator, user, secret, halfway, finish } = await setup(kit);
  const code = await authenticator.code(secret);
  expect(await finish(await halfway(), 'submitCode', code)).toBe(user.email);
  expect(await finish(await halfway(), 'submitCode', code), 'the code worked twice').toBe(
    undefined,
  );
});

authCase('MFA-05', async (kit) => {
  const { authenticator, secret, halfway, finish } = await setup(kit);
  const code = authenticator.oldCode(secret, 20);
  expect(await finish(await halfway(), 'submitCode', code)).toBeUndefined();
});

authCase('MFA-06', async (kit) => {
  const { mfa, authenticator, user, secret, finish } = await setup(kit);
  // An attacker can log in again to get a fresh code prompt, so the limit must survive that.
  for (let guess = 0; guess < mfa.maxAttempts; guess++) {
    const { client } = await kit.attempt(user, { mayThrottle: true });
    await finish(client, 'submitCode', authenticator.wrongCode(secret), { mayThrottle: true });
  }
  const { client } = await kit.attempt(user, { mayThrottle: true });
  const code = await authenticator.code(secret);
  const identity = await finish(client, 'submitCode', code, { mayThrottle: true });
  expect(identity, 'guessing was never blocked').toBeUndefined();
});

authCase('MFA-07', async (kit) => {
  const { user, backupCodes, halfway, finish } = await setup(kit);
  const [code] = backupCodes;
  if (!code) throw new Error('mfa.enroll returned no backup codes. Return them or waive MFA-07.');
  expect(await finish(await halfway(), 'submitBackupCode', code)).toBe(user.email);
  expect(await finish(await halfway(), 'submitBackupCode', code), 'it worked twice').toBe(
    undefined,
  );
});

authCase('MFA-08', async (kit) => {
  const { mfa, authenticator, secret, halfway } = await setup(kit);
  const client = await halfway();
  await mfa.submitCode(client, await authenticator.code(secret));
  expect(await kit.identity(client), 'the session should be complete').toBeDefined();
  await mfa.disableWithoutProof(client);
  await halfway();
});

/** The provider URL and the state value inside it. */
async function startOAuth(kit: Kit, client: Client) {
  const url = new URL(await kit.feature('oauth').start(client));
  return { url, state: url.searchParams.get('state') };
}

async function callback(kit: Kit, client: Client, parameters: Record<string, string>) {
  const { callbackPath } = kit.feature('oauth');
  const reply = await client.http.get(`${callbackPath}?${new URLSearchParams(parameters)}`, {
    maxRedirects: 0,
  });
  expect(reply.status(), 'the callback caused a server error').toBeLessThan(500);
  return kit.identity(client);
}

authCase('OAUTH-01', async (kit) => {
  const states = new Set<string>();
  for (let start = 0; start < 3; start++) {
    const { state } = await startOAuth(kit, await kit.client());
    expect(state, 'state in the provider URL').toMatch(/^.{16,}$/);
    states.add(state ?? '');
  }
  expect(states.size, 'different state values').toBe(3);
});

authCase('OAUTH-02', async (kit) => {
  const { issueCode } = kit.feature('oauth');
  if (!issueCode) throw new Error('Configure oauth.issueCode, or waive OAUTH-02 with a reason.');

  const honest = await kit.client();
  const started = await startOAuth(kit, honest);
  const issued = await issueCode(honest);
  expect(
    await callback(kit, honest, { code: issued.code, state: started.state ?? '' }),
    'an honest sign-in should work',
  ).toBe(issued.email);

  for (const state of ['', token(32), started.state ?? '']) {
    const victim = await kit.client();
    await startOAuth(kit, victim);
    const { code } = await issueCode(victim);
    expect(
      await callback(kit, victim, { code, ...(state ? { state } : {}) }),
      `signed in with ${state ? 'a foreign state' : 'no state'}`,
    ).toBeUndefined();
  }
});

authCase('OAUTH-03', async (kit) => {
  const client = await kit.client();
  const { state } = await startOAuth(kit, client);
  const identity = await callback(kit, client, { error: 'access_denied', state: state ?? '' });
  expect(identity).toBeUndefined();
});

authCase('OAUTH-04', async (kit) => {
  const poisoned: string[] = [];
  for (const headers of [
    { 'x-forwarded-host': evilHost },
    { 'x-forwarded-host': evilHost, 'x-forwarded-proto': 'https' },
    { host: evilHost },
  ] as Record<string, string>[]) {
    const { url } = await startOAuth(kit, await kit.client({ headers }));
    const target = url.searchParams.get('redirect_uri') ?? '';
    if (target.includes(evilHost)) poisoned.push(`${JSON.stringify(headers)} -> ${target}`);
  }
  expect(poisoned, 'these headers changed where the provider sends the code').toEqual([]);
});
