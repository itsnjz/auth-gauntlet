# Integration guide

How to fit Auth Gauntlet to apps that the basic steps in the [README](../README.md#use-it-on-your-app)
do not cover.

## Keep your own build working

The suite is TypeScript that Node runs directly, so its imports end in `.ts`. A host project that
type-checks every `.ts` file rejects those imports. Exclude the folder in your app's `tsconfig.json`:

```json
{
  "exclude": ["node_modules", "auth-gauntlet"]
}
```

If your own linter or test runner picks up `*.spec.ts` files, exclude the folder there too.

You can also keep the suite in a separate checkout and point `baseURL` at your app. Then nothing in your
build changes, but you have to set up review and CI for that checkout.

## Apps with no login endpoint

If login is a server action or another form post that is hard to call directly, use the form:

```ts
import { loginWithForm } from './src/form-login.ts';

login: loginWithForm('/login'),
```

Every login then opens a browser page, so a run takes several minutes. Two cases are not testable this
way: WEB-04 on an HTTP address, and LOGIN-08, because a form can send only text. SESS-06 cannot see the
`Set-Cookie` header here, so it accepts a cookie that does not name its `SameSite` value.

Also use `loginWithForm` when JavaScript in the browser sets the session cookie. A plain HTTP login never
sees that cookie.

## Bearer tokens

Tell the suite how to read the token from the login reply:

```ts
session: { kind: 'bearer', readToken: (reply) => JSON.parse(reply.body).accessToken },
```

The suite then sends `Authorization: Bearer <token>` wherever it would send the cookie.

Bearer mode is not part of the proof or of CI. In one trial, a correct app that accepted only bearer
tokens had 104 passed, 4 not testable and 8 failed. The 8 failures were limits of the suite:

- WEB-01, WEB-05, WEB-06, WEB-08, FORM-01, FORM-06 and FORM-07 sign in through a page, and then look for
  a session cookie in the browser. They fail when your front end keeps the token somewhere else.
- OAUTH-02 looks for a session cookie after the callback.

Waive those cases with that reason, and check by hand what they cover. The 4 cases that are not testable
are SESS-03, SESS-06 and SESS-14, which are about cookies, and WEB-04, because the trial used HTTP.

## Hosted login providers

Nobody has tried the suite with a hosted provider such as Auth0, Clerk or Cognito yet.

**Warning:** the host check covers only `baseURL`. If your `login` function calls the provider's API, or
your login form posts to it, the provider receives the wrong passwords, the injection payloads and the
bursts of requests. Read the provider's rules on security testing before you run anything. Use a
development tenant, never the production one.

The suite also has to create, expire and suspend accounts. With a hosted provider, `provisionUser`,
`sessionExpiry` and `accountDisable` have to use its admin API, because the data is not in your database.

The access cases (`ACC-`) attack your own pages and APIs. They are the most useful part here, because the
provider does not write your middleware.

## Test controls

Some cases need to expire a session, read a mail or change a role. Do this from the config, with a
database query or a local mail catcher. The
[Next.js example](../examples/nextjs-better-auth/gauntlet.config.ts) does all of it with SQLite.

Do not copy the `/__test` endpoints from the demo app. They let anyone change any account, and the demo
gets away with it only because nobody deploys it.

## Rate limits and `clientHeaders`

The suite makes many failed logins, so your rate limiter must see each test client as a different
visitor. `clientHeaders` gives each test client a made-up IP address:

```ts
clientHeaders: (ip) => ({ 'x-forwarded-for': ip }),
```

If your app limits every request and not only logins, raise that limit for the test run. Some cases send
dozens of requests as one user. When the app answers 429 or 503, the case fails and says that it proved
nothing, because a blocked request never reached the access check. A limiter that answers 403 looks like
a real refusal, and the suite cannot tell the difference.

An app that believes this header from anyone has no working rate limit. Read the client IP from a header
that your production proxy always overwrites, and choose that header through configuration. The Next.js
example uses an environment variable, `CLIENT_IP_HEADER`, and refuses to serve requests without it.

## HTTPS

On an HTTP address, WEB-04 is not testable, and SESS-06 does not check the `Secure` cookie flag. To cover
both, also run the suite against an HTTPS test deployment:

```sh
GAUNTLET_BASE_URL=https://staging.example.com GAUNTLET_ALLOW_HOST=staging.example.com pnpm test
```

WEB-04 sends its HTTP request to port 80 of the same host.

Use a certificate that both Node and your system trust. With any other certificate, the requests or the
browser cases fail. For a private certificate authority, set `NODE_EXTRA_CA_CERTS` for Node, and add it
to the trust store of your system for Chromium.

## Waive a case

When you accept a failure for now, name the case and give the reason. A reason needs at least 10
characters:

```ts
export default defineConfig({
  // ...
  waive: {
    'MFA-04': 'Waiting for https://github.com/better-auth/better-auth/pull/13538',
  },
});
```

The report prints every waiver. Use `notApplicable('...')` when the app does not have the feature at all.

## Update your copy

1. Read what changed in the [releases](https://github.com/itsnjz/auth-gauntlet/releases). The version you
   have is in `auth-gauntlet/package.json`.
2. Replace the folder with the new version. Keep your `gauntlet.config.ts`, any files it imports, and
   your `.env`.
3. Run `pnpm install` and `pnpm test`. A new version may add a feature to the config. The run stops and
   names it until you decide about it.
4. Review the diff of `gauntlet.lock.json` like any other change to the tests.
