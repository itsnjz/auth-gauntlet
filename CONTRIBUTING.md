# Contributing

Thanks for helping. The most useful contributions are attacks the suite does not try yet, and reports
of cases that pass or fail when they should not.

## Set up

```sh
pnpm install
pnpm exec playwright install chromium --only-shell
pnpm demo
```

## Add a case

1. Add an entry to `src/catalog.ts`. The title says what must be true, in one plain sentence.
2. Write the test in `tests/` with `authCase('YOUR-ID', ...)`.
3. Plant a bug in `demo/bugs.ts` and switch it on in `demo/server.ts` with `bug('your-bug')`. The bug
   should look like a mistake that people really make.
4. Run `pnpm prove your-bug` and read the message. The case must fail for the reason you intended.
5. Run the full checks:

```sh
pnpm format
pnpm lock
pnpm prove
pnpm run docs
pnpm lint
pnpm demo
```

Run `pnpm lock` before `pnpm demo`. The runner refuses to start when the tests differ from the lock.

To run one case while you work on it, use `GAUNTLET_PARTIAL=1 pnpm demo --grep ACC-18`.

The README and the repository description state how many cases and planted bugs there are. Update those
numbers when they change.

## What makes a good case

- It reaches the app only through the config, HTTP and web pages. It does not assume a framework.
- It cannot pass by accident. Show that the allowed action works before you check that the forbidden
  one does not. `pnpm prove` also runs everything against a server with no auth to find hollow passes.
- Its failure message says what the attacker got.

## Pull requests

Keep one change per pull request. Use [conventional commit](https://www.conventionalcommits.org)
titles such as `feat: add passkey cases`. AI-written code is fine if you have read it and run it.
