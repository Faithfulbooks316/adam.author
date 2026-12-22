// Faithful Books chat agent (Cloudflare Worker).
// - POST /chat            -> answers questions about Adam's books, grounded in the real EPUB text from Supabase
// - GET|POST /library/*   -> proxies the Supabase "library" function (catalog, contents, page, search) so the
//                            site's reader renders EPUB pages through Cloudflare, with caching for free pages.
// Paid books only ever return their free sample unless the reader's own access key is sent (POST body only).

const MAX_TURNS = 10;
const MAX_CHARS = 1500;

export default {
  async fetch(req, env, ctx) {
    const origin = req.headers.get("Origin") || "";
    const allowed = (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim());
    const okOrigin = allowed.includes(origin) || /^https:\/\/[a-z0-9-]+--[a-z0-9-]+\.netlify\.app$/.test(origin) || /^http:\/\/localhost(:\d+)?$/.test(origin);
    const cors = {
      "Access-Control-Allow-Origin": okOrigin ? origin : allowed[0],
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "content-type",
      "Vary": "Origin",
    };
    const json = (b, s = 200, extra = {}) =>
      new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json", ...extra } });

    if (req.method === "OPTIONS") return new Response(null, { headers: cors });
    const url = new URL(req.url);

    try {
      if (url.pathname.startsWith("/library/")) {
        const route = url.pathname.split("/")[2];
        if (!["catalog", "contents", "page", "search"].includes(route)) return json({ error: "Not found" }, 404);
        const base = route === "catalog" ? env.CATALOG_URL : `${env.LIBRARY_URL}/${route}`;
        if (req.method === "GET") {
          // Free/sample reads are cacheable at Cloudflare's edge.
          const cache = caches.default;
          const key = new Request(url.toString(), { method: "GET" });
          const hit = await cache.match(key);
          if (hit) return new Response(hit.body, { status: hit.status, headers: { ...Object.fromEntries(hit.headers), ...cors } });
          const r = await fetch(`${base}${route === "catalog" ? "" : url.search}`);
          const body = await r.text();
          const res = new Response(body, { status: r.status, headers: { "Content-Type": "application/json", "Cache-Control": r.ok ? "public, max-age=600" : "no-store" } });
          if (r.ok) ctx.waitUntil(cache.put(key, res.clone()));
          return new Response(body, { status: r.status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
        }
        if (req.method === "POST") {
          const r = await fetch(base, { method: "POST", headers: { "content-type": "application/json" }, body: await req.text() });
          return new Response(await r.text(), { status: r.status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
        }
      }

      if (url.pathname === "/chat" && req.method === "POST") {
        if (!okOrigin) return json({ error: "Not allowed" }, 403);
        const body = await req.json().catch(() => ({}));
        return json(await chat(body, env, ctx));
      }
      return json({ ok: true, service: "faithful-books-chat" });
    } catch (e) {
      console.error(e);
      return json({ error: "The assistant had a problem. Please try again." }, 500);
    }
  },
};

async function catalog(env, ctx) {
  const cache = caches.default;
  const key = new Request("https://cache.local/catalog-v1");
  const hit = await cache.match(key);
  if (hit) return hit.json();
  const r = await fetch(env.CATALOG_URL);
  if (!r.ok) return [];
  const books = (await r.json()).books || [];
  ctx.waitUntil(cache.put(key, new Response(JSON.stringify(books), { headers: { "Cache-Control": "public, max-age=600" } })));
  return books;
}

const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

function pickBook(books, text, current) {
  const t = norm(text);
  let best = null, score = 0;
  for (const b of books) {
    const title = norm(b.title).replace(/^the watchers /, "").replace(/^the /, "");
    if (title && t.includes(title) && title.length > score) { best = b; score = title.length; }
  }
  return best || books.find((b) => b.slug === current) || null;
}

const price = (c) => (c === 0 ? "free" : `$${(c / 100).toFixed(2)}`);

async function chat(body, env, ctx) {
  const history = (Array.isArray(body.messages) ? body.messages : [])
    .filter((m) => m && ["user", "assistant"].includes(m.role) && typeof m.content === "string")
    .slice(-MAX_TURNS)
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }));
  const last = [...history].reverse().find((m) => m.role === "user");
  if (!last) return { reply: "Ask me about any of Adam's books — I can recommend one, or open a free sample for you." };

  const books = await catalog(env, ctx);
  const book = pickBook(books, last.content, body.slug);

  let passages = "", full = false;
  if (book && book.readable) {
    const r = await fetch(`${env.LIBRARY_URL}/search`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ slug: book.slug, query: last.content, key: typeof body.key === "string" ? body.key : undefined }),
    });
    if (r.ok) {
      const s = await r.json();
      full = !!s.full;
      passages = (s.hits || []).map((h, i) => `[${i + 1}] (${h.title}) ${h.text}`).join("\n\n");
    }
  }

  const list = books
    .map((b) => `- ${b.title}${b.subtitle ? `: ${b.subtitle}` : ""} | ${b.kind === "bundle" ? "bundle" : b.category || "ebook"} | ${price(b.price_cents)}${b.readable ? " | sample readable on site" : ""} | slug=${b.slug}`)
    .join("\n");

  const system = `You are the book guide on faithfulboooks.shop, the store of indie author Adam Joseph Hanrahan (FaithfulBooks Publishing).
Help visitors find the right book, answer questions about the books, and get them reading. Be warm, brief (under 120 words), and honest.

Catalog (only these books exist; never invent titles, prices, or plots):
${list}

${book ? `The visitor is asking about: ${book.title} (${price(book.price_cents)}). ${book.blurb ? "Blurb: " + book.blurb : ""}` : ""}
${passages ? `Passages from ${full ? "the book" : "the free sample"} of that book (quote only from these, briefly):\n${passages}` : ""}

Rules:
- Base claims about a book's contents only on its blurb or the passages above. If you don't know, say so and suggest opening the sample.
- Never reveal endings or reproduce long stretches of text; a sentence or two at most.
- When a book fits, mention its price and that they can tap "Read sample" or buy it on the site.
- Do not give out personal contact details, addresses, or phone numbers.
- End by writing OPEN:<slug> on its own last line only if the visitor asks to read or preview a readable book.`;

  const out = await env.AI.run(env.MODEL, { messages: [{ role: "system", content: system }, ...history], max_tokens: 400, temperature: 0.5 });
  let reply = String(out.response || "").trim();
  let open = null;
  const m = reply.match(/\n?OPEN:([a-z0-9-]+)\s*$/);
  if (m) {
    reply = reply.slice(0, m.index).trim();
    if (books.some((b) => b.slug === m[1] && b.readable)) open = m[1];
  }
  return { reply: reply || "Sorry, I didn't catch that — could you ask another way?", slug: book?.slug || null, open };
}
