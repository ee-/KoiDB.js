# Security policy

## Supported versions

bananaDB 1.0.x is the supported release line. Earlier versions, including
unreleased 0.1 and 1.0 release candidates, do not receive security fixes.
Security fixes are made on the current release line and released as a patch
version.

## Reporting a vulnerability

Report suspected vulnerabilities privately via [GitHub Private Vulnerability Reporting](https://github.com/ee-/bananaDB/security/advisories/new). Do not
open a public GitHub issue for a vulnerability. Include:

- the bananaDB version and how it was installed;
- the browser and operating system, or Node version;
- a minimal reproduction or the affected API calls;
- the observed impact, including whether stored data could be changed, exposed,
  lost, or made unreadable.

The maintainer is [@ee-](https://github.com/ee-). Reports are handled on a
best-effort basis; no response time, bounty, or embargo period is promised.
Please allow time for a fix before public disclosure.

## Scope

Useful reports include a way to bypass the offline database's single-writer
lock, make the committed state disagree with what a resolved `db.batch`
acknowledged, skip backup checksum or format validation, or cause records from
one database to appear in another. The backup checksum is an integrity check,
not a signature: it does not authenticate who created a backup. The library
does not encrypt stored records or backups; same-origin code, browser
extensions, and anyone with access to the browser profile can read them.

The in-memory database validates inputs and returns boundary copies. A report
that requires the application to pass invalid input through a supported API, or
that requires modifying the page's own JavaScript, is generally not a library
vulnerability.
