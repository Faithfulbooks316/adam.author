# adam.author — The Daughters of Men free-book funnel

An email-gated giveaway for **The Watchers: The Daughters of Men** by Adam J. Hanrahan.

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
