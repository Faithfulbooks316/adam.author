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

function freeForm(box, slug) {
  const status = el("p", { className: "buy-status" });
  status.setAttribute("role", "status");
  const email = el("input", { type: "email", required: true, autocomplete: "email" });
  const news = el("input", { type: "checkbox" });
  const btn = el("button", { textContent: "Start reading free" });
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
const LABEL = { ebook: "Buy the ebook", bundle: "Buy all three books", print: "Buy the paperbacks" };

function paidBox(box, book, books, checkout) {
  const price = money(book.price_cents, book.currency);
  const save = saving(book, books);
  const status = el("p", { className: "buy-status" });
  status.setAttribute("role", "status");
  const say = (t, bad) => { status.textContent = t; status.classList.toggle("bad", !!bad); };
  const btn = el("button", { textContent: `${LABEL[book.kind]}, ${price}` });
  const slot = el("div", { className: "paypal", hidden: true });
  box.replaceChildren(el("p", { className: "price", textContent: price }), ...(save ? [el("p", { className: "save", textContent: save })] : []), btn, slot, status);
  if (!checkout) { btn.disabled = true; btn.style.cursor = "default"; say("Checkout opens soon."); return; }
  say(checkout.live ? { ebook: "Pay with PayPal or a card. The book opens right after.", bundle: "Pay with PayPal or a card. All three open right after.", print: "Pay with PayPal or a card, and confirm your mailing address there." }[book.kind] : "Test mode: no real money moves.");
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

(async () => {
  const boxes = [...document.querySelectorAll("[data-buy]")];
  try {
    const { books, checkout } = await call("catalog");
    for (const tag of document.querySelectorAll("[data-price]")) {
      const b = books.find((x) => x.slug === tag.dataset.price);
      if (b) tag.textContent = b.price_cents ? (tag.tagName === "SPAN" ? "for " : "") + money(b.price_cents, b.currency) : "Free";
    }
    for (const part of document.querySelectorAll("[data-if]")) part.hidden = !books.some((b) => b.slug === part.dataset.if);
    for (const box of boxes) {
      const book = books.find((b) => b.slug === box.dataset.buy);
      if (!book) box.replaceChildren(el("p", { className: "buy-status", textContent: "This book isn't on sale right now." }));
      else if (book.price_cents === 0) freeForm(box, book.slug);
      else paidBox(box, book, books, checkout);
    }
  } catch (e) {
    for (const box of boxes) box.replaceChildren(el("p", { className: "buy-status bad", textContent: e.message }));
  }
})();
