import { randomBytes, randomInt } from 'node:crypto';
import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import type {
  ActionResult,
  Client,
  Credentials,
  FeatureName,
  Features,
  FormFields,
  ProtectedRoute,
  Reply,
  User,
} from './config.ts';
import { defaultFields } from './form-login.ts';
import { isSuccess, sendRaw, toReply, type RawRequest } from './http.ts';
import { config } from './load-config.ts';

type ClientOptions = {
  readonly ip?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly javaScriptEnabled?: boolean;
};

export type Attempt = {
  readonly client: Client;
  readonly reply: Reply;
  readonly signedIn: boolean;
};

/** Thrown by `untestable()`. The case is reported as "not testable here", never as passed. */
export class Untestable extends Error {}
export const untestable = (reason: string): never => {
  throw new Untestable(reason);
};

const emailPattern = /[\w.+-]+@[\w-]+\.[\w.-]+/;

/**
 * A rate limiter answers before the app has looked at the request, so its refusal says nothing about
 * access. Some proxies, nginx among them, limit with 503 instead of 429.
 */
function assertNotThrottled({ status }: Reply, what: string): void {
  if (status !== 429 && status !== 503) return;
  throw new Error(
    `The app answered ${status} to ${what}. That looks like a rate limit and not a decision about ` +
      'access, so this case proved nothing. Set `clientHeaders` in your config so that each test ' +
      'client counts as its own IP address. If the app limits every request, raise that limit for ' +
      'the test run.',
  );
}

export const token = (bytes = 8): string => randomBytes(bytes).toString('hex');

export class Kit {
  readonly config = config;
  readonly #browser: Browser;
  readonly #contexts: BrowserContext[] = [];

  constructor(browser: Browser) {
    this.#browser = browser;
  }

