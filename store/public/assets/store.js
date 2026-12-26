// Price, free claim and PayPal checkout. Prices come from Supabase, so changing one there changes the page.
const API = "https://yxgboxwgdadggaevczen.supabase.co/functions/v1/store/";

// Counts visits and buy clicks so the store can see what sells. No cookies, no names, no ids: just a
// daily tally by page and by the site the visit came from. Visiting /studio/ stops counting that browser.
const from = (() => {
  try {
    const seen = sessionStorage.getItem("fb-from");
    if (seen) return seen;
    const tag = new URLSearchParams(location.search).get("utm_source");
    const host = document.referrer && new URL(document.referrer).hostname;
    const src = (tag || (host && host !== location.hostname ? host : "") || "direct").toLowerCase().replace(/^www\./, "").slice(0, 40);
    sessionStorage.setItem("fb-from", src);
    return src;
  } catch { return "direct"; }
})();
function count(event, slug = "") {
  try {
    if (!/(^|\.)faithfulboooks\.shop$/.test(location.hostname) || localStorage.getItem("fb-mine") || navigator.globalPrivacyControl) return;
    navigator.sendBeacon("https://yxgboxwgdadggaevczen.supabase.co/functions/v1/track", JSON.stringify({ event, slug, source: from }));
  } catch { /* counting must never break the shop */ }
}
document.addEventListener("fb-count", (e) => count(e.detail.event, e.detail.slug));

async function call(name, body) {
  let r;
  try {
    r = await fetch(API + name, body
      ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
  } catch { throw new Error("We can't reach the store. Check your connection and try again."); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "The store had a problem. Please try again.");
  return d;
}
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
};
const openBook = (d) => {
  location.href = `/read/#k=${d.key}` + (d.receipt ? `&r=${d.receipt}` : "");
};
const money = (cents, currency) => new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);

function freeForm(box, slug, kind) {
  const status = el("p", { className: "buy-status" });
  status.setAttribute("role", "status");
  const email = el("input", { type: "email", required: true, autocomplete: "email" });
  const news = el("input", { type: "checkbox" });
  const btn = el("button", { textContent: kind === "audiobook" ? "Start listening free" : "Start reading free" });
  const form = el("form", {},
    el("label", {}, "Email address", email),
    el("label", { className: "check" }, news, "Email me when Adam publishes a new book. I can unsubscribe any time."),
    btn, status);
  form.onsubmit = async (e) => {
    e.preventDefault();
    btn.disabled = true;
    status.classList.remove("bad");
    status.textContent = "Opening your book…";
    try { const d = await call("claim-free", { slug, email: email.value, newsletter: news.checked }); count("claim", slug); openBook(d); }
    catch (err) { status.textContent = err.message; status.classList.add("bad"); btn.disabled = false; }
  };
  box.replaceChildren(el("p", { className: "price", textContent: "Free" }), form);
}

let sdk;
const loadPayPal = (id, currency) => sdk ??= new Promise((ok, no) => {
  const s = el("script", { src: `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(id)}&currency=${currency}&intent=capture&components=buttons` });
  s.onload = () => ok(window.paypal);
  s.onerror = () => { sdk = null; no(new Error("PayPal didn't load. Turn off any ad blocker and refresh the page.")); };
  document.head.append(s);
});

// Shown only when the books inside really do cost more one at a time.
function saving(book, books) {
  if (book.kind !== "bundle") return "";
  const parts = book.includes.map((s) => books.find((b) => b.slug === s));
  if (parts.some((b) => !b)) return "";
  const off = parts.reduce((n, b) => n + b.price_cents, 0) - book.price_cents;
  return off >= 50 ? `Save ${money(off, book.currency)} over buying them one at a time.` : "";
}
const LABEL = { ebook: "Buy the ebook", audiobook: "Buy the audiobook", bundle: "Buy all three books", print: "Buy the paperbacks" };

