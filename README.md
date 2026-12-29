# The PhD corner

A small, private website where a group of PhD students share scientific papers: paste a DOI or PubMed
link, check the fetched reference, pick your name and tags, post. The site stores links and metadata
only, never PDFs. Access is with one shared group password (or an invite link). There are no user accounts.

It runs on **Cloudflare Workers** (pages and server code) with a **Cloudflare D1** database (SQLite),
on Cloudflare's free plan.

> Status: phase 4 of 5 (skeleton, sharing, the A5 feed and the extras). Deploy instructions
> follow in phase 5.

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

## How it works

- `src/app.tsx`: routes and the middleware that checks the session on every request except
  `/login`, `/join/<token>` and `/robots.txt`. Static files also go through this check.
- `src/auth/`: password hashing, signed cookies and the login rate limit.
- `src/strings.ts`: all interface text, in one place for a later Swedish translation.
- `migrations/`: the database schema and the eight starting tags. `seed/dev.sql`: sample data for local use only.
- `src/lib/identifiers.ts`: turns pasted text (DOI, doi.org or publisher link, PubMed link, PMID) into a DOI or PMID.
- `src/lookup/`: Crossref, PubMed (NCBI E-utilities) and Unpaywall, each with a 5 second time limit,
  and a cache per source and identifier in the `lookup_cache` table.
- `src/share/`: the share form (name, tags with "Did you mean …?", note), saving, and adding tags or a
  note to a paper that is already shared. Every such change is written to the `edits` table.
- `src/design/palette.ts`: tag colours. New tags get the next unused one. `test/contrast.test.ts` checks
  every colour against the brief's four contrast rules.

## The feed

- `src/pages/feed.tsx` renders the A5 page on the server; `public/feed.js` adds the theme toggle,
  "Posting as", the tag filters (`?tag=<id>` in the address), "New since your last visit",
  relative times and "Read it". `public/theme.js` applies a saved light/dark choice before the page is drawn.
- "Last visit" is kept in the browser (`localStorage`). It is updated when the feed opens; within one
  browser session the "New" marks stay, so a reload does not clear them.
- "Read it" needs a name: the name chosen under "Posting as", remembered in this browser.
- The hero shapes are fainter than in the A5 file, so that small text on top of them reaches 4.5:1 in
  both themes (`BLOB_OPACITY`, checked in `test/contrast.test.ts`).
- Local sample papers (`seed/dev.sql`) are the placeholders from the A5 design file. They are never
  added to the real database.

## Extras

- **Search** (`src/lib/search.ts`, and the same rules in `public/feed.js`): titles, authors, journal and
  note. Case, accents and punctuation are ignored, and every word must occur. Works together with the
  tag filter; both are kept in the address (`?tag=…&q=…`).
- **Picked for you**: this browser counts which tags it opens (a tag filter click, or a paper's title or
  outbound link, in `localStorage` key `pc_opens`). From 3 opens on, up to 3 papers with the most opened
  tags are shown, leaving out papers you shared or marked as read.
- **Export**: RIS and BibTeX for one paper (`/papers/<id>/export.ris|bib`), for the current filter and
  search, or for everything (`/export.ris|bib?tag=…&q=…`). The formats follow Zotero's own export
  translators (github.com/zotero/translators, RIS.js and BibTeX.js).
- **RSS** (RSS 2.0): `/rss/<FEED_TOKEN>` for everything, `?tag=<id>` per tag, newest 50 papers. RSS readers
  cannot log in, so the secret token in the address is the key; wrong tokens count towards the same
  per-IP limit as logins. To change the address, replace the FEED_TOKEN secret.
- **Paper page** (`/papers/<id>`): details, abstract, export, and editing of tags and note by anyone in
  the group. Every change is written to the `edits` table and shown as the paper's history.
- **Welcome box**: the first time someone opens the feed in a browser, a box explains that there
  are no accounts and how names work, and lets them pick their name. "How this site works" at the
  bottom of the feed opens it again.
- **Research groups** (optional): when picking a name in the welcome box or under "Posting as",
  people can also pick or add their research group (table `research_groups`, `people.group_id`).
  The group shows next to the name, and "Research groups" in the side list filters the feed (and
  the exports) to papers shared by its members. The admin can add, rename or delete groups, and
  set or clear each person's group.
- **Shared by**: the side list also filters the feed (and the exports) by who shared a paper.
- **Feedback**: the "Feedback" button at the top of the feed sends a message, with an optional
  name, to the admin page (table `feedback`).
- **Read later**: a button on every card, saved under the chosen name (table `read_later`). "My
  read later" in the side list shows that person's papers. Marking a paper "Read it" takes it off
  the list. Like everything done in a name, others in the group could see it in principle.
- **Comments** on the paper page (table `comments`): pick your name as when sharing, up to 2000
  characters. The feed card shows the number of comments. Only the admin can delete a comment (the
  button shows on the paper page while logged in as admin). Comments are not in the RSS feed.
- **Abstracts** come from Crossref, or, when Crossref has none, from PubMed's efetch (MEDLINE XML).
  Papers shared earlier without an abstract get a "Look up details again" button on their page.
- **Admin** (`/admin`, admin password): rename, merge and recolour tags (colours only from the tested
  palette); rename and merge people; edit or delete papers (edits are logged as "Admin"); make a new
  invite link. A new invite link is stored in the `settings` table and replaces the INVITE_TOKEN
  secret; it logs everyone out. Passwords stay in Cloudflare secrets; the page explains how to change them.

## Sharing a paper

1. Paste a DOI, a link that contains a DOI, a PubMed link or a PubMed ID, and press **Fetch**.
2. If the paper is already shared (same DOI or PMID), you see who shared it and when, and can add tags
   or change the note instead.
3. Otherwise the server looks the paper up:
   - **Crossref** for the title, authors, journal, year and abstract;
   - **PubMed** for the PubMed ID (search `<doi>[doi]`, then the record is checked to have the same DOI);
   - **Unpaywall** for a free full text.
   A pasted PMID is looked up in PubMed first, to find the DOI.
4. Check the reference, pick your name (or "+ Add me"), at least one topic, and any methods and paper
   types. Type a new tag if one is missing; if it is close to an existing one you are asked
   "Did you mean …?". Your name is remembered in this browser.
5. If a source is slow or down, you can still share: type the title yourself. Later, press
   **Look up details again** on the paper to fill in what is missing.

Every request to these services carries the `CONTACT_EMAIL` address (Crossref's `mailto`, NCBI's
`email` and `tool`, Unpaywall's `email`), as they ask. Without `CONTACT_EMAIL` no lookups are made.
Each share makes at most five requests (the fifth, PubMed efetch, only when Crossref has no abstract),
and answers are cached: found records for 30 days,
"not found" for one day (PubMed often adds papers some weeks after they appear).

## Tests

```bash
npm test
```

The tests use stand-ins for Crossref, NCBI and Unpaywall (`test/mock-apis.ts`), built from the providers'
documented and recorded response formats. They never contact the real services.
- Every response has `X-Robots-Tag: noindex`, and `robots.txt` disallows everything.
