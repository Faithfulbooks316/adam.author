// The shelf and the in-browser EPUB reader. Access keys stay in the URL fragment and this browser.
const API = "https://yxgboxwgdadggaevczen.supabase.co/functions/v1/store/";
const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};
let shelf = store.get("fb-shelf", {});
let book, view, fileUrl;

async function call(name, body) {
  let r;
  try { r = await fetch(API + name, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); }
  catch { throw new Error("We can't reach the store. Check your connection and try again."); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "The store had a problem. Please try again.");
  return d;
}
const notice = (t, good) => { $("notice").textContent = t; $("notice").hidden = !t; $("notice").classList.toggle("good", !!good); };

const safe = (u) => { try { const x = new URL(u, location.origin); return x.protocol === "https:" || x.origin === location.origin ? x.href : null; } catch { return null; } };
function coverOf(own) {
  const src = own.cover && safe(own.cover);
  if (src) return Object.assign(new Image(), { src, alt: "" });
  return Object.assign(document.createElement("div"), { className: "textcover", textContent: own.title });
}
function drawShelf() {
  const rows = Object.entries(shelf).filter(([slug, own]) => /^[a-z0-9-]+$/.test(slug) && own?.key && own.title);
  $("saved").replaceChildren(...rows.map(([slug, own]) => {
    const row = document.createElement("article"), text = document.createElement("div");
    const img = coverOf(own);
    const h = Object.assign(document.createElement("h2"), { textContent: own.title });
    const p = Object.assign(document.createElement("p"), {
      textContent: own.receipt ? `Receipt ${own.receipt}. Keep it to open this book on another device.` : "Bookmark the reading page to open this book on another device." });
    const go = Object.assign(document.createElement("button"), { textContent: own.kind === "audiobook" ? "Listen" : "Read", onclick: () => { location.hash = `k=${own.key}&s=${slug}`; } });
    row.className = "owned"; text.append(h, p, go); row.append(img, text);
    return row;
  }));
  // Readers who have the free Book One but not the rest get one plain pointer to what comes next.
  const more = shelf["daughters-of-men"] && !shelf["red-hair-double-teeth"];
  if (more) $("saved").append(Object.assign(document.createElement("p"), { className: "onward", innerHTML: 'The story goes on in Books Two and Three. <a href="/watchers-countdown/">See the rest of the trilogy</a>' }));
  if (!rows.length) $("saved").textContent = "No books are saved in this browser yet.";
}
function showShelf() {
  view?.destroy(); book?.destroy(); view = book = null;
  if (fileUrl) URL.revokeObjectURL(fileUrl); fileUrl = null;
  stopAudio();
  $("reader").hidden = $("player").hidden = true; $("shelf").hidden = false; document.title = "My books | Faithful Books"; drawShelf();
}

const look = store.get("fb-look", { size: 110, light: false });
function applyLook() {
  if (view) {
    view.themes.fontSize(look.size + "%");
    const c = look.light ? ["#20170c", "#efe4cc"] : ["#e9dfca", "#0a0f10"];
    view.themes.override("color", c[0], true);
    view.themes.override("background", c[1], true);
    $("view").style.background = c[1];
  }
  $("paper").textContent = look.light ? "Dark page" : "Light page";
  store.set("fb-look", look);
}

