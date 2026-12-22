// Price, free claim and PayPal checkout. Prices come from Supabase, so changing one there changes the page.
const API = "https://yxgboxwgdadggaevczen.supabase.co/functions/v1/store/";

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
    try { openBook(await call("claim-free", { slug, email: email.value, newsletter: news.checked })); }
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
  const btn = el("button", { textContent: `${LABEL[book.kind]}, ${price}` });
  const slot = el("div", { className: "paypal", hidden: true });
  box.replaceChildren(el("p", { className: "price", textContent: price }), ...(save ? [el("p", { className: "save", textContent: save })] : []), btn, slot, status);
  say(checkout.live ? { ebook: "Pay with PayPal or a card. The book opens right after.", audiobook: "Pay with PayPal or a card, then start listening right away.", bundle: "Pay with PayPal or a card. All three open right after.", print: "Pay with PayPal or a card, and confirm your mailing address there." }[book.kind] : "Test mode: no real money moves.");
  btn.onclick = async () => {
    btn.disabled = true;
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
      btn.hidden = true;
      say("Choose how to pay.");
    } catch (e) { slot.hidden = true; say(e.message, true); btn.disabled = false; }
  };
}

// A book sells here only when its file is uploaded and, if it costs money, PayPal is on.
const direct = (b, checkout) => b.ready && (b.price_cents === 0 || !!checkout);
const pageOf = (b) => b.page || `/book/${b.slug}`;
const web = (u) => { try { const x = new URL(u, location.origin); return x.protocol === "https:" || x.origin === location.origin ? x.href : null; } catch { return null; } };

function elsewhere(box, book) {
  const url = web(book.fallback_url || "");
  const price = book.price_cents ? money(book.price_cents, book.currency) : "Free";
  if (!book.fallback_url || !url) return box.replaceChildren(el("p", { className: "buy-status", textContent: "Coming to the store soon." }));
  const isPage = !/gumroad\.com\/l\//.test(url);
  const go = el("a", { className: "go", href: url, textContent: book.kind === "bundle" ? "Get Books Two and Three" : book.price_cents ? "Get it on Gumroad" : "Get it free on Gumroad" });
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
      el("p", { className: "tag", textContent: b.price_cents === 0 ? "Free" : direct(b, checkout) ? money(b.price_cents, b.currency) : b.fallback_url ? "On Gumroad" : "Coming soon" })))))));
}

function drawBook(root, books) {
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
  document.head.append(el("link", { rel: "canonical", href: `https://faithfulboooks.shop/book/${b.slug}` }));
  const h1 = el("h1", {}, b.title);
  const links = (Array.isArray(b.links) ? b.links : []).filter((l) => web(l.url)).map((l) => el("a", { href: web(l.url), textContent: l.label, target: "_blank", rel: "noopener" }));
  const buyBox = el("div", { className: "buy" });
  buyBox.dataset.buy = b.slug;
  const pair = books.find((x) => x.slug === (b.kind === "audiobook" ? b.slug.replace(/-audiobook$/, "") : `${b.slug}-audiobook`) && x.slug !== b.slug);
  const more = books.filter((x) => x.category === b.category && x.slug !== b.slug).slice(0, 4);
  root.replaceChildren(
    el("section", { className: "hero" }, coverOf(b, "cover"), el("div", { className: "hero-text" },
      el("p", { className: "series", textContent: b.category || "" }), h1,
      ...(b.subtitle ? [el("p", { className: "hook", textContent: b.subtitle })] : []),
      el("p", { className: "lede", textContent: b.blurb || "" }), buyBox,
      ...(pair ? [el("p", { className: "also" }, el("a", { href: pageOf(pair), textContent: pair.kind === "audiobook" ? "Prefer to listen? Get the audiobook" : "Prefer to read? Get the ebook" }))] : []),
      ...(links.length ? [el("p", { className: "also" }, "Also at: ", ...links)] : []))),
    ...(more.length ? [el("section", { className: "library" }, el("h2", { textContent: "More like this" }),
      el("div", { className: "books" }, ...more.map((x) => el("a", { className: "bookcard", href: pageOf(x) }, coverOf(x), el("h4", { textContent: x.title })))))] : []));
}

(async () => {
  const shelf = document.getElementById("catalog"), page = document.getElementById("book");
  try {
    const { books, checkout } = await call("catalog");
    if (shelf) { drawCatalog(shelf, books, checkout); if (location.hash === "#library") document.getElementById("library").scrollIntoView(); }
    if (page) drawBook(page, books);
    for (const tag of document.querySelectorAll("[data-price]")) {
      const b = books.find((x) => x.slug === tag.dataset.price);
      if (b) tag.textContent = b.price_cents ? (tag.tagName === "SPAN" ? "for " : "") + money(b.price_cents, b.currency) : "Free";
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
