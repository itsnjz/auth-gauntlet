import type { CaseId } from '../src/catalog.ts';

type Bug = { readonly breaks: readonly [CaseId, ...CaseId[]]; readonly what: string };

/**
 * Every bug the demo app can be started with, and the cases that must catch it.
 * `pnpm prove` switches them on one at a time.
 */
export const bugs = {
  'login-broken': { breaks: ['LOGIN-01'], what: 'Login answers 200 but creates no session' },
  'any-password': { breaks: ['LOGIN-02'], what: 'The password is never checked' },
  'unknown-email-welcome': {
    breaks: ['LOGIN-03'],
    what: 'An unknown email is quietly given an account',
  },
  'password-of-anyone': {
    breaks: ['LOGIN-04'],
    what: 'The password is compared with every account instead of one',
  },
  'blank-password': { breaks: ['LOGIN-05'], what: 'A blank password skips the check' },
  'case-insensitive-password': {
    breaks: ['LOGIN-06'],
    what: 'Passwords are lowercased before hashing',
  },
  'case-sensitive-email': { breaks: ['LOGIN-07'], what: 'Email lookup is case-sensitive' },
  'object-password': {
    breaks: ['LOGIN-08'],
    what: 'An object as password passes, as with a NoSQL { $ne: null } query',
  },
  'sql-injection': { breaks: ['LOGIN-09'], what: 'The login query is built by joining strings' },
  'long-input-crash': { breaks: ['LOGIN-10'], what: 'Very long input throws' },
  'mangled-password': {
    breaks: ['LOGIN-11'],
    what: 'Login strips non-ASCII characters from the password',
  },

  'hash-in-profile': {
    breaks: ['LEAK-01'],
    what: 'The profile endpoint returns the whole user row',
  },
  'stack-traces': { breaks: ['LEAK-02'], what: 'Errors are sent to the client with their stack' },
  'secret-in-bundle': {
    breaks: ['LEAK-03'],
    what: 'The browser script contains a Stripe secret key',
  },
  'env-served': { breaks: ['LEAK-04'], what: 'The web root contains .env' },

  'login-names-problem': { breaks: ['ENUM-01'], what: 'Login says "No account with that email"' },
  'login-timing': { breaks: ['ENUM-02'], what: 'No password hashing for unknown emails' },
  'reset-names-problem': { breaks: ['ENUM-03'], what: 'Reset says "No account with that email"' },

  'default-user': { breaks: ['SESS-01'], what: 'No session falls back to the first user' },
  'logout-cookie-only': { breaks: ['SESS-02'], what: 'Logout only clears the cookie' },
  'session-fixation': { breaks: ['SESS-03'], what: 'Login adopts the session id it was sent' },
  'same-token': { breaks: ['SESS-04'], what: 'Every login of a user gets the same token' },
  'junk-token': { breaks: ['SESS-05'], what: 'A token that fails to parse is treated as valid' },
  'readable-cookie': { breaks: ['SESS-06'], what: 'The session cookie has no HttpOnly' },
  'change-keeps-sessions': { breaks: ['SESS-07'], what: 'Password change leaves sessions open' },
  'change-without-current': {
    breaks: ['SESS-08'],
    what: 'Password change ignores the current password',
  },
  'immortal-session': { breaks: ['SESS-09'], what: 'The session expiry is never checked' },
  'one-session': { breaks: ['SESS-10'], what: 'A new login ends the older session' },
  'disabled-login': { breaks: ['SESS-11'], what: 'Login does not look at the disabled flag' },
  'disabled-session': { breaks: ['SESS-12'], what: 'Open sessions ignore the disabled flag' },
  'public-cache': {
    breaks: ['SESS-13', 'FORM-07'],
    what: 'Private pages are sent with Cache-Control: public',
  },
  'remember-ignored': { breaks: ['SESS-14'], what: '"Remember me" does nothing' },

  'client-side-guard': {
    breaks: ['ACC-01'],
    what: 'The page is sent to everyone and a script does the redirect',
  },
  'guard-exact-path': {
    breaks: ['ACC-02', 'ACC-09'],
    what: 'The guard compares the raw path, the router is more forgiving',
  },
  'trusts-middleware-header': {
    breaks: ['ACC-03'],
    what: 'x-middleware-subrequest skips the guard, as in CVE-2025-29927',
  },
  'trusts-role-header': {
    breaks: ['ACC-03', 'ACC-09'],
    what: 'x-user-role from the client is believed',
  },
  'rsc-payload': {
    breaks: ['ACC-03', 'ACC-09'],
    what: 'The React Server Component payload has no guard',
  },
  'guard-get-only': { breaks: ['ACC-04', 'ACC-09'], what: 'The guard only runs for GET' },
  'any-bearer': { breaks: ['ACC-05'], what: 'Any Authorization header counts as signed in' },
  'trusts-flag-cookie': { breaks: ['ACC-06'], what: 'The cookie isLoggedIn=true opens the app' },
  'cookie-presence': {
    breaks: ['ACC-18'],
    what: 'The guard checks that a session cookie exists, not that it is valid',
  },
  'user-id-parameter': { breaks: ['ACC-07'], what: 'The profile endpoint reads ?userId=' },
  'admin-unchecked': { breaks: ['ACC-08'], what: 'Admin routes only check for a session' },
  'register-role': { breaks: ['ACC-10'], what: 'Registration saves the whole request body' },
  'profile-role': { breaks: ['ACC-11'], what: 'Profile update saves the whole request body' },
  'stale-role': { breaks: ['ACC-12'], what: 'The role is read from the token, not the database' },
  'idor-read': { breaks: ['ACC-13'], what: 'Notes are loaded by id without checking the owner' },
  'idor-write': { breaks: ['ACC-14'], what: 'Notes are updated without checking the owner' },
  'idor-delete': { breaks: ['ACC-15'], what: 'Notes are deleted without checking the owner' },
  'list-everything': { breaks: ['ACC-16'], what: 'The list query has no owner filter' },
  'public-notes': { breaks: ['ACC-17'], what: 'The notes API was never put behind the guard' },

  'no-samesite': { breaks: ['WEB-01', 'SESS-06'], what: 'The cookie is sent on cross-site posts' },
  'cors-reflect': { breaks: ['WEB-02'], what: 'CORS allows whatever origin asks' },
  framable: { breaks: ['WEB-03'], what: 'No X-Frame-Options and no frame-ancestors' },
  'open-redirect': { breaks: ['WEB-05'], what: '?next= is followed anywhere' },
  'next-ignored': { breaks: ['WEB-06'], what: '?next= is ignored' },
  'reflected-xss': { breaks: ['WEB-07'], what: '?error= is written into the page as HTML' },
  'stored-xss': { breaks: ['WEB-08'], what: 'The user name is written into the page as HTML' },

  'jwt-none': { breaks: ['JWT-01'], what: 'The token header may choose alg "none"' },
  'jwt-unverified': { breaks: ['JWT-02'], what: 'The token is decoded but never verified' },
  'jwt-weak-secret': { breaks: ['JWT-03'], what: 'The signing secret is "secret"' },
  'jwt-hash': { breaks: ['JWT-04'], what: 'The token payload contains the password hash' },
  'jwt-forever': { breaks: ['JWT-05'], what: 'The token has no exp claim' },

  'register-lost': { breaks: ['REG-01'], what: 'Registration answers 201 but saves nothing' },
  'register-overwrites': {
    breaks: ['REG-02'],
    what: 'Registering a taken email replaces its password',
  },
  'case-variant-account': {
    breaks: ['REG-03'],
    what: 'ANA@example.com and ana@example.com are two accounts',
  },
  'short-password': { breaks: ['REG-04'], what: 'Only the browser checks the minimum length' },
  'minimum-off-by-one': { breaks: ['REG-05'], what: 'The minimum length itself is refused' },
  'bcrypt-truncation': { breaks: ['REG-06'], what: 'Only the first 72 characters are hashed' },
  'no-maximum': { breaks: ['REG-07'], what: 'There is no maximum password length' },
  'common-passwords': { breaks: ['REG-08'], what: 'password123 is allowed' },
  'any-email': { breaks: ['REG-09'], what: 'The email format is not checked' },
  'blank-registration': { breaks: ['REG-10'], what: 'Blank fields are accepted' },
  'signup-race': { breaks: ['REG-11'], what: 'The duplicate check and the insert can interleave' },
  'unverified-login': { breaks: ['MAIL-01'], what: 'Login ignores the unverified flag' },
  'any-verification': { breaks: ['MAIL-02'], what: 'Any verification token is accepted' },

  'reset-keeps-old': { breaks: ['RESET-01'], what: 'The old password keeps working' },
  'reset-reusable': { breaks: ['RESET-02'], what: 'Reset tokens are never used up' },
  'reset-any-token': { breaks: ['RESET-03'], what: 'A blank reset token matches the latest one' },
  'reset-immortal': { breaks: ['RESET-04'], what: 'The reset expiry is never checked' },
  'reset-older-valid': { breaks: ['RESET-05'], what: 'Older reset links stay valid' },
  'reset-keeps-sessions': { breaks: ['RESET-06'], what: 'A reset leaves sessions open' },
  'reset-host': { breaks: ['RESET-07'], what: 'The mail link is built from X-Forwarded-Host' },
  'reset-in-response': { breaks: ['RESET-08'], what: 'A leftover debug field returns the token' },
  'reset-guessable': { breaks: ['RESET-09'], what: 'The reset token is a six-digit number' },
  'reset-short-password': { breaks: ['RESET-10'], what: 'A reset skips the password rules' },

  'mfa-broken': { breaks: ['MFA-01'], what: 'Correct codes are refused' },
  'mfa-optional': { breaks: ['MFA-02'], what: 'A half-finished login is a full session' },
  'mfa-any-code': { breaks: ['MFA-03'], what: 'Any code is accepted' },
  'mfa-replay': { breaks: ['MFA-04'], what: 'Used codes are not remembered' },
  'mfa-wide-window': { breaks: ['MFA-05'], what: 'Codes stay valid for far too long' },
  'mfa-unlimited': { breaks: ['MFA-06'], what: 'Wrong codes are never counted' },
  'backup-reusable': { breaks: ['MFA-07'], what: 'Backup codes are not used up' },
  'mfa-disable-freely': { breaks: ['MFA-08'], what: 'MFA can be turned off with no password' },

  'oauth-no-state': { breaks: ['OAUTH-01'], what: 'No state is sent to the provider' },
  'oauth-state-unchecked': { breaks: ['OAUTH-02'], what: 'The callback never compares the state' },
  'oauth-cancel-crash': { breaks: ['OAUTH-03'], what: 'Cancelling causes a 500' },
  'oauth-host': { breaks: ['OAUTH-04'], what: 'redirect_uri is built from X-Forwarded-Host' },

  'lands-nowhere': { breaks: ['FORM-01'], what: 'A successful login stays on the login page' },
  'visible-password': { breaks: ['FORM-02'], what: 'The password field is a text field' },
  'silent-error': { breaks: ['FORM-03'], what: 'A failed login shows nothing' },
  'silent-empty-form': { breaks: ['FORM-04'], what: 'An empty form fails without a message' },
  'no-autocomplete': { breaks: ['FORM-05'], what: 'The fields have no autocomplete attributes' },
  'div-button': { breaks: ['FORM-06'], what: 'The submit button is a clickable <div>' },
  'low-contrast': { breaks: ['FORM-08'], what: 'Light grey text on white' },
  'fixed-width': { breaks: ['FORM-09'], what: 'The form is 600 pixels wide on every screen' },
  'form-get': { breaks: ['FORM-10'], what: 'The form has no method, so it submits as GET' },
  'confirmation-ignored': { breaks: ['FORM-11'], what: 'The confirmation field is never compared' },

  'slow-login': { breaks: ['LOAD-01'], what: 'Login takes three seconds' },
  'shared-current-user': {
    breaks: ['LOAD-02'],
    what: 'The current user is kept in a module variable',
  },

  'no-lockout': { breaks: ['RATE-01'], what: 'Accounts never lock' },
  'lockout-reveals': { breaks: ['RATE-02'], what: 'Only real accounts show the lockout message' },
  'lockout-never-resets': { breaks: ['RATE-03'], what: 'Old failures count forever' },
  'no-ip-limit': { breaks: ['RATE-04'], what: 'There is no limit per IP address' },
  'trusts-forwarded-for': {
    breaks: ['RATE-05'],
    what: 'The limiter takes the IP from X-Forwarded-For',
  },
} as const satisfies Record<string, Bug>;

export type BugName = keyof typeof bugs;
export const isBugName = (value: string): value is BugName => Object.hasOwn(bugs, value);
