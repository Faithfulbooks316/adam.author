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

function drawShelf() {
  const rows = Object.entries(shelf).filter(([slug, own]) => /^[a-z0-9-]+$/.test(slug) && own?.key && own.title);
  $("saved").replaceChildren(...rows.map(([slug, own]) => {
    const row = document.createElement("article"), text = document.createElement("div");
    const img = Object.assign(new Image(), { src: `/assets/${slug}.jpg`, alt: "" });
    const h = Object.assign(document.createElement("h2"), { textContent: own.title });
    const p = Object.assign(document.createElement("p"), {
      textContent: own.receipt ? `Receipt ${own.receipt}. Keep it to open this book on another device.` : "Bookmark the reading page to open this book on another device." });
    const go = Object.assign(document.createElement("button"), { textContent: "Read", onclick: () => { location.hash = `k=${own.key}&s=${slug}`; } });
    row.className = "owned"; text.append(h, p, go); row.append(img, text);
    return row;
  }));
  if (!rows.length) $("saved").textContent = "No books are saved in this browser yet.";
}
function showShelf() {
  view?.destroy(); book?.destroy(); view = book = null;
  if (fileUrl) URL.revokeObjectURL(fileUrl); fileUrl = null;
  $("reader").hidden = true; $("shelf").hidden = false; drawShelf();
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

async function openKey(key, receipt, slug) {
  notice("");
  $("saved").textContent = "Opening your book…";
  const d = await call("open", { key, slug });
  for (const b of d.books) shelf[b.slug] = { key, title: b.title, receipt: receipt || shelf[b.slug]?.receipt };
  store.set("fb-shelf", shelf);
  // A trilogy purchase lands on the shelf so the reader can pick where to start.
  if (!d.url) { drawShelf(); notice(`All ${d.books.length} books are yours. Pick one to start reading.`, true); return; }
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

async function route() {
  showShelf();
  const q = new URLSearchParams(location.hash.slice(1));
  if (!q.get("k")) return;
  try { await openKey(q.get("k"), q.get("r"), q.get("s") ?? undefined); }
  catch (e) { console.error(e); showShelf(); notice(e.message); }
}
addEventListener("hashchange", route);
route();
