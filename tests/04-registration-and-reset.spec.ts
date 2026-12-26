import { expect } from '@playwright/test';
import { authCase } from '../src/auth-case.ts';
import type { Reply, User } from '../src/config.ts';
import { isSuccess, toReply } from '../src/http.ts';
import { token, untestable, type Kit } from '../src/kit.ts';
import { evilHost } from '../src/payloads.ts';

/** Registers and activates. Activation may fail when the registration was refused. */
async function register(kit: Kit, user: User): Promise<Reply> {
  const { submit, activate } = kit.feature('registration');
  const client = await kit.client();
  const reply = await toReply(await submit(client, user, {}));
  if (reply.status === 429) {
    throw new Error('The app rate-limited the suite. Set `clientHeaders` in your config.');
  }
  await activate?.(client, user).catch(() => undefined);
  return reply;
}

async function expectNoAccount(kit: Kit, user: User): Promise<void> {
  const reply = await register(kit, user);
  expect(reply.status, 'a refusal should not be a server error').toBeLessThan(500);
  const { signedIn } = await kit.attempt(user);
  expect(signedIn, `${JSON.stringify(user)} should not have been registered`).toBe(false);
}

authCase('REG-01', async (kit) => {
  const user = kit.draftUser();
  await register(kit, user);
  await kit.signIn(user);
});

authCase('REG-02', async (kit) => {
  const original = await kit.newUser();
  const impostor = { ...original, password: kit.password() };
  await register(kit, impostor);
  await kit.signIn(original);
  expect((await kit.attempt(impostor)).signedIn, 'the impostor got in').toBe(false);
});

authCase('REG-03', async (kit) => {
  const original = await kit.newUser();
  const shouting = {
    ...original,
    email: original.email.toUpperCase(),
    password: kit.password(),
  };
  await register(kit, shouting);
  await kit.signIn(original);
  expect((await kit.attempt(shouting)).signedIn, 'there are two accounts now').toBe(false);
});

authCase('REG-04', async (kit) => {
  const { min } = kit.config.passwordPolicy;
  await expectNoAccount(kit, kit.draftUser({ password: kit.password(min - 1) }));
});

authCase('REG-05', async (kit) => {
  const user = kit.draftUser({ password: kit.password(kit.config.passwordPolicy.min) });
  await register(kit, user);
  await kit.signIn(user);
});

authCase('REG-06', async (kit) => {
  const user = kit.draftUser({ password: kit.password(kit.config.passwordPolicy.max) });
  await register(kit, user);
  await kit.signIn(user);
  // bcrypt ignores everything after 72 bytes, so check that the last character matters.
  const last = user.password.endsWith('a') ? 'b' : 'a';
  const nearly = { ...user, password: user.password.slice(0, -1) + last };
  expect((await kit.attempt(nearly)).signedIn, 'the last character is ignored').toBe(false);
});

authCase('REG-07', async (kit) => {
  const { max } = kit.config.passwordPolicy;
  await expectNoAccount(kit, kit.draftUser({ password: kit.password(max + 1) }));
});

authCase('REG-08', async (kit) => {
  const { min, max } = kit.config.passwordPolicy;
  const common = [
    'password',
    '12345678',
    'password1',
    'password123',
    '1234567890',
    'qwertyuiop',
    'password1234',
    '123456789012',
    'qwertyuiop123',
    'passwordpassword',
  ].filter((password) => password.length >= min && password.length <= max);
  if (common.length === 0) return untestable('Every well-known password is already too short.');
  for (const password of common) await expectNoAccount(kit, kit.draftUser({ password }));
});

authCase('REG-09', async (kit) => {
  const id = token();
  const malformed = ['plain', '@example.com', `${id}@`, `${id} @example.com`, `${id}@@example.com`];
  const accepted: string[] = [];
  for (const email of malformed) {
    const reply = await register(kit, kit.draftUser({ email }));
    expect(reply.status, `${email} caused a server error`).toBeLessThan(500);
    if (isSuccess(reply)) accepted.push(email);
  }
  expect(accepted, 'these addresses were accepted').toEqual([]);
});

