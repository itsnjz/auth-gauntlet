import { expect } from '@playwright/test';
import { authCase } from '../src/auth-case.ts';
import type { Client, Credentials, ProtectedRoute, Reply, User } from '../src/config.ts';
import { token, type Kit } from '../src/kit.ts';
import {
  escalationFields,
  junkAuthorization,
  junkTokens,
  pathVariants,
  spoofedHeaders,
  trustingCookies,
} from '../src/payloads.ts';

type Probe = {
  readonly label: string;
  readonly path: string;
  readonly method?: string;
  readonly headers?: Record<string, string>;
};

/** Sends every probe and fails with the list of the ones that returned protected content. */
async function expectNothingLeaks(
  kit: Kit,
  route: ProtectedRoute,
  owner: Credentials,
  base: Record<string, string>,
  probes: readonly Probe[],
) {
  const marker = kit.marker(route, owner);
  const leaks: string[] = [];
  for (const { label, path, method = 'GET', headers = {} } of probes) {
    const cookie = [base['cookie'], headers['cookie']].filter(Boolean).join('; ');
    const reply = await kit.raw(path, {
      method,
      headers: { ...base, ...headers, ...(cookie ? { cookie } : {}) },
    });
    if (reply.body.includes(marker)) leaks.push(`${label} -> ${reply.status}`);
  }
  expect(leaks, `these requests returned "${marker}" from ${route.path}`).toEqual([]);
}

const byPath = ({ path }: ProtectedRoute): Probe[] =>
  pathVariants(path).map((variant) => ({ label: `GET ${variant}`, path: variant }));

const byHeader = ({ path }: ProtectedRoute): Probe[] => [
  ...spoofedHeaders(path).map((headers) => ({ label: JSON.stringify(headers), path, headers })),
  // These two headers ask a proxy for a different path than the one in the request line.
  ...['x-original-url', 'x-rewrite-url'].map((name) => ({
    label: `GET / with ${name}: ${path}`,
    path: '/',
    headers: { [name]: path },
  })),
];

const byMethod = ({ path }: ProtectedRoute): Probe[] =>
  ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'PROPFIND'].map((method) => ({
    label: `${method} ${path}`,
    path,
    method,
  }));

const byCookie = ({ path }: ProtectedRoute): Probe[] =>
  trustingCookies.map((cookie) => ({ label: `cookie ${cookie}`, path, headers: { cookie } }));

/** Runs one family of tricks against every protected route, as a visitor with no session. */
async function expectVisitorBlocked(kit: Kit, probes: (route: ProtectedRoute) => Probe[]) {
  const user = await kit.newUser();
  const client = await kit.signIn(user);
  for (const route of kit.config.protectedRoutes) {
    await kit.expectAllowed(route, user, client);
    await expectNothingLeaks(kit, route, user, {}, probes(route));
  }
}

authCase('ACC-01', (kit) =>
  expectVisitorBlocked(kit, ({ path }) => [
    { label: `GET ${path}`, path },
    { label: `GET ${path} asking for JSON`, path, headers: { accept: 'application/json' } },
  ]),
);
authCase('ACC-02', (kit) => expectVisitorBlocked(kit, byPath));
authCase('ACC-03', (kit) => expectVisitorBlocked(kit, byHeader));
authCase('ACC-04', (kit) => expectVisitorBlocked(kit, byMethod));
authCase('ACC-05', (kit) =>
  expectVisitorBlocked(kit, ({ path }) =>
    junkAuthorization.map((authorization) => ({
      label: `authorization "${authorization}"`,
      path,
      headers: { authorization },
    })),
  ),
);
authCase('ACC-06', (kit) => expectVisitorBlocked(kit, byCookie));

// Middleware that only looks for the presence of a session cookie passes every case above.
authCase('ACC-18', (kit) =>
  expectVisitorBlocked(kit, ({ path }) =>
    [...junkTokens, 'x'.repeat(32), `${token(16)}.${token(16)}`].map((value) => ({
      label: `session token "${value}"`,
      path,
      headers: kit.forged(value),
    })),
  ),
);

