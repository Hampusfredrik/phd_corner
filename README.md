# The PhD corner

A small, private website where a group of PhD students share scientific papers: paste a DOI or PubMed
link, check the fetched reference, pick your name and tags, post. The site stores links and metadata
only, never PDFs. Access is with one shared group password (or an invite link). There are no user accounts.

It runs on **Cloudflare Workers** (pages and server code) with a **Cloudflare D1** database (SQLite),
on Cloudflare's free plan.

> Status: phase 1 of 5 (skeleton: database, login, invite link, sessions, no indexing).
> Sharing, the feed, extras and deploy instructions follow in later phases.

## Run it locally

You need [Node.js](https://nodejs.org/) 22.18 or newer and a terminal. No Cloudflare account is needed for local use.

```bash
npm install
```

```bash
npm run setup:local
```

`setup:local` creates `.dev.vars` (local secrets, ignored by git), creates the local database, applies
the migrations and adds sample people and paper types. It prints the local passwords and the invite link:

- group password: `group-dev-password`
- admin password: `admin-dev-password`

```bash
npm run dev
```

Then open <http://localhost:8787>.

Run the tests and the type check:

```bash
npm test
```

```bash
npm run typecheck
```

## Secrets

| Name | What it is | How to create it |
|---|---|---|
| `GROUP_PASSWORD_HASH` | hash of the shared group password | `npm run hash-password` |
| `ADMIN_PASSWORD_HASH` | hash of the admin password | `npm run hash-password` |
| `SESSION_SECRET` | key that signs login cookies | `npm run new-secret` |
| `INVITE_TOKEN` | secret part of the invite link `/join/<token>` | `npm run new-secret` |
| `FEED_TOKEN` | secret part of the RSS feed links | `npm run new-secret` |
| `CONTACT_EMAIL` | contact address sent to Crossref, NCBI and Unpaywall | your email |

Locally they live in `.dev.vars`. In production they are Cloudflare secrets (instructions in phase 5).

**What logs people out:** changing the group password, rotating the invite token or changing
`SESSION_SECRET` ends every group session. Changing the admin password ends every admin session.

### Password hashing

Passwords are hashed with PBKDF2-HMAC-SHA256 and a random salt, because Argon2 is not built into
the Workers runtime. The stored hash looks like `pbkdf2_sha256$100000$<salt>$<hash>`; the iteration
count is part of it, so it can be changed later by making a new hash (`npm run hash-password --
--iterations=N`).

The default is 100,000 iterations. That is below OWASP's recommendation for PBKDF2-HMAC-SHA256
(600,000), because Cloudflare's free plan allows 10 ms of CPU time per request, and 100,000
iterations already took roughly 15 ms during local testing. Cloudflare's documentation says a Worker
may "infrequently" go over the limit, and logins are rare (a cookie lasts about 90 days). This is checked
again after deploying (phase 5). What protects the site most:

- **use a long group password**, for example four or five random words;
- the hash is stored only as a Cloudflare secret, never in the code;
- at most 10 failed logins per IP address per 15 minutes.

## How it works (so far)

- `src/app.tsx`: routes and the middleware that checks the session on every request except
  `/login`, `/join/<token>` and `/robots.txt`. Static files also go through this check.
- `src/auth/`: password hashing, signed cookies and the login rate limit.
- `src/strings.ts`: all interface text, in one place for a later Swedish translation.
- `migrations/`: the database schema and the eight starting tags. `seed/dev.sql`: sample data for local use only.
- Every response has `X-Robots-Tag: noindex`, and `robots.txt` disallows everything.
