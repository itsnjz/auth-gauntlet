# Auth Gauntlet

[![CI](https://github.com/itsnjz/auth-gauntlet/actions/workflows/ci.yml/badge.svg)](https://github.com/itsnjz/auth-gauntlet/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

One authentication test suite for any web app. You describe your app in one file. It tries 116 ways
to break the login, the sessions and the access rules.

It was made for apps where an AI wrote the auth code, so it is built on two ideas:

- **Silence is a failure.** Every case must pass, fail, or be switched off with a written reason.
  A deleted, filtered or forgotten test makes the run fail.
- **Tests have to be tested.** The repository includes a demo app that can be started with any of 115
  planted bugs. Each bug is caught by the case that should catch it. See [the proof](docs/PROOF.md).

## Try it in two minutes

You need Node 22.18 or newer and pnpm.

```sh
git clone https://github.com/itsnjz/auth-gauntlet
cd auth-gauntlet
pnpm install
pnpm exec playwright install chromium --only-shell
pnpm demo
```

Now break something and watch it get caught:

```sh
pnpm prove cookie-presence
```

```
ACC-18    cookie-presence: caught. Error: these requests returned "Your balance is" from /dashboard
```

That bug is middleware that checks whether a session cookie exists, but not whether it is valid. It
passes the usual "is this page protected?" test.

## Use it on your app

The suite talks to your app over HTTP and through a browser, so the framework and the language do not
matter.

1. Copy this repository into your project, for example as `auth-gauntlet/`, and delete its `.git`
   folder. If your project is a pnpm workspace, install with `pnpm install --ignore-workspace`.
2. Start a **production build** of your app with a **throwaway database**. The suite creates users,
   locks accounts and changes passwords.
3. Fill in [`gauntlet.config.ts`](gauntlet.config.ts). Everything starts as `undecided`, and undecided
   features fail.
4. Run `pnpm test`, then read `gauntlet-report/report.md`.

Three complete configs to copy from:

| Config                                                                        | App                                                             |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------- |
| [demo/gauntlet.config.ts](demo/gauntlet.config.ts)                            | Plain Node server with every feature turned on                  |
| [demo/form-login.config.ts](demo/form-login.config.ts)                        | No login endpoint, so every login goes through the form         |
| [examples/nextjs-better-auth](examples/nextjs-better-auth/gauntlet.config.ts) | Next.js App Router with Better Auth. Run it with `pnpm example` |

### Let an agent write the config

Paste this into your coding agent:

> Read auth-gauntlet/AGENTS.md and follow it. Then read this app's auth code, middleware, routes and
> database schema, and fill in auth-gauntlet/gauntlet.config.ts. List every protected page and
> endpoint. Ask me before you mark anything notApplicable or add a waiver. Run `pnpm test` in
> auth-gauntlet and show me the summary line and every failure. Do not fix anything yet.

### Requirements for your app

- One endpoint that returns the signed-in user's email. Most auth libraries have one.
- A way for your rate limiter to see test clients as different visitors, through `clientHeaders`.
  Without it, your limiter blocks the suite, and the suite tells you so.
- A way to read reset and verification mails, such as a local mail catcher or a database query.

## What it checks

| Area          | Examples                                                                                                |
| ------------- | ------------------------------------------------------------------------------------------------------- |
| Bypasses      | Path tricks, `x-middleware-subrequest` (CVE-2025-29927), RSC payloads, other HTTP methods, fake cookies |
| Access        | Reading, changing and deleting other users' data, becoming an admin through extra fields                |
| Login         | SQL injection, objects as passwords, blank credentials, account enumeration by text and by timing       |
| Sessions      | Logout on the server, fixation, expiry, cookie flags, caching, JWT forgery and weak secrets             |
| Reset and MFA | Link reuse, forged tokens, Host header poisoning, skipping the code step, guessing codes                |
| Web           | CSRF from another site, CORS, open redirects, XSS, clickjacking, secrets in the browser bundle          |
| Form          | Keyboard use, password managers, WCAG checks with axe, small screens, passwords in URLs                 |
| Load          | Simultaneous logins that swap users, sign-up races, lockout, IP limits                                  |

The full list is in [docs/TEST-CASES.md](docs/TEST-CASES.md).

## Keep an agent from cheating

Nothing in a repository can stop an agent that can edit every file. These steps make cheating visible:

- `gauntlet.lock.json` holds a hash of every test. `pnpm test` refuses to run when one was changed.
- Every `notApplicable` and every waiver needs a reason, and the report prints all of them.
- A run with missing cases exits with an error, even if everything that ran passed.

The part that enforces it is a person. Require your review for these files in `.github/CODEOWNERS`,
and turn on "Require review from Code Owners" for your main branch:

```
/auth-gauntlet/    @your-name
/.github/          @your-name
```

Then run `pnpm test` in CI and make that check required.

## What it does not check

A green run means these 116 attacks failed. It does not mean the app is secure.

- **WEB-04** (HTTPS and HSTS) only runs against an HTTPS address. It is the one case without a planted
  bug behind it.
- **Not automated:** passkeys, CAPTCHA, SMS delivery, "remember this device", logout at an SSO
  provider, and how passwords are stored. [docs/ARTICLE-COVERAGE.md](docs/ARTICLE-COVERAGE.md) lists
  what to check by hand.
- **Not in scope:** load testing, DDoS, and bugs in business logic.
- **Session cookies set by browser JavaScript** need `loginWithForm`. The plain HTTP login cannot see
  them.

## Only test what you own

The suite attacks its target. It refuses any host that is not your own machine until you set
`GAUNTLET_ALLOW_HOST` to that exact host name. Do not point it at production or at someone else's site.

## Commands

| Command        | What it does                                                       |
| -------------- | ------------------------------------------------------------------ |
| `pnpm test`    | Runs the suite against your app                                    |
| `pnpm demo`    | Runs it against the correct demo app                               |
| `pnpm example` | Builds and tests the Next.js example                               |
| `pnpm prove`   | Plants all bugs, one at a time, and checks that each one is caught |
| `pnpm lock`    | Accepts changes to the tests. For people, not agents               |

To run a few cases, use `GAUNTLET_PARTIAL=1 pnpm test --grep "SESS-|JWT-"`.

## Contributing

New attacks and reports of wrong results are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how
to add a case. To report a security problem in this project, see [SECURITY.md](SECURITY.md).

## Credits

The starting point was two articles, [Katalon's login page test cases][katalon] and
[GeeksforGeeks' registration and login test cases][gfg]. All 193 scenarios in them are
[accounted for](docs/ARTICLE-COVERAGE.md). This project is not affiliated with either.

MIT licensed.

[katalon]: https://katalon.com/resources-center/blog/test-cases-for-login-page
[gfg]: https://www.geeksforgeeks.org/software-testing/test-cases-for-registration-and-login-page/
