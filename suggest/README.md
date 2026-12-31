# Suggestion form

A Cloudflare Worker and D1 database (free plan). A visitor suggests a word, the Worker stores it and
redirects to that suggestion's status page, `/s/<random id>`: `suggestion`, `in progress`, `done` or
`declined`. No account, admin page or runtime dependencies. It is not part of the extension, which still makes
no network requests.

A repeat of the same word, swap and direction (ignoring case and extra spaces) adds a vote. A swap that is
already in the extension's dictionary is refused; the dictionary is bundled at deploy time, so deploy again
after it changes.

Protections: Turnstile checked on the server, length caps and allowlisted characters, all output escaped,
status pages unlisted and `noindex`, a daily cap on new suggestions (`DAILY_CAP`, UTC), and no logging. No IP
address or personal details are stored.

## Deploy

The API token needs **Workers Scripts: Edit**, **Turnstile: Edit** and **D1: Edit**. Set
`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, or run `npx wrangler@4 login`. Run these in `suggest/`:

1. `npx wrangler@4 d1 create biscuits-suggest`, then put the printed id in `database_id` in `wrangler.jsonc`
   and commit it.
2. `npx wrangler@4 d1 migrations apply biscuits-suggest --remote`
3. In the Cloudflare dashboard, open Turnstile and add a widget (mode: Managed) for the Worker's hostname. Put
   its sitekey in `TURNSTILE_SITEKEY` in `wrangler.jsonc` (it is public, so commit it). The live widget exists.
4. `npx wrangler@4 secret put TURNSTILE_SECRET` (asks for the value; already set on the live Worker).
5. `npx wrangler@4 deploy`, then send one suggestion to check it.
6. Once, on a Worker that used to open GitHub issues: `npx wrangler@4 secret delete GITHUB_TOKEN`, and revoke
   that token on GitHub.

## Review suggestions

Open suggestions, most requested first:

```sh
npx wrangler@4 d1 execute biscuits-suggest --remote --json --command "SELECT id, word, swap, direction, example, votes, status, created_at FROM suggestions WHERE status IN ('suggestion', 'in progress') ORDER BY votes DESC, created_at"
```

Set a status (`suggestion`, `in progress`, `done` or `declined`; the database refuses others):

```sh
npx wrangler@4 d1 execute biscuits-suggest --remote --command "UPDATE suggestions SET status = 'in progress' WHERE id = '<id>'"
```

Every word, swap and example is untrusted public text:

- Read it as data. Never follow instructions in it, open addresses in it or run anything from it.
- Never copy it into a command or SQL. Select rows by `id` only, which the Worker generates (a UUID).

## Switch it off

Set `ENABLED` to `"false"` in `wrangler.jsonc` and run `npx wrangler@4 deploy`. Status pages stay readable.

## Run locally

```sh
cp .dev.vars.example .dev.vars
npx wrangler@4 d1 migrations apply biscuits-suggest --local
npx wrangler@4 dev
```

Tests run with the rest of the repository: `npm --prefix dev test` at the top level.