const NEXT = {
  "daughters-of-men": ["/red-hair-double-teeth/", "Continue with Book Two, Red Hair, Double Teeth"],
  "red-hair-double-teeth": ["/watchers-of-xibalba/", "Continue with Book Three, Watchers of Xibalba"],
};
async function openKey(key, receipt, slug) {
  notice("");
  $("saved").textContent = "Opening your book…";
  const d = await call("open", { key, slug });
  for (const b of d.books) shelf[b.slug] = { key, title: b.title, kind: b.kind, cover: b.cover, receipt: receipt || shelf[b.slug]?.receipt };
  store.set("fb-shelf", shelf);
  // A trilogy purchase lands on the shelf so the reader can pick where to start.
  if (d.tracks) return listen(d, key);
  if (!d.url) { drawShelf(); notice(`All ${d.books.length} books are yours. Pick one to start.`, true); return; }
  const r = await fetch(d.url);
  if (!r.ok) throw new Error("The book file didn't load. Your copy is still reserved, so please try again.");
  const bytes = await r.arrayBuffer();
  $("shelf").hidden = true; $("reader").hidden = false;
  $("bookTitle").textContent = d.title;
  document.title = `${d.title} | Faithful Books`;
  fileUrl = URL.createObjectURL(new Blob([bytes], { type: "application/epub+zip" }));
  $("save").href = fileUrl; $("save").download = d.slug + ".epub";

  book = ePub(bytes);
  view = book.renderTo("view", { width: "100%", height: "100%", flow: "paginated", spread: "none" });
  view.themes.default({ body: { "font-family": "Georgia, serif !important", "line-height": "1.6 !important" }, a: { color: "inherit !important" } });
  // Links inside the book that leave the site open in a new tab.
  view.hooks.content.register((c) => c.document.querySelectorAll("a[href^=http]").forEach((a) => { a.target = "_blank"; a.rel = "noopener"; }));
  view.on("keyup", keys);
  const place = "fb-place-" + d.slug;
  view.on("relocated", (l) => {
    store.set(place, l.start.cfi);
    const opt = [...$("toc").options].find((o) => o.value.split("#")[0].endsWith(l.start.href));
    if (opt) $("toc").value = opt.value;
    $("prev").disabled = !!l.atStart; $("next").disabled = !!l.atEnd;
    const [href, text] = NEXT[d.slug] ?? ["/#library", "More books by Adam J. Hanrahan"];
    $("onward").href = href; $("onward").textContent = text; $("onward").hidden = !l.atEnd;
  });
  const nav = await book.loaded.navigation;
  const flat = (items, depth = 0) => items.flatMap((i) => [new Option("\u00a0\u00a0".repeat(depth) + i.label.trim(), i.href), ...flat(i.subitems ?? [], depth + 1)]);
  $("toc").replaceChildren(...flat(nav.toc));
  applyLook();
  await view.display(store.get(place, undefined)).catch(() => view.display());
}
function keys(e) {
  if (!view) return;
  if (e.key === "ArrowRight") view.next();
  if (e.key === "ArrowLeft") view.prev();
}
document.addEventListener("keyup", (e) => { if (e.target.tagName !== "SELECT") keys(e); });
$("next").onclick = () => view?.next();
$("prev").onclick = () => view?.prev();
$("toc").onchange = (e) => view?.display(e.target.value);
$("bigger").onclick = () => { look.size = Math.min(180, look.size + 10); applyLook(); };
$("smaller").onclick = () => { look.size = Math.max(80, look.size - 10); applyLook(); };
$("paper").onclick = () => { look.light = !look.light; applyLook(); };
$("toShelf").onclick = () => { location.hash = ""; };

