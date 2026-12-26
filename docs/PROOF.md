# Proof that the tests can fail

Written by `pnpm prove`. It starts the demo app once for each bug below and runs the cases
that should notice. A case counts only when it fails on an assertion.

This shows that a case can fail, for these bugs in this demo app. It does not show that the case
catches every form of the same mistake.

**115 bugs planted, 0 misses. 115 of 116 cases were seen to fail.**

The suite also runs against two servers with no auth at all, one that answers 200 to everything
and one that answers 404. No case should pass there. The 16 cases that expect a request without
a session to be refused also run against a demo app that answers 429 to every such request. A rate
limit is not a refusal, so none should pass there either. **Cases that passed: 0.**

Not proven here: WEB-04. The demo app runs over plain HTTP, so no planted bug can trip it.

| Bug | What it does | Cases |
| --- | --- | --- |
| `login-broken` | Login answers 200 but creates no session | LOGIN-01 failed |
| `any-password` | The password is never checked | LOGIN-02 failed |
| `unknown-email-welcome` | An unknown email is quietly given an account | LOGIN-03 failed |
| `password-of-anyone` | The password is compared with every account instead of one | LOGIN-04 failed |
| `blank-password` | A blank password skips the check | LOGIN-05 failed |
| `case-insensitive-password` | Passwords are lowercased before hashing | LOGIN-06 failed |
| `case-sensitive-email` | Email lookup is case-sensitive | LOGIN-07 failed |
| `object-password` | An object as password passes, as with a NoSQL { $ne: null } query | LOGIN-08 failed |
| `sql-injection` | The login query is built by joining strings | LOGIN-09 failed |
| `long-input-crash` | Very long input throws | LOGIN-10 failed |
| `mangled-password` | Login strips non-ASCII characters from the password | LOGIN-11 failed |
| `hash-in-profile` | The profile endpoint returns the whole user row | LEAK-01 failed |
| `stack-traces` | Errors are sent to the client with their stack | LEAK-02 failed |
| `secret-in-bundle` | The browser script contains a Stripe secret key | LEAK-03 failed |
| `env-served` | The web root contains .env | LEAK-04 failed |
| `login-names-problem` | Login says "No account with that email" | ENUM-01 failed |
| `login-timing` | No password hashing for unknown emails | ENUM-02 failed |
| `reset-names-problem` | Reset says "No account with that email" | ENUM-03 failed |
| `default-user` | No session falls back to the first user | SESS-01 failed |
| `logout-cookie-only` | Logout only clears the cookie | SESS-02 failed |
| `session-fixation` | Login adopts the session id it was sent | SESS-03 failed |
| `same-token` | Every login of a user gets the same token | SESS-04 failed |
| `junk-token` | A token that fails to parse is treated as valid | SESS-05 failed |
| `readable-cookie` | The session cookie has no HttpOnly | SESS-06 failed |
| `change-keeps-sessions` | Password change leaves sessions open | SESS-07 failed |
| `change-without-current` | Password change ignores the current password | SESS-08 failed |
| `immortal-session` | The session expiry is never checked | SESS-09 failed |
| `one-session` | A new login ends the older session | SESS-10 failed |
| `disabled-login` | Login does not look at the disabled flag | SESS-11 failed |
| `disabled-session` | Open sessions ignore the disabled flag | SESS-12 failed |
| `public-cache` | Private pages are sent with Cache-Control: public | SESS-13 failed, FORM-07 failed |
| `remember-ignored` | "Remember me" does nothing | SESS-14 failed |
| `client-side-guard` | The page is sent to everyone and a script does the redirect | ACC-01 failed |
| `guard-exact-path` | The guard compares the raw path, the router is more forgiving | ACC-02 failed, ACC-09 failed |
| `trusts-middleware-header` | x-middleware-subrequest skips the guard, as in CVE-2025-29927 | ACC-03 failed |
| `trusts-role-header` | x-user-role from the client is believed | ACC-03 failed, ACC-09 failed |
| `rsc-payload` | The React Server Component payload has no guard | ACC-03 failed, ACC-09 failed |
| `guard-get-only` | The guard only runs for GET | ACC-04 failed, ACC-09 failed |
| `any-bearer` | Any Authorization header counts as signed in | ACC-05 failed |
| `trusts-flag-cookie` | The cookie isLoggedIn=true opens the app | ACC-06 failed |
| `cookie-presence` | The guard checks that a session cookie exists, not that it is valid | ACC-18 failed |
| `user-id-parameter` | The profile endpoint reads ?userId= | ACC-07 failed |
| `admin-unchecked` | Admin routes only check for a session | ACC-08 failed |
| `register-role` | Registration saves the whole request body | ACC-10 failed |
| `profile-role` | Profile update saves the whole request body | ACC-11 failed |
| `stale-role` | The role is read from the token, not the database | ACC-12 failed |
| `idor-read` | Notes are loaded by id without checking the owner | ACC-13 failed |
| `idor-write` | Notes are updated without checking the owner | ACC-14 failed |
| `idor-delete` | Notes are deleted without checking the owner | ACC-15 failed |
| `list-everything` | The list query has no owner filter | ACC-16 failed |
| `public-notes` | The notes API was never put behind the guard | ACC-17 failed |
| `no-samesite` | The cookie is sent on cross-site posts | WEB-01 failed, SESS-06 failed |
| `cors-reflect` | CORS allows whatever origin asks | WEB-02 failed |
| `framable` | No X-Frame-Options and no frame-ancestors | WEB-03 failed |
| `open-redirect` | ?next= is followed anywhere | WEB-05 failed |
| `next-ignored` | ?next= is ignored | WEB-06 failed |
| `reflected-xss` | ?error= is written into the page as HTML | WEB-07 failed |
| `stored-xss` | The user name is written into the page as HTML | WEB-08 failed |
| `jwt-none` | The token header may choose alg "none" | JWT-01 failed |
| `jwt-unverified` | The token is decoded but never verified | JWT-02 failed |
| `jwt-weak-secret` | The signing secret is "secret" | JWT-03 failed |
| `jwt-hash` | The token payload contains the password hash | JWT-04 failed |
| `jwt-forever` | The token has no exp claim | JWT-05 failed |
| `register-lost` | Registration answers 201 but saves nothing | REG-01 failed |
| `register-overwrites` | Registering a taken email replaces its password | REG-02 failed |
| `case-variant-account` | ANA@example.com and ana@example.com are two accounts | REG-03 failed |
| `short-password` | Only the browser checks the minimum length | REG-04 failed |
| `minimum-off-by-one` | The minimum length itself is refused | REG-05 failed |
| `bcrypt-truncation` | Only the first 72 characters are hashed | REG-06 failed |
| `no-maximum` | There is no maximum password length | REG-07 failed |
| `common-passwords` | password123 is allowed | REG-08 failed |
| `any-email` | The email format is not checked | REG-09 failed |
| `blank-registration` | Blank fields are accepted | REG-10 failed |
| `signup-race` | The duplicate check and the insert can interleave | REG-11 failed |
| `unverified-login` | Login ignores the unverified flag | MAIL-01 failed |
| `any-verification` | Any verification token is accepted | MAIL-02 failed |
| `reset-keeps-old` | The old password keeps working | RESET-01 failed |
| `reset-reusable` | Reset tokens are never used up | RESET-02 failed |
| `reset-any-token` | A blank reset token matches the latest one | RESET-03 failed |
| `reset-immortal` | The reset expiry is never checked | RESET-04 failed |
| `reset-older-valid` | Older reset links stay valid | RESET-05 failed |
| `reset-keeps-sessions` | A reset leaves sessions open | RESET-06 failed |
| `reset-host` | The mail link is built from X-Forwarded-Host | RESET-07 failed |
| `reset-in-response` | A leftover debug field returns the token | RESET-08 failed |
| `reset-guessable` | The reset token is a six-digit number | RESET-09 failed |
| `reset-short-password` | A reset skips the password rules | RESET-10 failed |
| `mfa-broken` | Correct codes are refused | MFA-01 failed |
| `mfa-optional` | A half-finished login is a full session | MFA-02 failed |
| `mfa-any-code` | Any code is accepted | MFA-03 failed |
| `mfa-replay` | Used codes are not remembered | MFA-04 failed |
| `mfa-wide-window` | Codes stay valid for far too long | MFA-05 failed |
| `mfa-unlimited` | Wrong codes are never counted | MFA-06 failed |
| `backup-reusable` | Backup codes are not used up | MFA-07 failed |
| `mfa-disable-freely` | MFA can be turned off with no password | MFA-08 failed |
| `oauth-no-state` | No state is sent to the provider | OAUTH-01 failed |
| `oauth-state-unchecked` | The callback never compares the state | OAUTH-02 failed |
| `oauth-cancel-crash` | Cancelling causes a 500 | OAUTH-03 failed |
| `oauth-host` | redirect_uri is built from X-Forwarded-Host | OAUTH-04 failed |
| `lands-nowhere` | A successful login stays on the login page | FORM-01 failed |
| `visible-password` | The password field is a text field | FORM-02 failed |
| `silent-error` | A failed login shows nothing | FORM-03 failed |
| `silent-empty-form` | An empty form fails without a message | FORM-04 failed |
| `no-autocomplete` | The fields have no autocomplete attributes | FORM-05 failed |
| `div-button` | The submit button is a clickable &lt;div> | FORM-06 failed |
| `low-contrast` | Light grey text on white | FORM-08 failed |
| `fixed-width` | The form is 600 pixels wide on every screen | FORM-09 failed |
| `form-get` | The form has no method, so it submits as GET | FORM-10 failed |
| `confirmation-ignored` | The confirmation field is never compared | FORM-11 failed |
| `slow-login` | Login takes three seconds | LOAD-01 failed |
| `shared-current-user` | The current user is kept in a module variable | LOAD-02 failed |
| `no-lockout` | Accounts never lock | RATE-01 failed |
| `lockout-reveals` | Only real accounts show the lockout message | RATE-02 failed |
| `lockout-never-resets` | Old failures count forever | RATE-03 failed |
| `no-ip-limit` | There is no limit per IP address | RATE-04 failed |
| `trusts-forwarded-for` | The limiter takes the IP from X-Forwarded-For | RATE-05 failed |
