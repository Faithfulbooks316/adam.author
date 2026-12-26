// Fills the store's pages from the live Supabase catalog as they are served, so a price, blurb or new book
// changed in the studio shows up without a rebuild. If the catalog can't be reached, the built page goes out as is.
const SITE = "https://faithfulboooks.shop";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const pageOf = (b) => b.page || `/book/${b.slug}/`;
// "<" is escaped so no title or blurb can close the script tag.
export const inline = (data) => JSON.stringify(data).replace(/</g, "\\u003c");

function shelf(books) {
  const groups = Map.groupBy(books.filter((b) => !["bundle", "print"].includes(b.kind) && b.category !== "The Watchers' Countdown"), (b) => b.category || "More books");
  return [...groups].map(([name, list]) => `<section class="shelfgroup"><h3>${esc(name)}</h3><div class="books">${list.map((b) =>
    `<a class="bookcard" href="${esc(pageOf(b))}">${b.cover ? `<img src="${esc(b.cover)}" alt="Cover of ${esc(b.title)}" loading="lazy">` : `<div class="textcover"><span>${esc(b.title)}</span><small>Adam J. Hanrahan</small></div>`}<h4>${esc(b.title)}</h4></a>`).join("")}</div></section>`).join("");
}

export function sitemap(books) {
  const paths = ["/", ...new Set(books.filter((b) => b.kind !== "print").map(pageOf))];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map((p) => `<url><loc>${esc(SITE + p)}</loc></url>`).join("\n")}\n</urlset>\n`;
}

export async function servePage(req, env, catalog) {
  const url = new URL(req.url);
  const shop = await catalog().catch((e) => { console.error(e); return null; });
  if (url.pathname === "/sitemap.xml") {
    return shop ? new Response(sitemap(shop.books), { headers: { "Content-Type": "application/xml", "Cache-Control": "public, max-age=3600" } }) : env.ASSETS.fetch(req);
  }
  const slug = (url.pathname.match(/^\/book\/([a-z0-9-]+)\/?$/) ?? [])[1];
  const book = slug && shop?.books.find((b) => b.slug === slug);
  // Validators describe the built file, not the live page, so they are dropped on the way in and out.
  const ask = (path) => { const h = new Headers(req.headers); h.delete("If-None-Match"); h.delete("If-Modified-Since"); return env.ASSETS.fetch(new Request(new URL(path, url), { method: req.method, headers: h })); };
  let res = await ask(url.pathname);
  if (res.status === 404 && book) res = await ask("/book/");
  const out = new Response(res.body, res);
  for (const [k, v] of [["X-Frame-Options", "DENY"], ["X-Content-Type-Options", "nosniff"], ["Referrer-Policy", "strict-origin-when-cross-origin"], ["Permissions-Policy", "camera=(), microphone=(), geolocation=()"]]) out.headers.set(k, v);
  if (url.hostname.endsWith(".workers.dev")) out.headers.set("X-Robots-Tag", "noindex");
  if (!shop || !res.ok || !/text\/html/.test(res.headers.get("Content-Type") ?? "")) return out;
  out.headers.delete("ETag");
  out.headers.set("Cache-Control", "public, max-age=0, must-revalidate");

  const rw = new HTMLRewriter().on("head", { element(e) { e.append(`<script type="application/json" id="fb-catalog">${inline(shop)}</script>`, { html: true }); } });
  if (url.pathname === "/") rw.on("#catalog", { element(e) { e.setInnerContent(shelf(shop.books), { html: true }); } });
  if (book) {
    const title = `${book.title} | Adam J. Hanrahan`, about = book.blurb || book.title, link = SITE + pageOf(book);
    const image = book.cover ? new URL(book.cover, SITE).href : null;
    const set = (name, value) => ({ element(e) { e.setAttribute(name, value); } });
    const gone = { element(e) { e.remove(); } };
    rw.on("title", { element(e) { e.setInnerContent(title); } })
      .on('meta[name="description"]', set("content", about)).on('meta[property="og:title"]', set("content", title)).on('meta[property="og:description"]', set("content", about))
      .on('link[rel="canonical"]', gone).on('meta[property="og:image"]', gone)
      .on("head", { element(e) { e.append(`<link rel="canonical" href="${esc(link)}">${image ? `<meta property="og:image" content="${esc(image)}">` : ""}`, { html: true }); } });
  }
  return rw.transform(out);
}