function paidBox(box, book, books, checkout) {
  const price = money(book.price_cents, book.currency);
  const save = saving(book, books);
  const status = el("p", { className: "buy-status" });
  status.setAttribute("role", "status");
  const say = (t, bad) => { status.textContent = t; status.classList.toggle("bad", !!bad); };
  const card = checkout.stripe ? el("button", { textContent: `${LABEL[book.kind]}, ${price}` }) : null;
  const pp = checkout.client_id ? el("button", { className: card ? "ghost" : "", textContent: card ? "Pay with PayPal" : `${LABEL[book.kind]}, ${price}` }) : null;
  const slot = el("div", { className: "paypal", hidden: true });
  box.replaceChildren(el("p", { className: "price", textContent: price }), ...(save ? [el("p", { className: "save", textContent: save })] : []), ...[card, pp].filter(Boolean), slot, status);
  const live = (card ? checkout.stripe_live : true) && (pp ? checkout.live : true);
  const after = { ebook: "The book opens right after.", audiobook: "Start listening right after.", bundle: "All three open right after.", print: "Confirm your mailing address at checkout." }[book.kind];
  say(live ? `${card ? "Pay by card, Apple Pay or Google Pay" : "Pay with PayPal or a card"}${card && pp ? ", or with PayPal" : ""}. ${after}` : "Test mode: no real money moves.");
  if (card) card.onclick = async () => {
    card.disabled = true; if (pp) pp.disabled = true;
    count("buy", book.slug);
    say("Opening secure checkout…");
    try { location.href = (await call("stripe-session", { slug: book.slug })).url; }
    catch (e) { say(e.message, true); card.disabled = false; if (pp) pp.disabled = false; }
  };
  if (pp) pp.onclick = async () => {
    pp.disabled = true;
    count("buy", book.slug);
    say("Loading PayPal…");
    try {
      const paypal = await loadPayPal(checkout.client_id, book.currency);
      let failure = "";
      slot.hidden = false;
      await paypal.Buttons({
        createOrder: async () => {
          failure = "";
          try { return (await call("create-order", { slug: book.slug })).id; }
          catch (e) { failure = e.message; throw e; }
        },
        onApprove: async (data, actions) => {
          say("Payment approved. Finishing your order…");
          try {
            const d = await call("capture-order", { order_id: data.orderID });
            if (d.retry) { say("Your card was declined. Please choose another way to pay.", true); return actions.restart(); }
            count("paid", book.slug);
            if (d.kind === "print") {
              slot.hidden = true;
              return say(`Thank you. Your paperbacks are ordered. Keep your receipt number: ${d.receipt}.`);
            }
            openBook(d);
          } catch (e) { failure = e.message; throw e; }
        },
        onCancel: () => say("Payment canceled. You have not been charged."),
        onError: () => say(failure || "PayPal had a problem. Check PayPal before you try again.", true),
      }).render(slot);
      pp.hidden = true;
      say("Choose how to pay.");
    } catch (e) { slot.hidden = true; say(e.message, true); pp.disabled = false; }
  };
}

// A book sells here only when its file is uploaded and, if it costs money, PayPal is on.
const direct = (b, checkout) => b.ready && (b.price_cents === 0 || !!checkout);
const pageOf = (b) => b.page || `/book/${b.slug}`;
const web = (u) => { try { const x = new URL(u, location.origin); return x.protocol === "https:" || x.origin === location.origin ? x.href : null; } catch { return null; } };

// Links out carry a tag, so Gumroad's own analytics show which sales came from this site.
const tagged = (u) => { const x = new URL(u); if (/gumroad\.com$/.test(x.hostname)) { x.searchParams.set("utm_source", "faithfulboooks"); x.searchParams.set("utm_medium", "store"); } return x.href; };
const setOf = (b) => (Array.isArray(b.links) ? b.links : []).find((l) => l.set && web(l.url));

