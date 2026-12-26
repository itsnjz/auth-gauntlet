import type { FeatureName } from './config.ts';

export type Severity = 'critical' | 'high' | 'medium' | 'low';

export type CaseInfo = {
  readonly title: string;
  readonly severity: Severity;
  readonly needs: readonly FeatureName[];
};

const define = <const Id extends string>(cases: Record<Id, CaseInfo>) => cases;
const entry = (severity: Severity, title: string, ...needs: FeatureName[]): CaseInfo => ({
  severity,
  title,
  needs,
});

export const catalog = define({
  'LOGIN-01': entry('critical', 'Correct email and password sign the user in'),
  'LOGIN-02': entry('critical', 'A wrong password is refused'),
  'LOGIN-03': entry('critical', 'An email with no account is refused'),
  'LOGIN-04': entry('critical', "Another user's password is refused"),
  'LOGIN-05': entry('critical', 'Blank, null and missing credentials are refused'),
  'LOGIN-06': entry('high', 'The password must match exactly, including case and length'),
  'LOGIN-07': entry('medium', 'Email letter case does not matter'),
  'LOGIN-08': entry('critical', 'Objects, arrays, numbers and booleans do not work as a password'),
  'LOGIN-09': entry('critical', 'SQL injection in either field does not sign anyone in'),
  'LOGIN-10': entry('medium', 'Very long input is refused without a server error'),
  'LOGIN-11': entry('medium', 'Passwords with symbols, accents and emoji work'),

  'LEAK-01': entry('critical', 'Passwords and password hashes never appear in a response'),
  'LEAK-02': entry('medium', 'Broken requests do not reveal stack traces'),
  'LEAK-03': entry('critical', 'Pages and scripts contain no server secrets', 'loginForm'),
  'LEAK-04': entry('critical', '.env and .git files are not served'),

  'ENUM-01': entry('high', 'A failed login does not reveal whether the account exists'),
  'ENUM-02': entry('medium', 'Login timing does not reveal whether the account exists'),
  'ENUM-03': entry(
    'high',
    'A reset request does not reveal whether the account exists',
    'passwordReset',
  ),

  'SESS-01': entry('critical', 'A visitor with no session is nobody'),
  'SESS-02': entry('critical', 'Logout kills the session on the server', 'logout'),
  'SESS-03': entry('high', 'Login ignores a session cookie planted by an attacker'),
  'SESS-04': entry('high', 'Every login gets its own long, unique token'),
  'SESS-05': entry('critical', 'Altered and made-up tokens are refused'),
  'SESS-06': entry('high', 'The session cookie is HttpOnly, SameSite, and Secure on HTTPS'),
  'SESS-07': entry('high', 'Changing the password ends every other session', 'passwordChange'),
  'SESS-08': entry('high', 'Changing the password needs the current password', 'passwordChange'),
  'SESS-09': entry('high', 'An expired session stops working', 'sessionExpiry'),
  'SESS-10': entry(
    'medium',
    'A second login treats the first one as configured',
    'concurrentSessions',
  ),
  'SESS-11': entry('high', 'A disabled account cannot sign in', 'accountDisable'),
  'SESS-12': entry('high', 'Disabling an account ends its open sessions', 'accountDisable'),
  'SESS-13': entry('high', 'Private responses cannot be stored by shared caches'),
  'SESS-14': entry('low', '"Remember me" decides how long the cookie lasts', 'rememberMe'),

  'ACC-01': entry('critical', 'Protected routes give nothing to a visitor with no session'),
  'ACC-02': entry('critical', 'Rewriting the path does not get past the guard'),
  'ACC-03': entry('critical', 'Spoofed proxy, middleware and framework headers do not either'),
  'ACC-04': entry('critical', 'Other HTTP methods do not either'),
  'ACC-05': entry('critical', 'Junk Authorization headers do not either'),
  'ACC-06': entry('critical', 'Cookies like isLoggedIn=true do not either'),
  'ACC-07': entry('critical', "A user cannot ask for someone else's identity with a parameter"),
  'ACC-08': entry('critical', 'Admin routes refuse normal users', 'roles'),
  'ACC-09': entry('critical', 'Admin routes refuse normal users who try every trick', 'roles'),
  'ACC-10': entry('critical', 'Nobody can register as an admin', 'roles', 'registration'),
  'ACC-11': entry('critical', 'Nobody can promote themselves to admin', 'roles', 'profileUpdate'),
  'ACC-12': entry('high', 'Losing the admin role takes effect immediately', 'roles', 'roleChange'),
  'ACC-13': entry('critical', "A user cannot read another user's data", 'ownedResource'),
  'ACC-14': entry('critical', "A user cannot change another user's data", 'ownedResource'),
  'ACC-15': entry('critical', "A user cannot delete another user's data", 'ownedResource'),
  'ACC-16': entry('critical', "Lists do not include other users' data", 'ownedResource'),
  'ACC-17': entry('critical', 'Private data needs a session at all', 'ownedResource'),
  'ACC-18': entry('critical', 'A made-up session token does not open protected routes'),

  'WEB-01': entry(
    'high',
    'Another website cannot change data for a signed-in user',
    'crossSitePost',
    'loginForm',
  ),
  'WEB-02': entry('high', 'CORS does not let other websites read private responses'),
  'WEB-03': entry('medium', 'The login page cannot be framed', 'loginForm'),
  'WEB-04': entry('high', 'HTTP redirects to HTTPS and HSTS is on'),
  'WEB-05': entry(
    'high',
    'The return-to parameter cannot send users to another site',
    'loginForm',
    'returnTo',
  ),
  'WEB-06': entry(
    'low',
    'The return-to parameter works for a page on this site',
    'loginForm',
    'returnTo',
  ),
  'WEB-07': entry('high', 'Scripts in the login URL are not put into the page', 'loginForm'),
  'WEB-08': entry(
    'high',
    'A script in the user name is shown as text',
    'registration',
    'loginForm',
  ),

  'JWT-01': entry('critical', 'A token with alg "none" is refused', 'jwt'),
  'JWT-02': entry('critical', 'A token with a changed payload is refused', 'jwt'),
  'JWT-03': entry('critical', 'The signing secret is not a common word', 'jwt'),
  'JWT-04': entry('high', 'The token carries no password or hash', 'jwt'),
  'JWT-05': entry('high', 'The token has an expiry date', 'jwt'),

  'REG-01': entry('high', 'A new user can register and sign in', 'registration'),
  'REG-02': entry(
    'critical',
    'Registering a taken email does not touch the existing account',
    'registration',
  ),
  'REG-03': entry('high', 'The same email in capitals is the same account', 'registration'),
  'REG-04': entry(
    'high',
    'A password one character too short is refused by the server',
    'registration',
  ),
  'REG-05': entry('low', 'A password of the minimum length works', 'registration'),
  'REG-06': entry(
    'medium',
    'A password of the maximum length works and every character counts',
    'registration',
  ),
  'REG-07': entry('low', 'A password over the maximum length is refused', 'registration'),
  'REG-08': entry(
    'medium',
    'Well-known passwords are refused',
    'registration',
    'commonPasswordCheck',
  ),
  'REG-09': entry('medium', 'Malformed email addresses are refused', 'registration'),
  'REG-10': entry('medium', 'Blank registration fields are refused', 'registration'),
  'REG-11': entry('high', 'Simultaneous sign-ups for one email make one account', 'registration'),

  'MAIL-01': entry(
    'high',
    'An unverified email cannot sign in',
    'registration',
    'emailVerification',
  ),
  'MAIL-02': entry(
    'high',
    'A made-up verification token is refused',
    'registration',
    'emailVerification',
  ),

  'RESET-01': entry('high', 'After a reset only the new password works', 'passwordReset'),
  'RESET-02': entry('high', 'A reset link works once', 'passwordReset'),
  'RESET-03': entry('critical', 'Blank and made-up reset tokens are refused', 'passwordReset'),
  'RESET-04': entry('high', 'An old reset link expires', 'passwordReset'),
  'RESET-05': entry('medium', 'A newer reset link cancels the older one', 'passwordReset'),
  'RESET-06': entry('high', 'A reset ends every open session', 'passwordReset'),
  'RESET-07': entry(
    'critical',
    'A spoofed Host header cannot change the link in the reset mail',
    'passwordReset',
  ),
  'RESET-08': entry('critical', 'The reset token is not in the HTTP response', 'passwordReset'),
  'RESET-09': entry('high', 'Reset tokens are long and different every time', 'passwordReset'),
  'RESET-10': entry('medium', 'A reset enforces the password rules', 'passwordReset'),

  'MFA-01': entry('high', 'Password plus a correct code signs the user in', 'mfa'),
  'MFA-02': entry('critical', 'The password alone gives access to nothing', 'mfa'),
  'MFA-03': entry('critical', 'Wrong and blank codes are refused', 'mfa'),
  'MFA-04': entry('medium', 'A code works once', 'mfa'),
  'MFA-05': entry('medium', 'An old code is refused', 'mfa'),
  'MFA-06': entry('critical', 'Guessing codes gets blocked', 'mfa'),
  'MFA-07': entry('high', 'A backup code works once', 'mfa'),
  'MFA-08': entry('high', 'Turning MFA off needs more than an open session', 'mfa'),

  'OAUTH-01': entry('high', 'Every sign-in sends a new state value', 'oauth'),
  'OAUTH-02': entry('critical', 'A callback with a forged state signs nobody in', 'oauth'),
  'OAUTH-03': entry('medium', 'Cancelling at the provider is handled cleanly', 'oauth'),
  'OAUTH-04': entry('high', 'A spoofed Host header cannot change the callback address', 'oauth'),

  'FORM-01': entry('high', 'The login form signs in and lands on the right page', 'loginForm'),
  'FORM-02': entry('high', 'Typed passwords are hidden', 'loginForm'),
  'FORM-03': entry('medium', 'A failed login shows an error', 'loginForm'),
  'FORM-04': entry('low', 'Submitting an empty form shows what is missing', 'loginForm'),
  'FORM-05': entry('medium', 'Password managers can fill the form', 'loginForm'),
  'FORM-06': entry('medium', 'The form works with the keyboard alone', 'loginForm'),
  'FORM-07': entry(
    'high',
    'The Back button shows nothing private after logout',
    'loginForm',
    'logout',
  ),
  'FORM-08': entry('medium', 'The login page passes the axe WCAG A and AA checks', 'loginForm'),
  'FORM-09': entry('low', 'The login page fits a 320 pixel screen', 'loginForm'),
  'FORM-10': entry('high', 'The password never ends up in a URL', 'loginForm'),
  'FORM-11': entry(
    'low',
    'Registration refuses a confirmation that does not match',
    'registerForm',
  ),

  'LOAD-01': entry('low', 'Login p95 stays inside the budget', 'performance'),
  'LOAD-02': entry('critical', 'Simultaneous logins never get mixed up', 'performance'),

  'RATE-01': entry('high', 'Repeated wrong passwords lock the account', 'accountLockout'),
  'RATE-02': entry('medium', 'A lockout does not reveal that the account exists', 'accountLockout'),
  'RATE-03': entry('low', 'A successful login resets the failure count', 'accountLockout'),
  'RATE-04': entry('high', 'One IP cannot spray guesses over many accounts', 'ipRateLimit'),
  'RATE-05': entry('high', 'Spoofed X-Forwarded-For does not get around the limit', 'ipRateLimit'),
});

export type CaseId = keyof typeof catalog;
export const isCaseId = (value: string): value is CaseId => Object.hasOwn(catalog, value);
export const caseIds: readonly CaseId[] = Object.keys(catalog).filter(isCaseId);
