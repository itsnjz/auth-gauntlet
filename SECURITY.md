# Security policy

## Report a problem in Auth Gauntlet

Use [private vulnerability reporting](https://github.com/itsnjz/auth-gauntlet/security/advisories/new).
Please do not open a public issue for it.

Things worth reporting include a way to make the suite attack a host that was not allowed, and a way
to run code through a target's responses.

The host check covers only `baseURL`. A function in your own config can call any host, and that is a
known limit, not a vulnerability. The same goes for the lock: anyone who can edit the repository can
update it. The README explains why a person has to review changes.

A case that misses a bug is not a vulnerability in this project. Open a normal issue for it, so that
others can see the gap.

The demo app in `demo/` is insecure on purpose when it is started with `DEMO_BUG`, and its `/__test`
routes are always open. Never deploy it.

## Found a hole in someone else's software?

Report it to the people who maintain that software first. Do not post it in this repository's issues.

## Supported versions

Only the latest version on `main` gets fixes.
