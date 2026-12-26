# faithfulboooks.shop

The Faithful Books store. The pages are in `store/public`. Every push to this `store` branch deploys the whole store to Cloudflare
(Worker `adam-author`, root directory `agent`), which fills in books and prices from Supabase as pages are served (`agent/src/pages.js`).
Netlify can serve the same folder (`netlify.toml`).

- `store/build.py` builds the pages. The trilogy sales copy is in `store/books.py`.
- Books, prices and descriptions live in Supabase and are edited at `/studio/`, with no rebuild needed.
- Supabase edge functions: `store` (catalog, PayPal checkout, delivery) and `studio` (uploads and prices).
- Secrets, set in Supabase and never in this repo: `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_ENV` (`live`), `STUDIO_PASSWORD`.
- `agent/` is the shop assistant, a Cloudflare Worker (Workers AI). Cloudflare deploys it from this branch with root directory `agent`. Its address goes in `store/public/assets/chat.js`; the chat button stays hidden until then.
- `supabase/functions/sample` returns the opening of a book's EPUB, never the file. The assistant shows it as a sample.
- `store/catalog.json` holds titles, blurbs and covers for the static `/book/` pages (link previews and search). After adding a book in the studio, add it here too and rebuild.
- A book sold only inside a Gumroad bundle has a `links` entry with `"set": true`, plus `url`, `label` and `tag`.
- `supabase/functions/track` keeps daily totals in `daily_counts` (view, sample, claim, buy, paid) by page and source. No personal data.
- Never commit EPUBs or audio here. This repository is public.

# Older free-book funnel (repo root)

## Pages
- `index.html` — landing page with the email form (name + email + consent checkbox)
- `success.html` — delivery page: free book links, then Book 2 and Book 3 to buy
- `cover.jpg` — book cover
- `netlify.toml` — Netlify config (auto-enables Netlify Forms)

## How the funnel works
Reader lands on `index.html` → enters email and ticks consent → **Netlify Forms**
stores the signup server-side → reader is sent to `success.html` → downloads the
free book (Apple Books / Gumroad) and is shown the two paid sequels.

## Where the emails go
Netlify dashboard → your site → **Forms** → `daughters-giveaway`. Export CSV any
time, or add an email/webhook notification under Site settings → Forms.

Deploys automatically to Netlify on every push to `main`.