function elsewhere(box, book) {
  const set = setOf(book);
  if (set) {
    const go = el("a", { className: "go", href: tagged(web(set.url)), textContent: set.label });
    go.addEventListener("click", () => count("buy", book.slug));
    return box.replaceChildren(go, el("p", { className: "buy-status", textContent: set.note || "Secure checkout and instant download on Gumroad." }));
  }
  const url = web(book.fallback_url || "");
  const price = book.price_cents ? money(book.price_cents, book.currency) : "Free";
  if (!book.fallback_url || !url) return box.replaceChildren(el("p", { className: "buy-status", textContent: "Coming to the store soon." }));
  const isPage = !/gumroad\.com\/l\//.test(url);
  const go = el("a", { className: "go", href: tagged(url), textContent: book.kind === "bundle" ? "Get Books Two and Three" : book.price_cents ? "Get it on Gumroad" : "Get it free on Gumroad" });
  go.addEventListener("click", () => count("buy", book.slug));
  const note = book.kind === "bundle" ? "Book One is free on its own page. Books Two and Three come together on Gumroad."
    : isPage ? "Opens the author's Gumroad store." : "Secure checkout and instant download on Gumroad.";
  box.replaceChildren(...(isPage && book.price_cents ? [] : [el("p", { className: "price", textContent: price })]), go, el("p", { className: "buy-status", textContent: note }));
}
function coverOf(book, cls = "") {
  const src = book.cover && web(book.cover);
  if (src) return el("img", { src, className: cls, alt: `Cover of ${book.title}`, loading: cls ? "eager" : "lazy" });
  return el("div", { className: `textcover ${cls}` }, el("span", { textContent: book.title }), el("small", { textContent: "Adam J. Hanrahan" }));
}

