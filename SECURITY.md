# Security policy

## Supported versions

| Version | Supported |
|---|---|
| 0.1.x | ✅ |

## Reporting a vulnerability

**Please don't open a public issue for a security problem.**

Report it privately through GitHub instead: go to the repository's **Security** tab and choose **Report a vulnerability**. Only the maintainers can see the report.

Please include:

- what the problem is and what an attacker could do with it,
- the steps to reproduce it, ideally with a small example page,
- the version of `granients` and the browser you used.

We aim to acknowledge a report within a week, keep you updated while we work on a fix, and credit you in the release notes unless you would rather stay anonymous. Once a fix is released, we publish the details as a GitHub security advisory.

## What is in scope

- The `granients` npm package: its element, React component, JavaScript API and CLI.
- The Claude skill that ships with it.
- The website in `website/`.

The package runs entirely in the browser, makes no network requests of its own and stores nothing, so most issues will involve how it handles its options (for example `params` or `colors`) or the files the CLI writes.