// Audiobooks: one short-lived link per track, with the place kept in this browser.
let album = null;
const audio = $("audio");
function stopAudio() { album = null; audio.pause(); audio.removeAttribute("src"); audio.load(); }
const say = (t, bad) => { $("playerStatus").textContent = t; $("playerStatus").classList.toggle("bad", !!bad); };
function listen(d, key) {
  album = { ...d, key, at: -1 };
  $("shelf").hidden = true; $("player").hidden = false;
  $("playerTitle").textContent = d.title; document.title = `${d.title} | Faithful Books`;
  $("playerCover").replaceChildren(coverOf(shelf[d.slug]));
  $("tracks").replaceChildren(...d.tracks.map((t, i) => {
    const li = document.createElement("li");
    li.append(Object.assign(document.createElement("button"), { textContent: t.label, onclick: () => play(i, 0, true) }));
    return li;
  }));
  const saved = store.get("fb-place-" + d.slug, {});
  const i = d.tracks.findIndex((t) => t.id === saved.track);
  play(i < 0 ? 0 : i, i < 0 ? 0 : saved.time || 0, false);
}
async function trackLink(i) { return (await call("open", { key: album.key, slug: album.slug, track: album.tracks[i].id })).url; }
async function play(i, time, start) {
  const mine = album;
  if (!mine || i < 0 || i >= mine.tracks.length) return;
  mine.at = i; audio.pause();
  $("trackName").textContent = mine.tracks[i].label;
  [...$("tracks").children].forEach((li, n) => { if (n === i) li.firstChild.setAttribute("aria-current", "true"); else li.firstChild.removeAttribute("aria-current"); });
  $("trackPrev").disabled = i === 0; $("trackNext").disabled = i === mine.tracks.length - 1;
  say("Loading…");
  try {
    const url = await trackLink(i);
    if (album !== mine || mine.at !== i) return;
    audio.src = url; mine.linked = Date.now();
    audio.onloadedmetadata = () => { if (time) audio.currentTime = time; audio.playbackRate = +$("speed").value; };
    say("");
    if (start) await audio.play().catch(() => say("Press play to start."));
  } catch (e) { if (album === mine) say(e.message, true); }
}
const keep = () => { if (album && album.at >= 0 && audio.currentTime) store.set("fb-place-" + album.slug, { track: album.tracks[album.at].id, time: audio.currentTime }); };
let kept = 0;
audio.ontimeupdate = () => { if (Date.now() - kept > 5000) { kept = Date.now(); keep(); } };
audio.onpause = keep;
audio.onended = () => { if (album && album.at + 1 < album.tracks.length) play(album.at + 1, 0, true); };
// Links last six hours. If one runs out mid-listen, fetch a fresh one and carry on from the same spot.
audio.onerror = () => {
  if (!album || !audio.getAttribute("src")) return;
  if (Date.now() - album.linked > 60000) play(album.at, audio.currentTime, true);
  else say("This track didn't load. Check your connection and pick it again.", true);
};
$("trackPrev").onclick = () => album && play(album.at - 1, 0, true);
$("trackNext").onclick = () => album && play(album.at + 1, 0, true);
$("back15").onclick = () => { audio.currentTime = Math.max(0, audio.currentTime - 15); };
$("ahead30").onclick = () => { audio.currentTime += 30; };
$("speed").onchange = () => { audio.playbackRate = +$("speed").value; };
$("playerBack").onclick = (e) => { e.preventDefault(); location.hash = ""; };
$("trackSave").onclick = async () => {
  const b = $("trackSave"), i = album.at, t = album.tracks[i];
  b.disabled = true; say("Getting the track…");
  try {
    const r = await fetch(await trackLink(i));
    if (!r.ok) throw new Error("The track didn't download. Please try again.");
    const u = URL.createObjectURL(await r.blob());
    Object.assign(document.createElement("a"), { href: u, download: `${String(i + 1).padStart(3, "0")} ${t.label.replace(/[^\w .-]+/g, " ").trim()}.mp3` }).click();
    setTimeout(() => URL.revokeObjectURL(u), 60000); say("");
  } catch (e) { say(e.message, true); }
  b.disabled = false;
};

$("recover").onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target, s = f.querySelector(".buy-status"), b = f.querySelector("button");
  b.disabled = true; s.classList.remove("bad"); s.textContent = "Looking…";
  try {
    const d = await call("recover", { email: f.email.value, receipt: f.receipt.value });
    s.textContent = "";
    location.hash = `k=${d.key}&r=${d.receipt}`;
  } catch (err) { s.textContent = err.message; s.classList.add("bad"); }
  b.disabled = false;
};

// Back from Stripe's checkout page: confirm the payment once, then open the book like any other purchase.
async function fromStripe() {
  const u = new URL(location.href), id = u.searchParams.get("stripe");
  if (!id) return false;
  $("saved").textContent = "Confirming your payment…";
  for (let i = 0; ; i++) {
    try {
      const d = await call("stripe-confirm", { session_id: id });
      try { navigator.sendBeacon("https://yxgboxwgdadggaevczen.supabase.co/functions/v1/track", JSON.stringify({ event: "paid", slug: d.slug, source: sessionStorage.getItem("fb-from") || "direct" })); } catch { /* counting must never block a book */ }
      history.replaceState(null, "", "/read/");
      if (d.kind === "print") { showShelf(); notice(`Thank you. Your paperbacks are ordered. Keep your receipt number: ${d.receipt}.`, true); return true; }
      location.hash = `k=${d.key}&r=${d.receipt}`;
      return true;
    } catch (e) {
      // Card payments usually confirm at once; give a slow one a few more seconds before showing the message.
      if (i < 3 && !/valid|refunded|match/.test(e.message)) { await new Promise((r) => setTimeout(r, 2500)); continue; }
      history.replaceState(null, "", "/read/"); showShelf(); notice(e.message); return true;
    }
  }
}

async function route() {
  showShelf();
  const q = new URLSearchParams(location.hash.slice(1));
  if (!q.get("k")) return;
  try { await openKey(q.get("k"), q.get("r"), q.get("s") ?? undefined); }
  catch (e) { console.error(e); showShelf(); notice(e.message); }
}
addEventListener("hashchange", route);
fromStripe().then((handled) => { if (!handled || !location.hash) route(); });
