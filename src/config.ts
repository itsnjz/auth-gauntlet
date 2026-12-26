import type {
  APIRequestContext,
  APIResponse,
  BrowserContext,
  Locator,
  Page,
} from '@playwright/test';
import type { Authenticator } from './authenticator.ts';
import type { CaseId } from './catalog.ts';

/** One isolated visitor. `http` and `page()` share the same cookies. */
export type Client = {
  readonly context: BrowserContext;
  readonly http: APIRequestContext;
  /** Headers sent on every request this client makes, including a bearer token once signed in. */
  readonly headers: Readonly<Record<string, string>>;
  page(): Promise<Page>;
};

/** What an action came back with. Actions may also return Playwright's own APIResponse. */
export type Reply = {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
};
export type ActionResult = Promise<APIResponse | Reply>;

export type Credentials = { readonly email: string; readonly password: string };
export type User = Credentials & { readonly name: string };

/** Turns a whole feature off. The reason is printed in every report. */
export type NotApplicable = { readonly notApplicable: string };
export const notApplicable = (reason: string): NotApplicable => ({ notApplicable: reason });

/** The starting state of every feature in the template. Cases that need it fail until you decide. */
export type Undecided = { readonly undecided: true };
export const undecided: Undecided = { undecided: true };

export type Feature<T> = T | NotApplicable | Undecided;

export type SessionTransport =
  | { readonly kind: 'cookie'; readonly name: string }
  | { readonly kind: 'bearer'; readonly readToken: (loginReply: Reply) => string | undefined };

export type ProtectedRoute = {
  readonly path: string;
  /**
   * Text that appears in the response only when access was granted.
   * Every "denied" check looks for this text, so choose something no public page contains.
   */
  readonly marker: string | ((user: Credentials) => string);
};

export type FormFields = {
  readonly email: (page: Page) => Locator;
  readonly password: (page: Page) => Locator;
  readonly submit: (page: Page) => Locator;
  readonly error: (page: Page) => Locator;
};

export type Features = {
  logout: (client: Client) => ActionResult;

  registration: {
    /** Send `extra` along with the normal fields. The suite uses it to try `role: "admin"`. */
    submit: (client: Client, user: User, extra: Record<string, unknown>) => ActionResult;
    /** Anything needed before the account can sign in, such as confirming the email. */
    activate?: (client: Client, user: User) => Promise<void>;
  };
  /** `true` when the app refuses well-known passwords such as "password123". */
  commonPasswordCheck: true;
  emailVerification: {
    readMail: (client: Client, email: string) => Promise<string>;
    extractToken: (mail: string) => string;
    confirm: (client: Client, token: string) => ActionResult;
  };

  passwordReset: {
    request: (client: Client, email: string) => ActionResult;
    /** The newest reset mail for this address, or '' when there is none. */
    readMail: (client: Client, email: string) => Promise<string>;
    extractToken: (mail: string) => string;
    submit: (client: Client, input: { token: string; password: string }) => ActionResult;
    /** Make this token as old as an expired one, for example with a database update. */
    expireToken?: (client: Client, token: string) => Promise<void>;
  };
  passwordChange: (client: Client, input: { current: string; next: string }) => ActionResult;

  /** Make the client's current session older than its lifetime. */
  sessionExpiry: { expire: (client: Client) => Promise<void> };
  /** What a second login does to the first one. */
  concurrentSessions: 'allowed' | 'latest-only';
  rememberMe: (client: Client, credentials: Credentials, remember: boolean) => ActionResult;
  /** Suspend or deactivate an account. */
  accountDisable: (client: Client, user: User) => Promise<void>;

  /** The account locks after this many wrong passwords, whatever IP they come from. */
  accountLockout: { maxAttempts: number };
  /** One IP is blocked after this many failures, whatever account they target. */
  ipRateLimit: { maxAttempts: number };

  roles: { admin: Credentials; adminRoutes: readonly [ProtectedRoute, ...ProtectedRoute[]] };
  roleChange: (client: Client, user: User, role: 'admin' | 'user') => Promise<void>;
  profileUpdate: (client: Client, fields: Record<string, unknown>) => ActionResult;
  /** Something one user owns and other users must not touch, such as a note or an invoice. */
  ownedResource: {
    /** Returns the id of the new resource, which must contain `text`. */
    create: (client: Client, text: string) => Promise<string>;
    readPath: (id: string) => string;
    listPath: string;
    update: (client: Client, id: string, text: string) => ActionResult;
    remove: (client: Client, id: string) => ActionResult;
  };

  /** A form post that changes the signed-in user's data. */
  crossSitePost: {
    path: string;
    fields: Record<string, string>;
    changed: (client: Client) => Promise<boolean>;
  };

  jwt: true;

  mfa: {
    /** Turn on TOTP. Call `authenticator.code(secret)` when the app asks for a code. */
    enroll: (
      client: Client,
      user: User,
      authenticator: Authenticator,
    ) => Promise<{ secret: string; backupCodes: readonly string[] }>;
    submitCode: (client: Client, code: string) => ActionResult;
    submitBackupCode: (client: Client, code: string) => ActionResult;
    /** Try to turn MFA off with the session alone: no password, no code. */
    disableWithoutProof: (client: Client) => ActionResult;
    maxAttempts: number;
    /** TOTP period. 30 seconds almost everywhere. */
    periodSeconds?: number;
  };

  oauth: {
    /** Start sign-in and return the identity provider URL the app sends the user to. */
    start: (client: Client) => Promise<string>;
    callbackPath: string;
    /** A code your stubbed provider will accept, and the account it belongs to. */
    issueCode?: (client: Client) => Promise<{ code: string; email: string }>;
  };

  loginForm: {
    path: string;
    /** Where a successful login lands. */
    landsOn: string;
    fields?: Partial<FormFields>;
  };
  registerForm: {
    path: string;
    /** Fill every field with valid values except the confirmation, then submit. */
    submitMismatched: (page: Page, user: User, confirmation: string) => Promise<void>;
  };
  /** Name of the query parameter that says where to go after login, such as `next`. */
  returnTo: { parameter: string };

  performance: { concurrentLogins: number; p95Ms: number };
};

export type FeatureName = keyof Features;

export type GauntletConfig = {
  readonly baseURL: string;
  /** Optional: how to start the app before the run. */
  readonly server?: { readonly command: string; readonly env?: Record<string, string> };
  readonly session: SessionTransport;
  /** Domain used for throwaway accounts. Defaults to example.com. */
  readonly emailDomain?: string;
  readonly passwordPolicy: { readonly min: number; readonly max: number };
  /**
   * Headers that make each client look like a different IP address.
   * Without this, your own rate limiter will block the suite.
   */
  readonly clientHeaders?: (ip: string) => Record<string, string>;
  readonly login: (client: Client, credentials: Credentials) => ActionResult;
  /** Create an account that can sign in right away. */
  readonly provisionUser: (client: Client, user: User) => Promise<unknown>;
  /** An endpoint that returns the signed-in user's email, and no email to anyone else. */
  readonly whoamiPath: string;
  readonly protectedRoutes: readonly [ProtectedRoute, ...ProtectedRoute[]];
  readonly features: { readonly [K in FeatureName]: Feature<Features[K]> };
  /** Accept a single failing case. The reason is printed in every report. */
  readonly waive?: Partial<Record<CaseId, string>>;
};

export const defineConfig = (config: GauntletConfig): GauntletConfig => config;
