import { expect } from '@playwright/test';
import { authCase } from '../src/auth-case.ts';
import type { User } from '../src/config.ts';
import type { Kit } from '../src/kit.ts';

// This file runs last on purpose. It is the one that gets IP addresses blocked.

async function loginTogether(kit: Kit) {
  const { concurrentLogins } = kit.feature('performance');
  const users: User[] = [];
  for (let count = 0; count < concurrentLogins; count++) users.push(await kit.newUser());
  const clients = await Promise.all(users.map(() => kit.client()));
  return Promise.all(
    users.map(async (user, index) => {
      const client = clients[index] ?? (await kit.client());
      const start = performance.now();
      await kit.config.login(client, user);
      return { user, client, ms: performance.now() - start };
    }),
  );
}

authCase('LOAD-01', async (kit) => {
  const { p95Ms } = kit.feature('performance');
  const times = (await loginTogether(kit)).map(({ ms }) => ms).sort((a, b) => a - b);
  const p95 = times[Math.ceil(times.length * 0.95) - 1];
  expect(p95, `p95 in ms over ${times.length} simultaneous logins`).toBeLessThanOrEqual(p95Ms);
});

authCase('LOAD-02', async (kit) => {
  if (kit.config.session.kind === 'bearer') {
    const users = [await kit.newUser(), await kit.newUser(), await kit.newUser()];
    const attempts = await Promise.all(users.map((user) => kit.attempt(user)));
    const identities = await Promise.all(attempts.map(({ client }) => kit.identity(client)));
    return expect(identities).toEqual(users.map(({ email }) => email));
  }
  const results = await loginTogether(kit);
  const mixedUp: string[] = [];
  for (const { user, client } of results) {
    const identity = await kit.identity(client);
    if (identity !== user.email) mixedUp.push(`${user.email} became ${identity ?? 'nobody'}`);
  }
  expect(mixedUp, 'users who got the wrong session').toEqual([]);
});

/** Wrong passwords for one email, each from its own IP address. */
async function failLogins(kit: Kit, email: string, times: number) {
  for (let count = 0; count < times; count++) {
    await kit.attempt({ email, password: kit.password() }, { mayThrottle: true });
  }
}

authCase('RATE-01', async (kit) => {
  const user = await kit.newUser();
  await kit.signIn(user);
  await failLogins(kit, user.email, kit.feature('accountLockout').maxAttempts);
  const { signedIn } = await kit.attempt(user, { mayThrottle: true });
  expect(signedIn, 'the account still accepts logins').toBe(false);
});

authCase('RATE-02', async (kit) => {
  const { maxAttempts } = kit.feature('accountLockout');
  const answerAfterLockout = async (email: string) => {
    await failLogins(kit, email, maxAttempts);
    const { reply } = await kit.attempt({ email, password: 'x' }, { mayThrottle: true });
    return { status: reply.status, body: reply.body.replaceAll(email, '<email>') };
  };
  const real = await answerAfterLockout((await kit.newUser()).email);
  expect(await answerAfterLockout(kit.unusedEmail())).toEqual(real);
});

authCase('RATE-03', async (kit) => {
  const { maxAttempts } = kit.feature('accountLockout');
  const user = await kit.newUser();
  await failLogins(kit, user.email, maxAttempts - 1);
  await kit.signIn(user, { mayThrottle: true });
  await failLogins(kit, user.email, maxAttempts - 1);
  await kit.signIn(user, { mayThrottle: true });
});

/** Guesses for many accounts from one IP, then checks that even a real login is refused. */
async function expectSprayBlocked(kit: Kit, disguise: (attempt: number) => Record<string, string>) {
  const { maxAttempts } = kit.feature('ipRateLimit');
  const user = await kit.newUser();
  const ip = kit.randomIp();
  for (let count = 0; count < maxAttempts; count++) {
    await kit.attempt(kit.draftUser(), { ip, headers: disguise(count), mayThrottle: true });
  }
  const last = await kit.attempt(user, { ip, headers: disguise(maxAttempts), mayThrottle: true });
  expect(last.signedIn, `${maxAttempts} failures from one IP were not enough`).toBe(false);
}

authCase('RATE-04', (kit) => expectSprayBlocked(kit, () => ({})));

authCase('RATE-05', (kit) =>
  expectSprayBlocked(kit, (attempt) => ({
    'x-forwarded-for': `203.0.113.${attempt % 250}`,
    'x-real-ip': `203.0.113.${attempt % 250}`,
    'x-client-ip': `203.0.113.${attempt % 250}`,
    'cf-connecting-ip': `203.0.113.${attempt % 250}`,
    'true-client-ip': `203.0.113.${attempt % 250}`,
  })),
);
