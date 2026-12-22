# Faithful Books chat agent (Cloudflare Worker)

Answers visitors' questions about Adam's books using the real EPUB text in Supabase, and serves
the on-site reader. Paid books only ever show their free sample unless the buyer's reading key is sent.

    Site (Netlify) ── chat-widget.js ──> this Worker (Cloudflare, Workers AI) ──> Supabase functions
                                                                                  ├─ catalog  (book list)
                                                                                  └─ library  (contents / page / search, from private EPUBs)

## Deploy (pick one)

**Dashboard (no install):** Cloudflare dashboard → Workers & Pages → Create → Create Worker → name it
`faithful-books-chat` → Deploy → Edit code → paste `src/index.js` → Deploy. Then in the Worker's
Settings: Bindings → Add → Workers AI → variable name `AI`; Variables → add the four values under
`[vars]` in wrangler.toml.

**Command line:** `cd chat-worker && npx wrangler login && npx wrangler deploy`

## Turn it on in the site
Copy the Worker address (https://faithful-books-chat.<you>.workers.dev) into `data-api` on the
`chat-widget.js` script tag in index.html and push. Until then the widget stays hidden.
