# Rules for coding agents

This folder checks whether the app's authentication is safe. It exists because the person who owns
the app does not want to take an agent's word for it.

## Never do this

- Do not edit anything in `src/`, `tests/` or `scripts/`, or `gauntlet.lock.json`, to make a run pass.
- Do not run `pnpm lock`. Only a person approves changes to the tests.
- Do not add a `waive` entry, and do not mark a feature `notApplicable`, unless the person agreed to
  that exact line. Tell them which cases it turns off.
- Do not weaken a marker, a path or a limit in `gauntlet.config.ts` to get past a failure.
- Do not add behaviour to the app that only runs when it sees test traffic. Choosing the client IP
  header through configuration, as docs/INTEGRATION.md describes, is fine.
- Do not report success from a filtered run, with `GAUNTLET_PARTIAL=1`, or with another reporter.

## Setting up the config

1. Read the app's auth code, middleware, routes and database schema.
2. Fill in `gauntlet.config.ts`. List every protected page and endpoint, not a sample.
3. For each feature, describe it when the app has it. When it does not, ask the person before you
   write `notApplicable`.
4. Use database updates for test controls such as "expire this session". Do not add public endpoints.
   Copy the pattern from `examples/nextjs-better-auth/`, not the `/__test` endpoints in `demo/`.
5. If login goes to another host, such as Auth0 or Clerk, stop and ask the person. The host check
   covers only `baseURL`, so the attacks would go to that provider.

## When a case fails

1. Read the failure in `gauntlet-report/report.md`, then find the case in `docs/TEST-CASES.md`.
2. Fix the cause in the app.
3. Run the whole suite again with `pnpm test`.
4. If you think the case is wrong for this app, stop and explain why. Do not work around it.

## Reporting back

Give the last summary line of the full run, word for word. List every waived, not applicable and not
testable case with its reason.

## Working on Auth Gauntlet itself

These rules change when the task is to improve this repository. Every new case needs an entry in
`src/catalog.ts`, a planted bug in `demo/bugs.ts`, and a clean `pnpm demo` and `pnpm prove`.
