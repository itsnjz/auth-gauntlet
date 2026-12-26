# Auth Gauntlet

[![CI](https://github.com/itsnjz/auth-gauntlet/actions/workflows/ci.yml/badge.svg)](https://github.com/itsnjz/auth-gauntlet/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**AI can write your authentication code. AI can write your tests. But who tests the tests?**

Auth Gauntlet is a ready-made test suite for the login, sessions and access rules of a web app. You
describe your app in one config file. The suite then attacks the running app over HTTP and in a
browser, and reports what got through.

A test that has never failed proves little. So this repository also contains a demo app with bugs you
can switch on, and each bug has to make the right test fail.

|                                          |                                                                   |
| ---------------------------------------- | ----------------------------------------------------------------- |
| Test cases                               | 116                                                               |
| Planted bugs                             | 115, all caught                                                   |
| Cases proven to fail when they must      | 115 of 116. The exception is [WEB-04](#limits-and-exceptions)     |
| Cases that pass on a server with no auth | 0, because a real sign-in has to work first                       |
| Apps it has been run against             | A plain Node server, and Next.js with Better Auth. Both run in CI |

The bugs and the cases do not pair up one to one. Six bugs each target two cases, and three cases
have more than one bug. [docs/PROOF.md](docs/PROOF.md) lists every bug and the case that caught it.

## Quick start

You need Node 22.18 or newer, and pnpm. This runs the suite against the demo app, not against yours.

```sh
git clone https://github.com/itsnjz/auth-gauntlet
cd auth-gauntlet
pnpm install
pnpm exec playwright install chromium --only-shell
pnpm demo
```

`pnpm demo` takes about a minute. The last lines show 115 passed and 1 not testable, because the demo
runs without HTTPS.

Now plant a bug and watch a case catch it:

```sh
pnpm prove cookie-presence
```

```
ACC-18    cookie-presence: caught. Error: these requests returned "Your balance is" from /dashboard
```

To test your own app, go to [Use it on your app](#use-it-on-your-app).

## A bug that ordinary tests miss

This is the bug you just planted. It is middleware that checks whether a session cookie exists, and
never checks whether the session is real. In Next.js it looks like this:

```ts
if (!request.cookies.has('session')) {
  return NextResponse.redirect(new URL('/login', request.url));
}
```

The usual test opens `/dashboard` without a cookie and expects to be sent to the login page. That test
passes. So does a test that signs in first and expects to see the dashboard.

Anyone who sends `Cookie: session=x` also sees the dashboard.

In this suite, ACC-01 is the usual test, and it passes with this bug planted. ACC-18 sends made-up
session tokens, and it fails.

## Why auth tests give false confidence

- **They test the honest user.** Auth breaks on the requests that no honest user sends, such as a reset
  link used twice or a password sent as an object.
- **"Access denied" can pass for the wrong reason.** If nobody can sign in, every "is refused" test
  passes. Early versions of this suite had cases that passed against a server with no auth at all. Now a real account has to sign in before those cases count.
- **Nobody has seen them fail.** A test with a typo in its path or its expected text can stay green for
  years.

AI coding agents make each of these more likely. When one agent writes both the code and the tests, a
wrong assumption can end up in both, and the tests confirm it. An agent that is told to make the tests
pass can also change the tests.

Auth Gauntlet was written for that situation. The attacks do not come from the agent that wrote your
code, and the suite reports attempts to go around it. Most of this suite was also written with an AI
agent, which is why the proof is a command you can run and not a promise.

## How it differs from other tools

| Tool                         | What it is good at                                   | What this suite adds or lacks                                                                 |
| ---------------------------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Unit and integration tests   | Your own logic, fast, on every change                | Adds attacks on the running app, through the real middleware, router and cookies              |
| Playwright on its own        | Driving a browser and HTTP                           | Built on Playwright. Adds the auth cases, so you write a config and not the tests             |
| Scanners such as ZAP         | Broad checks of a whole site for known patterns      | Narrower. Knows your flows, so it can check that a reset link works once or a logout is final |
| Penetration tests and audits | Human judgement, business logic, unexpected problems | Does not replace them. Catches known mistakes earlier, and again on every change              |

## How it works

1. You describe the app in `gauntlet.config.ts`: how to sign in, which pages are protected, and which
   features exist.
2. `pnpm test` compares every test file with the hashes in `gauntlet.lock.json`, and type-checks your
   config.
3. A new account signs in. If that fails, the cases that depend on it fail too.
4. The cases run one at a time against your app. They use raw HTTP requests for most attacks, and
   headless Chromium for forms, cookies and cross-site requests.
5. The reporter compares the results with the catalog of 116 cases and writes
   `gauntlet-report/report.md`.

| Path                                   | What is in it                                                  |
| -------------------------------------- | -------------------------------------------------------------- |
| [`src/catalog.ts`](src/catalog.ts)     | Every case, with its severity and the features it needs        |
| [`src/config.ts`](src/config.ts)       | The types for the config file                                  |
| [`src/reporter.ts`](src/reporter.ts)   | Accounts for every case, and fails the run when one is missing |
| `tests/`                               | The cases                                                      |
| `demo/`                                | The demo app and its planted bugs                              |
| [`scripts/prove.ts`](scripts/prove.ts) | Plants each bug and checks that the case meant for it fails    |

### Planted bugs

Mutation testing checks a test suite by breaking the code on purpose. If the tests still pass, they
missed something. Tools such as Stryker make many small changes to your code automatically.

This project uses a handmade version of that idea, also called fault seeding. Each of the 115 bugs is a
mistake that someone could really make, written by hand into the demo app. `pnpm prove` starts the demo
app once per bug and runs the cases that should notice. A case counts only when it fails on an
assertion, not when it crashes.

The proof shows that the cases can fail. It says nothing about your app's own tests, and it does not
mean that a case catches every form of a mistake. The same project wrote the bugs and the cases, so
[a bug that slips through](https://github.com/itsnjz/auth-gauntlet/issues/new/choose) is worth
reporting.

### What each result means

| Result         | Meaning                                                                       | Fails the run |
| -------------- | ----------------------------------------------------------------------------- | ------------- |
| Passed         | The app did what the case requires                                            | No            |
| Failed         | It did not, or nobody has decided about a feature that the case needs         | Yes           |
| Did not run    | The case is missing from the results                                          | Yes           |
| Waived         | Your config accepts this one case, with a reason                              | No            |
| Not applicable | Your config says the app does not have the feature, with a reason             | No            |
| Not testable   | The case cannot run on this target, such as an HTTPS check on an HTTP address | No            |

The report lists everything that did not pass, with its reason. Read that list as well as the failures.

## How it notices missing, changed or skipped tests

| What someone does                                                     | What `pnpm test` does                                  |
| --------------------------------------------------------------------- | ------------------------------------------------------ |
| Edits, adds or deletes a `.ts` file in `src/`, `tests/` or `scripts/` | Refuses to start, and names the file                   |
| Deletes a test and updates the lock                                   | Fails: 1 of 116 cases did not run                      |
| Runs some cases with `--grep`                                         | Fails, unless `GAUNTLET_PARTIAL=1` is set in the shell |
| Swaps the reporter with `--reporter`                                  | Fails: no report was written                           |
| Leaves a feature undecided in the config                              | Fails the cases that need it                           |
| Turns off a feature or waives a case                                  | Runs, and prints the reason in the report              |

Nothing in a repository can stop someone who can edit every file. These still get through:

- Emptying a test, or removing a case from both `src/catalog.ts` and `tests/`, and then running
  `pnpm lock`. The change shows up in the diff of `gauntlet.lock.json`.
- Editing `scripts/run.ts` or `scripts/lock.ts` so that they stop checking.
- Replacing the `test` script in `package.json`, which the lock does not cover.
- Leaving a page out of `protectedRoutes`. The suite tests only the routes you list.

So a person has to review the changes. Require your review for these files in `.github/CODEOWNERS`, and
turn on "Require review from Code Owners" for your main branch:

```
/auth-gauntlet/    @your-name
/.github/          @your-name
```

Then run `pnpm test` in CI and make that check required. The CI machine needs the browser too:
`pnpm exec playwright install --with-deps --only-shell chromium`.

## Use it on your app

**Before you start:** the suite creates users, locks accounts, changes passwords and sends injection
payloads. Use a throwaway database, never production.

1. Copy this repository into your project as `auth-gauntlet/`, and delete its `.git` folder.
2. If your project's `tsconfig.json` includes `**/*.ts`, as the Next.js default does, add
   `"auth-gauntlet"` to its `exclude` list. Without this, `next build` fails.
3. Start a production build of your app.
4. In `auth-gauntlet/`, run `pnpm install` and
   `pnpm exec playwright install chromium --only-shell`. In a pnpm workspace, use
   `pnpm install --ignore-workspace`.
5. Fill in [`gauntlet.config.ts`](gauntlet.config.ts). Every feature starts as `undecided`, and its
   cases fail until you describe it or mark it `notApplicable` with a reason.
6. Run `pnpm test`, then read `gauntlet-report/report.md`.

Your app needs three things:

- An endpoint that returns the signed-in user's email. Most auth libraries have one.
- A way for your rate limiter to see test clients as different visitors, through `clientHeaders`.
  Without it, your limiter blocks the logins, and the suite tells you so.
- A way to read reset and verification mails, if you have them, such as a local mail catcher or a
  database query.

[docs/INTEGRATION.md](docs/INTEGRATION.md) covers bearer tokens, hosted login providers, HTTPS, waivers
and updates.

### Supported authentication

| Mechanism                                | Status                                                                           |
| ---------------------------------------- | -------------------------------------------------------------------------------- |
| Email and password with a session cookie | Works. Runs in CI against both apps                                              |
| JWT in a session cookie                  | Works. Runs in CI against the demo app                                           |
| TOTP codes and backup codes              | Works. Runs in CI against both apps. The Next.js example waives one case, MFA-04 |
| OAuth sign-in                            | Works against a stubbed provider in the demo app. Not tried with a real provider |
| Login form with no login endpoint        | Works through `loginWithForm`. Not in CI                                         |
| Bearer tokens                            | Partly. Cases that sign in through a page need a cookie. Not in CI               |
| Hosted login, such as Auth0 or Clerk     | Not tried. [Read this first](docs/INTEGRATION.md#hosted-login-providers)         |
| Passkeys, SMS codes, magic links, SAML   | No cases                                                                         |

The suite needs no particular framework or language, because it only sees HTTP and web pages. It has
been run against the demo app and the Next.js example, apart from one trial with bearer tokens. Expect some work in the config for anything else, and
[tell us what broke](https://github.com/itsnjz/auth-gauntlet/issues/new/choose).

### Configs to copy from

| Config                                                                        | App                                                             |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------- |
| [demo/gauntlet.config.ts](demo/gauntlet.config.ts)                            | Plain Node server with every feature turned on                  |
| [demo/form-login.config.ts](demo/form-login.config.ts)                        | No login endpoint, so every login goes through the form         |
| [examples/nextjs-better-auth](examples/nextjs-better-auth/gauntlet.config.ts) | Next.js App Router with Better Auth. Run it with `pnpm example` |

The Next.js example is the better model for a real app. It uses database updates to expire sessions and
read mails. The demo uses open `/__test` endpoints for that, which a real app must not have.

### Let an agent write the config

Paste this into your coding agent:

> Read auth-gauntlet/AGENTS.md and follow it. Then read this app's auth code, middleware, routes and
> database schema, and fill in auth-gauntlet/gauntlet.config.ts. List every protected page and
> endpoint. Ask me before you mark anything notApplicable or add a waiver. Run `pnpm test` in
> auth-gauntlet and show me the summary line and every failure. Do not fix anything yet.

## What it checks

| Area          | Examples                                                                                                |
| ------------- | ------------------------------------------------------------------------------------------------------- |
| Bypasses      | Path tricks, `x-middleware-subrequest` (CVE-2025-29927), RSC payloads, other HTTP methods, fake cookies |
| Access        | Reading, changing and deleting other users' data, becoming an admin through extra fields                |
| Login         | SQL injection, objects as passwords, blank credentials, account enumeration by text and by timing       |
| Sessions      | Logout on the server, fixation, expiry, cookie flags, caching, JWT forgery and weak secrets             |
| Reset and MFA | Link reuse, forged tokens, Host header poisoning, skipping the code step, guessing codes                |
| Web           | CSRF from another site, CORS, open redirects, XSS, clickjacking, secrets in the login page's scripts    |
| Form          | Keyboard use, password managers, WCAG checks with axe, small screens, passwords in URLs                 |
| Load          | Simultaneous logins that swap users, sign-up races, lockout, IP limits                                  |

Most cases are attacks. Some check that honest use works, that the form is accessible, or that login is
fast enough. [docs/TEST-CASES.md](docs/TEST-CASES.md) lists all 116.

## Limits and exceptions

A green run means that the cases that ran found nothing. It does not mean that the app is secure, and it
does not replace a security review.

- **WEB-04 has no planted bug.** It checks that HTTP redirects to HTTPS and that HSTS is on. The demo
  app runs over plain HTTP, so there the case is reported as not testable. By hand, against a local
  HTTPS proxy, it passed on a correct setup and failed without the redirect and without HSTS.
- **The `Secure` cookie flag is checked only over HTTPS.** SESS-06 passes on an HTTP address without
  looking at that flag. Run the suite against an HTTPS test deployment as well.
- **Some rate limits still look like a refusal.** A case fails when the app answers 429 or 503 to a page
  request, a login, a registration, or an access attempt. In the password reset, email verification and
  MFA cases, a limited form submission can still pass as a refusal. So can a limiter that answers 403.
- **Some cases can pass without the full check.** WEB-08 (a script in the user name) passes when the new
  account cannot sign in, since an app may refuse that name. FORM-10 (passwords in URLs) skips its
  second half when the form needs JavaScript.
- **Chromium only.** Firefox and WebKit are not used.
- **Not automated:** passkeys, CAPTCHA, SMS delivery, "remember this device", logout at an SSO provider,
  and how passwords are stored. [docs/ARTICLE-COVERAGE.md](docs/ARTICLE-COVERAGE.md) lists what to check
  by hand.
- **Not in scope:** load testing, DDoS, and bugs in business logic.

Not done yet, and good places to contribute: a planted bug for WEB-04 behind HTTPS, a bearer token app
in CI, and a config for a hosted login provider.

## Only test what you own

The suite refuses a `baseURL` that is not your own machine until you set `GAUNTLET_ALLOW_HOST` to that
exact host name. It checks only `baseURL`. If a function in your config calls another host, the attacks
go there too. Do not point it at production or at someone else's service.

## Commands

| Command        | What it does                                                       |
| -------------- | ------------------------------------------------------------------ |
| `pnpm test`    | Runs the suite against your app                                    |
| `pnpm demo`    | Runs it against the correct demo app                               |
| `pnpm example` | Builds and tests the Next.js example                               |
| `pnpm prove`   | Plants all bugs, one at a time, and checks that each one is caught |
| `pnpm lock`    | Accepts changes to the tests. For people, not agents               |

To run a few cases, use `GAUNTLET_PARTIAL=1 pnpm test --grep "SESS-|JWT-"`. In PowerShell, run
`$env:GAUNTLET_PARTIAL = '1'` first.

## Contributing

New attacks and reports of wrong results are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how
to add a case. To report a security problem in this project, see [SECURITY.md](SECURITY.md).

## Credits

The starting point was two articles, [Katalon's login page test cases][katalon] and
[GeeksforGeeks' registration and login test cases][gfg]. All 193 scenarios in them are
[accounted for](docs/ARTICLE-COVERAGE.md). This project is not affiliated with either.

## License

[MIT](LICENSE)

[katalon]: https://katalon.com/resources-center/blog/test-cases-for-login-page
[gfg]: https://www.geeksforgeeks.org/software-testing/test-cases-for-registration-and-login-page/