function drawCatalog(root, books, checkout) {
  const groups = new Map();
  for (const b of books) {
    if (b.kind === "bundle" || b.kind === "print" || b.category === "The Watchers' Countdown") continue;
    const g = b.category || "More books";
    groups.set(g, [...(groups.get(g) ?? []), b]);
  }
  root.replaceChildren(...[...groups].map(([name, list]) => el("section", { className: "shelfgroup" },
    el("h3", { textContent: name }),
    el("div", { className: "books" }, ...list.map((b) => el("a", { className: "bookcard", href: pageOf(b) },
      coverOf(b), el("h4", { textContent: b.title }),
      el("p", { className: "tag", textContent: priceTag(b, checkout) })))))));
}
// Never show a price the reader can't actually pay for that book on its own.
function priceTag(b, checkout) {
  if (b.price_cents === 0) return "Free";
  if (direct(b, checkout)) return money(b.price_cents, b.currency);
  const set = setOf(b);
  if (set) return set.tag || "In a bundle";
  if (/gumroad\.com\/l\//.test(b.fallback_url || "")) return money(b.price_cents, b.currency);
  return b.fallback_url ? "On Gumroad" : "Coming soon";
}

function drawBook(root, books, checkout) {
  const slug = decodeURIComponent(location.pathname.split("/")[2] || "") || new URLSearchParams(location.search).get("b");
  const b = books.find((x) => x.slug === slug);
  if (!b) {
    root.replaceChildren(el("section", { className: "close" }, el("h1", { textContent: "That book isn't in the store" }),
      el("p", {}, el("a", { className: "go", href: "/#library", textContent: "See all books" }))));
    return;
  }
  if (b.page) { location.replace(b.page); return; }
  document.title = `${b.title} | Adam J. Hanrahan`;
  document.querySelector("meta[name=description]").content = b.blurb || b.title;
  if (!document.querySelector("link[rel=canonical]")) document.head.append(el("link", { rel: "canonical", href: `https://faithfulboooks.shop/book/${b.slug}` }));
  const h1 = el("h1", {}, b.title);
  const links = (Array.isArray(b.links) ? b.links : []).filter((l) => web(l.url) && !l.set).map((l) => el("a", { href: web(l.url), textContent: l.label, target: "_blank", rel: "noopener" }));
  const peek = b.ready && b.kind === "ebook" ? [el("p", { className: "also" }, el("button", { type: "button", className: "ghost", textContent: "Read a free sample",
    onclick: () => document.dispatchEvent(new CustomEvent("fb-sample", { detail: { slug: b.slug, title: b.title, url: pageOf(b), price: priceTag(b, checkout) } })) }))] : [];
  const buyBox = el("div", { className: "buy" });
  buyBox.dataset.buy = b.slug;
  const pair = books.find((x) => x.slug === (b.kind === "audiobook" ? b.slug.replace(/-audiobook$/, "") : `${b.slug}-audiobook`) && x.slug !== b.slug);
  const more = books.filter((x) => x.category === b.category && x.slug !== b.slug).slice(0, 4);
  root.replaceChildren(
    el("section", { className: "hero" }, coverOf(b, "cover"), el("div", { className: "hero-text" },
      el("p", { className: "series", textContent: b.category || "" }), h1,
      ...(b.subtitle ? [el("p", { className: "hook", textContent: b.subtitle })] : []),
      el("p", { className: "lede", textContent: b.blurb || "" }), buyBox, ...peek,
      ...(pair ? [el("p", { className: "also" }, el("a", { href: pageOf(pair), textContent: pair.kind === "audiobook" ? "Prefer to listen? Get the audiobook" : "Prefer to read? Get the ebook" }))] : []),
      ...(links.length ? [el("p", { className: "also" }, "Also at: ", ...links)] : []))),
    ...(more.length ? [el("section", { className: "library" }, el("h2", { textContent: "More like this" }),
      el("div", { className: "books" }, ...more.map((x) => el("a", { className: "bookcard", href: pageOf(x) }, coverOf(x), el("h4", { textContent: x.title })))))] : []));
}

count("view", location.pathname.replace(/^\/(book\/)?|\/$/g, "") || "home");
(async () => {
  const shelf = document.getElementById("catalog"), page = document.getElementById("book");
  try {
    // Cloudflare writes the live catalog into the page. Without it (Netlify, or a hiccup), ask Supabase.
    const given = document.getElementById("fb-catalog");
    const { books, checkout } = given ? JSON.parse(given.textContent) : await call("catalog");
    if (shelf) { drawCatalog(shelf, books, checkout); if (location.hash === "#library") document.getElementById("library").scrollIntoView(); }
    if (page) drawBook(page, books, checkout);
    for (const tag of document.querySelectorAll("[data-price]")) {
      const b = books.find((x) => x.slug === tag.dataset.price);
      if (b) tag.textContent = tag.tagName === "SPAN" ? (direct(b, checkout) ? "for " + money(b.price_cents, b.currency) : "together") : priceTag(b, checkout);
    }
    for (const part of document.querySelectorAll("[data-if]")) part.hidden = !books.some((b) => b.slug === part.dataset.if);
    for (const part of document.querySelectorAll("[data-direct]")) part.hidden = !books.some((b) => b.slug === part.dataset.direct && direct(b, checkout));
    for (const box of document.querySelectorAll("[data-buy]")) {
      const book = books.find((b) => b.slug === box.dataset.buy);
      if (!book) box.replaceChildren(el("p", { className: "buy-status", textContent: "This book isn't on sale right now." }));
      else if (!direct(book, checkout)) elsewhere(box, book);
      else if (book.price_cents === 0) freeForm(box, book.slug, book.kind);
      else paidBox(box, book, books, checkout);
    }
  } catch (e) {
    for (const box of [...document.querySelectorAll("[data-buy]"), shelf, page].filter(Boolean)) box.replaceChildren(el("p", { className: "buy-status bad", textContent: e.message }));
  }
})();
