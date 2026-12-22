// The shop assistant: chat runs on Cloudflare, book samples come out of the EPUBs in Supabase.
// Paste the Cloudflare worker's address here. While this is empty the chat button stays hidden.
const AGENT = "https://adam-author.hanrahanadam508-86e.workers.dev";
(() => {
  if (!AGENT) return;
  const SAMPLE = "https://yxgboxwgdadggaevczen.supabase.co/functions/v1/sample?slug=";
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
  const web = (u) => { try { const x = new URL(u, location.origin); return x.protocol === "https:" || x.origin === location.origin ? x.href : null; } catch { return null; } };
  const load = (s, k, d) => { try { return JSON.parse(s.getItem(k)) ?? d; } catch { return d; } };
  const pageBook = () => (location.pathname.match(/^\/(?:book\/)?([a-z0-9-]+)\/?$/) || [])[1];
  const HELLO = "Tell me what you like to read and I'll find you a book. I can open samples right here too.";
  const STARTERS = ["Where do I start?", "Which books are free?", "Show me something true", "Open a sample of The Daughters of Men"];
  let talk = load(sessionStorage, "fb-chat", []);
  if (!Array.isArray(talk)) talk = [];
  let busy = false;

  const open = el("button", { className: "chat-open", type: "button", textContent: "Ask about the books" });
  open.setAttribute("aria-expanded", "false"); open.setAttribute("aria-controls", "chat");
  const log = el("div", { className: "chat-log" }); log.setAttribute("role", "log"); log.tabIndex = 0; log.setAttribute("aria-label", "Conversation");
  const input = el("input", { maxLength: 600, placeholder: "Ask about a book", autocomplete: "off", enterKeyHint: "send" }); input.setAttribute("aria-label", "Your question");
  const send = el("button", { textContent: "Send" });
  const form = el("form", {}, input, send);
  const chat = el("div", { className: "chat-talk" }, log, form, el("p", { className: "chat-note", textContent: "An AI assistant, so it can get things wrong. Please don't share private details." }));
  const page = el("div", { className: "chat-sample", hidden: true });
  const name = el("h2", { textContent: "Ask about the books" });
  const back = el("button", { type: "button", className: "chat-back", textContent: "Back", hidden: true });
  const close = el("button", { type: "button", className: "chat-close", textContent: "Close" });
  const panel = el("section", { id: "chat", className: "chat", hidden: true }, el("header", {}, back, name, close), chat, page);
  panel.setAttribute("aria-label", "Shop assistant");
  document.body.append(open, panel);

  const down = (n) => { log.scrollTop = n ? Math.max(0, n.offsetTop - log.offsetTop - 12) : log.scrollHeight; };
  // A reader who already owns the book goes straight to the full copy.
  const owned = (slug) => { const o = load(localStorage, "fb-shelf", {})?.[slug]; return o?.key && /^[a-f0-9]{48}$/.test(o.key) ? `/read/#k=${o.key}&s=${slug}` : null; };
  const getLink = (b) => owned(b.slug) ? el("a", { href: owned(b.slug), textContent: "Read your copy" }) : el("a", { href: web(b.url) || "/", textContent: b.price ? (b.price === "Free" ? "Get it free" : `Get it, ${b.price}`) : "See the book" });
  function cardOf(b) {
    const src = b.cover && web(b.cover);
    const acts = el("p", { className: "chat-acts" });
    if (b.sample) acts.append(el("button", { type: "button", textContent: "Read a sample", onclick: () => read(b) }));
    acts.append(getLink(b));
    return el("article", { className: "chat-card" }, src ? el("img", { src, alt: "", width: 72, height: 115, loading: "lazy" }) : el("div", { className: "chat-blank" }),
      el("div", {}, el("h3", { textContent: b.title }), ...(b.subtitle ? [el("p", { textContent: b.subtitle })] : []), acts));
  }
  const bubble = (role, text, books = []) => { const n = el("div", { className: "chat-msg " + role }, el("p", { textContent: text }), ...books.map(cardOf)); log.append(n); return n; };

  async function read(b) {
    chat.hidden = true; page.hidden = back.hidden = false; name.textContent = b.title;
    page.replaceChildren(el("p", { className: "chat-wait", textContent: "Opening the sample…" })); page.scrollTop = 0; page.tabIndex = 0; back.focus();
    try {
      const r = await fetch(SAMPLE + encodeURIComponent(b.slug)).catch(() => { throw new Error("We can't reach the store. Check your connection and try again."); });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "The sample didn't open. Please try again.");
      document.dispatchEvent(new CustomEvent("fb-count", { detail: { event: "sample", slug: b.slug } }));
      page.replaceChildren(...d.blocks.filter((x) => !/^Tab \d+$/.test(x.h ?? x.p)).map((x) => el(x.h ? "h3" : "p", { textContent: x.h ?? x.p })),
        el("div", { className: "chat-end" }, el("p", { textContent: "That's the end of the sample." }), getLink(b)));
    } catch (e) { page.replaceChildren(el("p", { className: "chat-wait", textContent: e.message }), getLink(b)); }
  }
  back.onclick = () => { page.hidden = back.hidden = true; chat.hidden = false; name.textContent = "Ask about the books"; down(); input.focus(); };

  async function ask(text) {
    text = text.trim();
    if (busy || !text) return;
    busy = send.disabled = true; input.value = "";
    log.querySelector(".chat-starters")?.remove();
    bubble("user", text); talk.push({ role: "user", content: text });
    const wait = bubble("assistant", "Looking through the shelves…"); down();
    try {
      const r = await fetch(AGENT.replace(/\/$/, "") + "/chat", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: talk.slice(-8).map(({ role, content }) => ({ role, content })), page: pageBook() }) }).catch(() => { throw new Error("I can't connect right now. Check your connection and try again."); });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "I had a problem. Please ask again.");
      talk.push({ role: "assistant", content: d.reply, books: d.books }); talk = talk.slice(-30);
      try { sessionStorage.setItem("fb-chat", JSON.stringify(talk)); } catch { /* private mode */ }
      wait.remove(); down(bubble("assistant", d.reply, d.books));
      const pick = d.open && d.books.find((b) => b.slug === d.open);
      if (pick && !panel.hidden) read(pick);
    } catch (e) { talk.pop(); input.value ||= text; wait.classList.add("bad"); wait.firstChild.textContent = e.message; down(); }
    busy = send.disabled = false;
  }
  form.onsubmit = (e) => { e.preventDefault(); ask(input.value); };

  bubble("assistant", HELLO);
  if (talk.length) for (const m of talk) bubble(m.role === "user" ? "user" : "assistant", String(m.content), Array.isArray(m.books) ? m.books : []);
  else log.append(el("div", { className: "chat-starters" }, ...STARTERS.map((t) => el("button", { type: "button", textContent: t, onclick: () => ask(t) }))));
  const show = (on) => { panel.hidden = !on; open.hidden = on; open.setAttribute("aria-expanded", String(on)); if (on) { if (page.hidden) down(talk.length ? null : log.firstChild); (page.hidden && matchMedia("(pointer:fine)").matches ? input : close).focus(); } else open.focus(); };
  document.addEventListener("fb-sample", (e) => { show(true); read(e.detail); });
  open.onclick = () => show(true); close.onclick = () => show(false);
  panel.addEventListener("keydown", (e) => { if (e.key === "Escape") show(false); });
})();