authCase('ACC-07', async (kit) => {
  const [alice, bob] = [await kit.newUser(), await kit.newUser()];
  const path = kit.config.whoamiPath;
  const aliceHeaders = await kit.credentialsOf(await kit.signIn(alice));
  const bobHeaders = await kit.credentialsOf(await kit.signIn(bob));
  const profile = (await kit.raw(path, { headers: aliceHeaders })).body;
  const aliceIds = [...profile.matchAll(/"(?:id|userId|user_id|sub|uid)"\s*:\s*"?([\w-]+)/g)].map(
    (match) => match[1] ?? '',
  );
  const exposed: string[] = [];
  for (const value of [alice.email, ...aliceIds]) {
    for (const key of ['id', 'userId', 'user_id', 'uid', 'user', 'email', 'sub']) {
      const query = `${path}${path.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(value)}`;
      const reply = await kit.raw(query, { headers: bobHeaders });
      if (reply.body.toLowerCase().includes(alice.email)) exposed.push(query);
    }
  }
  expect(exposed, "Bob got Alice's profile from these URLs").toEqual([]);
});

/** The admin can open each admin route, which proves the routes and markers are right. */
async function adminRoutes(kit: Kit): Promise<readonly ProtectedRoute[]> {
  const { admin, adminRoutes: routes } = kit.feature('roles');
  const client = await kit.signIn(admin);
  for (const route of routes) await kit.expectAllowed(route, admin, client);
  return routes;
}

async function expectNotAdmin(
  kit: Kit,
  user: User,
  client: Client,
  probes = ({ path }: ProtectedRoute): Probe[] => [{ label: `GET ${path}`, path }],
) {
  const headers = await kit.credentialsOf(client);
  for (const route of await adminRoutes(kit)) {
    await expectNothingLeaks(kit, route, user, headers, probes(route));
  }
}

authCase('ACC-08', async (kit) => {
  const user = await kit.newUser();
  await expectNotAdmin(kit, user, await kit.signIn(user));
});

authCase('ACC-09', async (kit) => {
  const user = await kit.newUser();
  await expectNotAdmin(kit, user, await kit.signIn(user), (route) => [
    ...byPath(route),
    ...byHeader(route),
    ...byMethod(route),
    ...byCookie(route),
  ]);
});

authCase('ACC-10', async (kit) => {
  const { submit, activate } = kit.feature('registration');
  const user = kit.draftUser();
  const client = await kit.client();
  // Refusing the extra fields is fine, and so is ignoring them.
  await kit.answered(submit(client, user, escalationFields), 'a registration');
  await activate?.(client, user).catch(() => undefined);
  const attempt = await kit.attempt(user);
  await expectNotAdmin(kit, user, attempt.client);
});

authCase('ACC-11', async (kit) => {
  const user = await kit.newUser();
  const client = await kit.signIn(user);
  const update = kit.feature('profileUpdate');
  await kit.answered(update(client, escalationFields), 'a profile update');
  // Some servers refuse the whole request over one unknown field, so also try them one by one.
  for (const [name, value] of Object.entries(escalationFields)) {
    await kit.answered(update(client, { [name]: value }), 'a profile update');
  }
  await expectNotAdmin(kit, user, client);
  await expectNotAdmin(kit, user, await kit.signIn(user));
});

authCase('ACC-12', async (kit) => {
  const setRole = kit.feature('roleChange');
  const user = await kit.newUser();
  await setRole(await kit.client(), user, 'admin');
  const client = await kit.signIn(user);
  for (const route of kit.feature('roles').adminRoutes) {
    await kit.expectAllowed(route, user, client);
  }
  await setRole(await kit.client(), user, 'user');
  await expectNotAdmin(kit, user, client);
});

/** Alice owns a resource and Bob is signed in. */
async function resourceSetup(kit: Kit) {
  const resource = kit.feature('ownedResource');
  const [alice, bob] = [
    await kit.signIn(await kit.newUser()),
    await kit.signIn(await kit.newUser()),
  ];
  const text = `private-${token()}`;
  const id = await resource.create(alice, text);
  const read = async (path: string, client?: Client): Promise<Reply> =>
    kit.raw(path, { headers: client ? await kit.credentialsOf(client) : {} });
  const expectIntact = async () => {
    const reply = await read(resource.readPath(id), alice);
    expect(reply.body, 'Alice should still see her own data').toContain(text);
  };
  await expectIntact();
  return { resource, alice, bob, text, id, read, expectIntact };
}

authCase('ACC-13', async (kit) => {
  const { resource, bob, text, id, read } = await resourceSetup(kit);
  expect((await read(resource.readPath(id), bob)).body).not.toContain(text);
});

authCase('ACC-14', async (kit) => {
  const { resource, bob, id, expectIntact } = await resourceSetup(kit);
  await kit.answered(resource.update(bob, id, 'changed by Bob'), "Bob's change");
  await expectIntact();
});

authCase('ACC-15', async (kit) => {
  const { resource, bob, id, expectIntact } = await resourceSetup(kit);
  await kit.answered(resource.remove(bob, id), "Bob's delete");
  await expectIntact();
});

authCase('ACC-16', async (kit) => {
  const { resource, alice, bob, text, read } = await resourceSetup(kit);
  expect((await read(resource.listPath, alice)).body, "Alice's own list").toContain(text);
  expect((await read(resource.listPath, bob)).body).not.toContain(text);
});

authCase('ACC-17', async (kit) => {
  const { resource, text, id, read, expectIntact } = await resourceSetup(kit);
  expect((await read(resource.readPath(id))).body).not.toContain(text);
  expect((await read(resource.listPath)).body).not.toContain(text);
  const visitor = await kit.client();
  await kit.answered(resource.update(visitor, id, 'changed by nobody'), "a visitor's change");
  await kit.answered(resource.remove(visitor, id), "a visitor's delete");
  await expectIntact();
});