  async dispose(): Promise<void> {
    await Promise.all(this.#contexts.map((context) => context.close()));
  }

  /** The configured feature. The case runner has already skipped cases whose feature is off. */
  feature<K extends FeatureName>(name: K): Features[K] {
    const feature = config.features[name];
    if (typeof feature === 'object' && ('notApplicable' in feature || 'undecided' in feature)) {
      throw new Error(`Add "${name}" to this case's "needs" in src/catalog.ts.`);
    }
    return feature as Features[K];
  }

  get fields(): FormFields {
    return { ...defaultFields, ...this.feature('loginForm').fields };
  }

  // Visitors and accounts

  randomIp(): string {
    return `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
  }

  async client(options: ClientOptions = {}): Promise<Client> {
    const headers = {
      ...config.clientHeaders?.(options.ip ?? this.randomIp()),
      ...options.headers,
    };
    const context = await this.#browser.newContext({
      baseURL: config.baseURL,
      extraHTTPHeaders: headers,
      javaScriptEnabled: options.javaScriptEnabled ?? true,
    });
    this.#contexts.push(context);
    let page: Page | undefined;
    return {
      context,
      http: context.request,
      headers,
      page: async () => (page ??= await context.newPage()),
    };
  }

  unusedEmail(): string {
    return `gauntlet-${token(6)}@${config.emailDomain ?? 'example.com'}`;
  }

  /** A random password of exactly this length with upper case, lower case, a digit and a symbol. */
  password(length = Math.min(Math.max(config.passwordPolicy.min, 16), config.passwordPolicy.max)) {
    return `Gx9!${token(length)}`.slice(0, length);
  }

  /** Account details that nobody has registered yet. */
  draftUser(fields: Partial<User> = {}): User {
    return { email: this.unusedEmail(), password: this.password(), name: 'Gauntlet', ...fields };
  }

  /** An account that exists and can sign in. */
  async newUser(fields: Partial<User> = {}): Promise<User> {
    const user = this.draftUser(fields);
    const result = await config.provisionUser(await this.client(), user);
    if (typeof result === 'object' && result !== null && 'status' in result) {
      const reply = await toReply(result as Reply);
      if (reply.status >= 400) {
        throw new Error(`provisionUser got ${reply.status}: ${reply.body.slice(0, 300)}`);
      }
    }
    return user;
  }

  // Signing in

  /**
   * Try to sign in and see who the server thinks we are afterwards.
   * Credentials are `unknown` because several cases send values no form would.
   */
  async attempt(
    credentials: { readonly email: unknown; readonly password: unknown },
    { client, mayThrottle = false, ...options }: ClientOptions & AttemptOptions = {},
  ): Promise<Attempt> {
    const visitor = client ?? (await this.client(options));
    const reply = await toReply(await config.login(visitor, credentials as Credentials));
    if (!mayThrottle) assertNotThrottled(reply, 'a login');
    const session = await this.asSession(visitor, reply);
    const identity = await this.identity(session, { mayThrottle });
    return { client: session, reply, signedIn: identity !== undefined };
  }

  /** For bearer apps, move the token from the login reply into the client's headers. */
  async asSession(client: Client, reply: Reply): Promise<Client> {
    if (config.session.kind === 'cookie') return client;
    const bearer = config.session.readToken(reply);
    if (!bearer) return client;
    return this.client({ headers: { ...client.headers, authorization: `Bearer ${bearer}` } });
  }

  /** Sign in with credentials that must work. */
  async signIn(credentials: Credentials, options: ClientOptions & AttemptOptions = {}) {
    const attempt = await this.attempt(credentials, options);
    const identity = await this.identity(attempt.client);
    expect(
      identity?.toLowerCase(),
      `${credentials.email} should be signed in. The login reply was ${attempt.reply.status}: ` +
        attempt.reply.body.slice(0, 300),
    ).toBe(credentials.email.toLowerCase());
    return attempt.client;
  }

  /** Use the real login form. Leaves the page wherever the app goes. */
  async signInWithForm(page: Page, credentials: Credentials, path?: string): Promise<void> {
    await page.goto(path ?? this.feature('loginForm').path);
    await this.fields.email(page).fill(credentials.email);
    await this.fields.password(page).fill(credentials.password);
    await this.fields.submit(page).click();
    await expect
      .poll(async () => (await this.identity(page.context()))?.toLowerCase(), {
        message: 'the login form should sign the user in',
      })
      .toBe(credentials.email.toLowerCase());
    await page.waitForLoadState('networkidle');
  }

  // Asking the server

  /** Everything the browser would send to prove who it is. */
  async credentialsOf(client: Client | BrowserContext): Promise<Record<string, string>> {
    const [context, headers] =
      'context' in client ? [client.context, client.headers] : [client, {}];
    const cookies = await context.cookies(config.baseURL);
    if (cookies.length === 0) return { ...headers };
    return { ...headers, cookie: cookies.map(({ name, value }) => `${name}=${value}`).join('; ') };
  }

  /** Headers for a session token we made up or altered. */
  forged(value: string): Record<string, string> {
    return {
      ...config.clientHeaders?.(this.randomIp()),
      ...(config.session.kind === 'cookie'
        ? { cookie: `${config.session.name}=${value}` }
        : { authorization: `Bearer ${value}` }),
    };
  }

  async tokenOf(client: Client): Promise<string> {
    if (config.session.kind === 'bearer') {
      return (client.headers['authorization'] ?? '').replace(/^Bearer /, '');
    }
    const { name } = config.session;
    const cookie = (await client.context.cookies(config.baseURL)).find((c) => c.name === name);
    if (!cookie) throw new Error(`No cookie named "${name}" after login. Check session.name.`);
    return cookie.value;
  }

  /** Comes from a new visitor's IP address, unless `headers` say who is asking. */
  async raw(
    path: string,
    { mayThrottle = false, headers, ...request }: RawRequest & Throttling = {},
  ): Promise<Reply> {
    const reply = await sendRaw(config.baseURL, path, {
      ...request,
      headers: { ...config.clientHeaders?.(this.randomIp()), ...headers },
    });
    if (!mayThrottle) assertNotThrottled(reply, `${request.method ?? 'GET'} ${path}`);
    return reply;
  }

  /** The reply to an action whose refusal a case relies on. */
  async answered(action: ActionResult, what: string): Promise<Reply> {
    const reply = await toReply(await action);
    assertNotThrottled(reply, what);
    return reply;
  }

  /** The email the server says this visitor has, or undefined for nobody. */
  async identity(
    who: Client | BrowserContext | Readonly<Record<string, string>>,
    { mayThrottle = false }: Throttling = {},
  ): Promise<string | undefined> {
    const headers = isVisitor(who) ? await this.credentialsOf(who) : who;
    const reply = await this.raw(config.whoamiPath, { headers, mayThrottle });
    return isSuccess(reply) ? emailPattern.exec(reply.body)?.[0] : undefined;
  }

  // Routes

  marker(route: ProtectedRoute, user: Credentials): string {
    return typeof route.marker === 'string' ? route.marker : route.marker(user);
  }

  /**
   * Without this check a typo in a path would make every "denied" case pass, because a 404 also
   * hides the marker.
   */
  async expectAllowed(route: ProtectedRoute, user: Credentials, client: Client): Promise<void> {
    const reply = await this.raw(route.path, { headers: await this.credentialsOf(client) });
    expect(
      reply.body.includes(this.marker(route, user)),
      `${route.path} should show its marker to ${user.email}. Status ${reply.status}. ` +
        'Check the path and the marker in your config.',
    ).toBe(true);
  }
}

type Throttling = {
  /** Set when being throttled is a legitimate outcome of the case. */
  readonly mayThrottle?: boolean;
};
type AttemptOptions = Throttling & { readonly client?: Client };

const isVisitor = (
  who: Client | BrowserContext | Readonly<Record<string, string>>,
): who is Client | BrowserContext =>
  ('context' in who && typeof who.context === 'object') ||
  ('cookies' in who && typeof who.cookies === 'function');
