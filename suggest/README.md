# Suggestion form

A Cloudflare Worker (free plan) with one page: a visitor suggests a word, the Worker opens a GitHub issue
labelled `suggestion` and shows its link. No account, database or runtime dependencies. It is not part of the
extension, which still makes no network requests.

Protections: Turnstile checked on the server, length caps and allowlisted characters, all input inside a code
block in the issue (so no mentions, links or markup), a daily cap (`DAILY_CAP`, counted from today's issues,
UTC), and no logging by the Worker.

## Deploy

Run these in `suggest/`:

1. `npx wrangler@4 login`
2. `npx wrangler@4 deploy`. It prints the address, `https://biscuits-suggest.<your-subdomain>.workers.dev`. The
   form stays closed until step 3.
3. In the Cloudflare dashboard, open Turnstile and add a widget (mode: Managed) for that hostname. Put its
   sitekey in `TURNSTILE_SITEKEY` in `wrangler.jsonc` (it is public, so commit it).
4. Create a [fine-grained token](https://github.com/settings/personal-access-tokens/new): only the
   `avekassy1/biscuits` repository, permission **Issues: read and write**. Note its expiry date: the form stops
   working then.
5. Create the labels:
   `gh label create suggestion -R avekassy1/biscuits` and `gh label create "in progress" -R avekassy1/biscuits`
6. Store the secrets (each command asks for the value):
   `npx wrangler@4 secret put TURNSTILE_SECRET` and `npx wrangler@4 secret put GITHUB_TOKEN`
7. `npx wrangler@4 deploy`, then send one suggestion to check it.

The issues are opened by the token's owner, so GitHub does not notify that account about them.

## Switch it off

Set `ENABLED` to `"false"` in `wrangler.jsonc` and run `npx wrangler@4 deploy`.

## Run locally

```sh
cp .dev.vars.example .dev.vars
npx wrangler@4 dev
```

Tests run with the rest of the repository: `npm --prefix dev test` at the top level.