authCase('REG-10', async (kit) => {
  const accepted: string[] = [];
  for (const field of ['email', 'password', 'name'] as const) {
    const reply = await register(kit, kit.draftUser({ [field]: '' }));
    expect(reply.status, `a blank ${field} caused a server error`).toBeLessThan(500);
    // Plenty of apps make the name optional. A blank email or password is never fine.
    if (isSuccess(reply) && field !== 'name') accepted.push(field);
  }
  expect(accepted, 'these fields were accepted blank').toEqual([]);
});

authCase('REG-11', async (kit) => {
  // Some apps answer "check your inbox" either way, so learn what a refusal looks like first.
  const taken = await register(kit, { ...(await kit.newUser()), password: kit.password() });
  const email = kit.unusedEmail();
  const rivals = Array.from({ length: 6 }, () => kit.draftUser({ email }));
  const replies = await Promise.all(rivals.map((rival) => register(kit, rival)));
  if (!isSuccess(taken)) {
    expect(replies.filter(isSuccess).length, 'successful sign-ups for one email').toBe(1);
  }
  let working = 0;
  for (const rival of rivals) if ((await kit.attempt(rival)).signedIn) working++;
  expect(working, 'passwords that work for one email').toBe(1);
});

authCase('MAIL-01', async (kit) => {
  const { readMail, extractToken, confirm } = kit.feature('emailVerification');
  const user = kit.draftUser();
  const client = await kit.client();
  await kit.feature('registration').submit(client, user, {});
  expect(await kit.identity(client), 'registering signed the user in').toBeUndefined();
  expect((await kit.attempt(user)).signedIn, 'signed in before verifying').toBe(false);
  await confirm(client, extractToken(await readMail(client, user.email)));
  await kit.signIn(user);
});

authCase('MAIL-02', async (kit) => {
  const { readMail, extractToken, confirm } = kit.feature('emailVerification');
  const user = kit.draftUser();
  const client = await kit.client();
  await kit.feature('registration').submit(client, user, {});
  const real = extractToken(await readMail(client, user.email));
  for (const forged of ['', 'null', 'undefined', '0', token(32), `${real.slice(0, -4)}AAAA`]) {
    await confirm(client, forged);
  }
  expect((await kit.attempt(user)).signedIn, 'a made-up token verified the email').toBe(false);
});

/** Requests a reset and returns the token from the mail. */
async function requestReset(kit: Kit, email: string) {
  const reset = kit.feature('passwordReset');
  const client = await kit.client();
  const reply = await toReply(await reset.request(client, email));
  const mail = await reset.readMail(client, email);
  const value = reset.extractToken(mail);
  if (!value) throw new Error(`No reset token in the mail to ${email}: ${mail.slice(0, 200)}`);
  return { reply, mail, token: value };
}

async function submitReset(kit: Kit, value: string, password: string) {
  const reset = kit.feature('passwordReset');
  return toReply(await reset.submit(await kit.client(), { token: value, password }));
}

authCase('RESET-01', async (kit) => {
  const user = await kit.newUser();
  const password = kit.password();
  await submitReset(kit, (await requestReset(kit, user.email)).token, password);
  await kit.signIn({ ...user, password });
  expect((await kit.attempt(user)).signedIn, 'the old password still works').toBe(false);
});

authCase('RESET-02', async (kit) => {
  const user = await kit.newUser();
  const reset = await requestReset(kit, user.email);
  const [first, second] = [kit.password(), kit.password()];
  await submitReset(kit, reset.token, first);
  await submitReset(kit, reset.token, second);
  await kit.signIn({ ...user, password: first });
  expect((await kit.attempt({ ...user, password: second })).signedIn).toBe(false);
});

