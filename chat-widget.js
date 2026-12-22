/* Faithful Books chat + reader widget.
   Talks to the Cloudflare Worker (chat-worker/). Set its address on the script tag:
   <script src="/chat-widget.js" data-api="https://faithful-books-chat.YOURNAME.workers.dev" defer></script>
   With no data-api set, the widget stays hidden, so the page is never broken. */
(() => {
  const me = document.currentScript;
  const API = (me && me.dataset.api || "").replace(/\/$/, "");
  if (!/^https:\/\//.test(API)) return;
  let key = null;
  try { key = localStorage.getItem("fb_reading_key"); } catch {}

  const css = `
  #fbc-btn{position:fixed;right:18px;bottom:18px;z-index:9998;font:800 15px Archivo,Arial,sans-serif;background:#d8a94a;color:#120c02;border:0;border-radius:999px;padding:14px 18px;box-shadow:0 10px 30px -8px #000;cursor:pointer}
  #fbc{position:fixed;right:18px;bottom:78px;z-index:9999;width:min(380px,calc(100vw - 24px));height:min(560px,calc(100vh - 110px));display:none;flex-direction:column;background:#0e1219;color:#eef0f4;border:1px solid #1e2530;border-radius:12px;box-shadow:0 24px 60px -12px #000;font:15px/1.5 "Source Serif 4",Georgia,serif;overflow:hidden}
  #fbc.open{display:flex}
  #fbc header{display:flex;justify-content:space-between;align-items:center;padding:12px 14px;border-bottom:1px solid #1e2530;font:800 13px Archivo,Arial,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#d8a94a}
  #fbc header button,#fbr header button{background:none;border:0;color:#97a0b0;font-size:22px;cursor:pointer;line-height:1}
  #fbc-log{flex:1;overflow:auto;padding:14px;display:flex;flex-direction:column;gap:10px}
  .fbc-m{max-width:88%;padding:9px 12px;border-radius:10px;white-space:pre-wrap;word-wrap:break-word}
  .fbc-u{align-self:flex-end;background:#d8a94a;color:#120c02}
  .fbc-a{align-self:flex-start;background:#161c26}
  .fbc-open{align-self:flex-start;font:700 13px Archivo,Arial,sans-serif;background:#44d07a;color:#04120a;border:0;border-radius:6px;padding:8px 12px;cursor:pointer}
  #fbc form{display:flex;gap:8px;padding:10px;border-top:1px solid #1e2530}
  #fbc input{flex:1;min-width:0;font:15px Georgia,serif;padding:10px;border-radius:6px;border:1px solid #1e2530;background:#0a0e14;color:#eef0f4}
  #fbc form button{font:800 14px Archivo,Arial,sans-serif;background:#d8a94a;color:#120c02;border:0;border-radius:6px;padding:0 14px;cursor:pointer}
  #fbr{position:fixed;inset:0;z-index:10000;display:none;flex-direction:column;background:#f6f1e7;color:#1d1a16}
  #fbr.open{display:flex}
  #fbr header{display:flex;gap:10px;align-items:center;justify-content:space-between;padding:10px 16px;background:#0e1219;color:#eef0f4;font:700 14px Archivo,Arial,sans-serif}
  #fbr select{max-width:50vw;font:14px Archivo,Arial,sans-serif;padding:6px;border-radius:4px}
  #fbr-page{flex:1;overflow:auto;padding:28px max(18px,calc(50vw - 21rem));font:19px/1.7 "Source Serif 4",Georgia,serif}
  #fbr-page img{max-width:100%;height:auto}
  #fbr-page h1,#fbr-page h2,#fbr-page h3{font-family:Cinzel,Georgia,serif;line-height:1.2}
  #fbr nav{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 16px;background:#e9e1d2;font:700 14px Archivo,Arial,sans-serif}
  #fbr nav button{font:inherit;background:#0e1219;color:#eef0f4;border:0;border-radius:6px;padding:9px 14px;cursor:pointer}
  #fbr nav button:disabled{opacity:.35;cursor:default}
  .fbr-end{margin-top:2rem;padding:1rem;border:2px solid #d8a94a;border-radius:8px;font-family:Archivo,Arial,sans-serif}`;
  document.head.appendChild(Object.assign(document.createElement("style"), { textContent: css }));

  const el = (h) => { const t = document.createElement("template"); t.innerHTML = h.trim(); return t.content.firstChild; };
  const btn = el(`<button id="fbc-btn" aria-expanded="false" aria-controls="fbc">Ask about the books</button>`);
  const box = el(`<section id="fbc" role="dialog" aria-label="Book guide"><header>Book guide<button aria-label="Close">×</button></header><div id="fbc-log" aria-live="polite"></div><form><input name="q" autocomplete="off" maxlength="1200" placeholder="What should I read first?" aria-label="Your question"><button>Send</button></form></section>`);
  const rd = el(`<section id="fbr" role="dialog" aria-label="Reader"><header><span id="fbr-title"></span><select aria-label="Chapter"></select><button aria-label="Close reader">×</button></header><article id="fbr-page"></article><nav><button data-d="-1">‹ Back</button><span id="fbr-at"></span><button data-d="1">Next ›</button></nav></section>`);
  document.body.append(btn, box, rd);

  const log = box.querySelector("#fbc-log"), form = box.querySelector("form"), input = form.q;
  const history = [];
  let slug = null;
  const say = (role, text) => { const d = el(`<div class="fbc-m ${role === "user" ? "fbc-u" : "fbc-a"}"></div>`); d.textContent = text; log.append(d); log.scrollTop = log.scrollHeight; return d; };
  const toggle = (on) => { box.classList.toggle("open", on); btn.setAttribute("aria-expanded", on); if (on) input.focus(); };
  btn.onclick = () => toggle(!box.classList.contains("open"));
  box.querySelector("header button").onclick = () => toggle(false);
  say("assistant", "Hi! I'm Adam's book guide. Tell me what you like (prophecy, the Watchers, horror, true stories about power) and I'll find your next read, or open a free sample.");

  form.onsubmit = async (e) => {
    e.preventDefault();
    const q = input.value.trim(); if (!q) return;
    input.value = ""; say("user", q); history.push({ role: "user", content: q });
    const wait = say("assistant", "…");
    try {
      const r = await fetch(`${API}/chat`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ messages: history, slug, key }) });
      const d = await r.json();
      wait.textContent = d.reply || d.error || "Sorry, something went wrong.";
      if (d.reply) history.push({ role: "assistant", content: d.reply });
      if (d.slug) slug = d.slug;
      if (d.open) { const b = el(`<button class="fbc-open">Read sample now</button>`); b.onclick = () => openBook(d.open); log.append(b); log.scrollTop = log.scrollHeight; }
    } catch { wait.textContent = "I couldn't connect just now. Please try again."; }
  };

  // Reader: pages come from Supabase via the Worker, already cleaned to safe tags only.
  const page = rd.querySelector("#fbr-page"), sel = rd.querySelector("select"), at = rd.querySelector("#fbr-at");
  const [back, next] = rd.querySelectorAll("nav button");
  let book = null, n = 0;
  const lib = (route, body) => key
    ? fetch(`${API}/library/${route}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, key }) })
    : fetch(`${API}/library/${route}?` + new URLSearchParams(body));
  async function openBook(s) {
    rd.classList.add("open"); page.textContent = "Opening…";
    const d = await (await lib("contents", { slug: s })).json();
    if (d.error) { page.textContent = d.error; return; }
    book = d; rd.querySelector("#fbr-title").textContent = d.title + (d.full ? "" : " — free sample");
    sel.innerHTML = ""; d.pages.forEach((p, i) => sel.append(new Option(p.title, i)));
    show(0);
  }
  async function show(i) {
    n = i; sel.value = i; page.scrollTop = 0; page.textContent = "Loading…";
    const d = await (await lib("page", { slug: book.slug, page: i })).json();
    if (d.error) { page.textContent = d.error; return; }
    page.innerHTML = d.html;
    const lastPage = i === book.pages.length - 1;
    if (lastPage && !book.full) page.append(el(`<div class="fbr-end">That's the end of the free sample. Pick up the full book on this site to keep reading.</div>`));
    back.disabled = i === 0; next.disabled = lastPage;
    at.textContent = `${i + 1} / ${book.pages.length}`;
  }
  back.onclick = () => show(n - 1); next.onclick = () => show(n + 1);
  sel.onchange = () => show(Number(sel.value));
  rd.querySelector("header button").onclick = () => rd.classList.remove("open");
  addEventListener("keydown", (e) => { if (e.key === "Escape") { rd.classList.remove("open"); toggle(false); } });
  window.FaithfulReader = { open: openBook };
})();