authCase('RESET-03', async (kit) => {
  const user = await kit.newUser();
  // With a real request open, a lookup by blank token could match this account.
  const real = (await requestReset(kit, user.email)).token;
  const password = kit.password();
  const altered = `${real.slice(0, -4)}${real.endsWith('AAAA') ? 'BBBB' : 'AAAA'}`;
  for (const forged of ['', 'null', 'undefined', '0', user.email, token(32), altered]) {
    await submitReset(kit, forged, password);
  }
  expect((await kit.attempt({ ...user, password })).signedIn).toBe(false);
  await kit.signIn(user);
});

authCase('RESET-04', async (kit) => {
  const { expireToken } = kit.feature('passwordReset');
  if (!expireToken) {
    throw new Error('Configure passwordReset.expireToken, or waive RESET-04 with a reason.');
  }
  const user = await kit.newUser();
  const reset = await requestReset(kit, user.email);
  await expireToken(await kit.client(), reset.token);
  const password = kit.password();
  await submitReset(kit, reset.token, password);
  expect((await kit.attempt({ ...user, password })).signedIn).toBe(false);
});

authCase('RESET-05', async (kit) => {
  const user = await kit.newUser();
  const older = await requestReset(kit, user.email);
  const newer = await requestReset(kit, user.email);
  expect(newer.token, 'the second mail should hold a new token').not.toBe(older.token);
  const password = kit.password();
  await submitReset(kit, older.token, password);
  expect((await kit.attempt({ ...user, password })).signedIn).toBe(false);
});

authCase('RESET-06', async (kit) => {
  const user = await kit.newUser();
  const intruder = await kit.signIn(user);
  const password = kit.password();
  await submitReset(kit, (await requestReset(kit, user.email)).token, password);
  await kit.signIn({ ...user, password });
  expect(await kit.identity(intruder), 'the old session survived the reset').toBeUndefined();
});

authCase('RESET-07', async (kit) => {
  const reset = kit.feature('passwordReset');
  const poisoned: string[] = [];
  for (const headers of [
    { 'x-forwarded-host': evilHost },
    { 'x-forwarded-host': evilHost, 'x-forwarded-proto': 'https' },
    { forwarded: `host=${evilHost}` },
    { 'x-host': evilHost },
    { host: evilHost },
    { origin: `https://${evilHost}` },
  ] as Record<string, string>[]) {
    const user = await kit.newUser();
    const client = await kit.client({ headers });
    await reset.request(client, user.email);
    const mail = await reset.readMail(await kit.client(), user.email);
    if (mail.includes(evilHost)) poisoned.push(JSON.stringify(headers));
  }
  expect(poisoned, 'these headers changed the reset link').toEqual([]);
});

authCase('RESET-08', async (kit) => {
  const user = await kit.newUser();
  const { reply, token: value } = await requestReset(kit, user.email);
  expect(reply.body, 'anyone could reset this account').not.toContain(value);
  expect(JSON.stringify(reply.headers)).not.toContain(value);
});

authCase('RESET-09', async (kit) => {
  const user = await kit.newUser();
  const [first, second] = [
    await requestReset(kit, user.email),
    await requestReset(kit, user.email),
  ];
  expect(first.token).not.toBe(second.token);
  expect(first.token.length, 'characters in a reset token').toBeGreaterThanOrEqual(20);
});

authCase('RESET-10', async (kit) => {
  const user = await kit.newUser();
  const reset = await requestReset(kit, user.email);
  const password = kit.password(kit.config.passwordPolicy.min - 1);
  await submitReset(kit, reset.token, password);
  expect((await kit.attempt({ ...user, password })).signedIn).toBe(false);
});

authCase('ENUM-03', async (kit) => {
  const { request } = kit.feature('passwordReset');
  const ask = async (email: string) => {
    const reply = await toReply(await request(await kit.client(), email));
    return { status: reply.status, body: reply.body.replaceAll(email, '<email>') };
  };
  const known = await ask((await kit.newUser()).email);
  expect(await ask(kit.unusedEmail())).toEqual(known);
});
