try { localStorage.setItem("fb-mine", "1"); } catch { /* private mode */ } // the owner's own visits are not counted
// The author's private page: upload books, set prices, see orders. The password is checked by Supabase on every call.
const API = "https://yxgboxwgdadggaevczen.supabase.co/functions/v1/studio/";
const $ = (id) => document.getElementById(id);
const LIMIT = 50 * 1024 * 1024, PART = 45 * 1024 * 1024;
let password = "", data = null, jobs = [];
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const mb = (n) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toFixed(1)} MB`);
const money = (c, cur = "USD") => (c ? new Intl.NumberFormat("en-US", { style: "currency", currency: cur }).format(c / 100) : "Free");

async function call(name, body = {}) {
  let r;
  try { r = await fetch(API + name, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, password }) }); }
  catch { throw new Error("We can't reach the studio. Check your connection and try again."); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "The studio had a problem. Please try again.");
  return d;
}

$("login").onsubmit = async (e) => {
  e.preventDefault();
  const s = e.target.querySelector(".buy-status"), b = e.target.querySelector("button");
  b.disabled = true; s.classList.remove("bad"); s.textContent = "Opening…";
  password = e.target.password.value.trim();
  try { await refresh(); $("login").hidden = true; $("desk").hidden = false; e.target.reset(); s.textContent = ""; }
  catch (err) { s.textContent = err.message; s.classList.add("bad"); }
  b.disabled = false;
};
async function refresh() { data = await call("load"); draw(); }
const filesOf = (slug) => data.files.filter((f) => f.book_slug === slug);
const holds = (b) => ["ebook", "audiobook"].includes(b.kind);

function draw() {
  const total = data.files.reduce((n, f) => n + Number(f.bytes), 0);
  $("state").textContent = `${{ live: "PayPal is live.", test: "PayPal is in test mode, so no real money moves.", off: "PayPal isn't connected yet, so paid books link to Gumroad." }[data.checkout]} ${data.files.length} files stored, ${mb(total)}.`;
  $("list").replaceChildren(...data.books.map(bookLine));
  const rows = data.orders.map((o) => el("tr", {}, el("td", { textContent: new Date(o.created_at).toLocaleDateString() }), el("td", { textContent: data.books.find((b) => b.slug === o.book_slug)?.title ?? o.book_slug }),
    el("td", { textContent: o.status === "free" ? "Free" : `${money(o.amount_cents, o.currency)} ${o.status}` }), el("td", { textContent: o.email ?? "" }), el("td", { textContent: o.receipt_code ?? "" })));
  $("orders").replaceChildren(rows.length ? el("table", {}, el("tr", {}, ...["Date", "Book", "Paid", "Email", "Receipt"].map((t) => el("th", { textContent: t }))), ...rows) : el("p", { textContent: "No orders yet." }));
}
function bookLine(b) {
  const files = filesOf(b.slug), wrap = el("div");
  const what = !holds(b) ? (b.kind === "bundle" ? `Bundle of ${b.includes.length} books` : "Paperbacks") : files.length ? (b.kind === "ebook" ? "EPUB uploaded" : `${files.length} tracks uploaded`) : "No file yet";
  const cover = b.cover ? el("img", { src: b.cover, alt: "" }) : el("div", { className: "textcover" });
  const btn = el("button", { className: "ghost", textContent: "Edit" });
  btn.setAttribute("aria-label", `Edit ${b.title}`);
  btn.onclick = () => { if (wrap.children.length > 1) wrap.lastChild.remove(); else wrap.append(editor(b)); };
  wrap.append(el("div", { className: "line" }, cover, el("div", {}, el("h3", { textContent: b.title }), el("p", { textContent: `${what}. ${b.active ? "Showing in the store." : "Hidden."}` })), el("span", { className: "money", textContent: money(b.price_cents) }), btn));
  return wrap;
}
function editor(b) {
  const isNew = !b, v = b ?? { title: "", subtitle: "", category: "", blurb: "", price_cents: 300, active: false, kind: "ebook" };
  const f = (label, name, val, extra = {}) => el("label", {}, label, el("input", { name, value: val ?? "", ...extra }));
  const status = el("p", { className: "buy-status" }); status.setAttribute("role", "status");
  const kind = el("select", { name: "kind" }, new Option("Ebook", "ebook"), new Option("Audiobook", "audiobook"));
  const form = el("form", { className: "edit" }, f("Title", "title", v.title, { required: true }), f("Subtitle", "subtitle", v.subtitle),
    el("div", { className: "two" }, f("Price in dollars (0 is free)", "price", (v.price_cents / 100).toFixed(2), { type: "number", min: 0, max: 500, step: "0.01", required: true }), f("Shelf", "category", v.category)),
    ...(isNew ? [el("div", { className: "two" }, el("label", {}, "Kind", kind), f("Web address, like my-new-book", "slug", "", { required: true, pattern: "[a-z0-9]+(-[a-z0-9]+)*" }))] : []),
    el("label", {}, "Description", el("textarea", { name: "blurb", value: v.blurb ?? "" })),
    el("label", { className: "check" }, el("input", { type: "checkbox", name: "active", checked: v.active }), "Show in the store"));
  if (!isNew) {
    form.append(el("label", {}, "New cover (JPG, PNG or WebP, up to 5 MB)", el("input", { type: "file", accept: ".jpg,.jpeg,.png,.webp", onchange: async (e) => {
      const file = e.target.files[0]; if (!file) return;
      status.textContent = "Uploading the cover…"; status.classList.remove("bad");
      try { if (file.size > 5242880) throw new Error("That cover is over 5 MB."); await put(b.slug, file, file.name, {}, () => {}); await refresh(); }
      catch (err) { status.textContent = err.message; status.classList.add("bad"); }
    } })));
    const files = filesOf(b.slug);
    if (files.length) form.append(el("ul", {}, ...files.map((x) => {
      const rm = el("button", { type: "button", className: "ghost", textContent: "Remove" });
      let sure = false;
      rm.onclick = async () => {
        if (!sure) { sure = true; rm.textContent = "Remove for good?"; return; }
        rm.disabled = true;
        try { await call("remove", { id: x.id }); await refresh(); } catch (err) { status.textContent = err.message; status.classList.add("bad"); rm.disabled = false; }
      };
      return el("li", {}, `${x.label} (${mb(Number(x.bytes))})`, rm);
    })));
  }
  form.append(el("div", { className: "row" }, el("button", { textContent: "Save" })), status);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const d = new FormData(form); status.textContent = "Saving…"; status.classList.remove("bad");
    try {
      await call("save", { slug: isNew ? d.get("slug") : b.slug, isNew, kind: d.get("kind"), title: d.get("title"), subtitle: d.get("subtitle"), category: d.get("category"), blurb: d.get("blurb"), price_cents: Math.round(Number(d.get("price")) * 100), active: d.get("active") === "on" });
      await refresh();
    } catch (err) { status.textContent = err.message; status.classList.add("bad"); }
  };
  return form;
}
$("addBook").onclick = () => { if (!$("list").querySelector(".fresh")) { const n = el("div", { className: "fresh" }, editor(null)); $("list").append(n); n.querySelector("input").focus(); } };

// ---- choosing files
const norm = (s) => s.toLowerCase().replace(/\.[a-z0-9]+$/, "").replace(/\(\d+\)/g, "").replace(/['\u2019]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const ext = (n) => n.split(".").pop().toLowerCase();
const isAudio = (n) => ["mp3", "m4a", "m4b"].includes(ext(n));
function guess(name, folder) {
  const kind = isAudio(name) ? "audiobook" : "ebook";
  const books = data.books.filter((b) => b.kind === kind), n = norm(name), f = norm(folder || "");
  const score = (b) => { const s = b.slug.replace(/-audiobook$/, ""), t = norm(b.title.replace(/: the audiobook/i, "")), bare = s.replace(/^the-/, "");
    return n === s ? 100 : [s, t, bare].some((x) => x && (n.startsWith(x) || n.replace(/^the-/, "").startsWith(x) || f.includes(x))) ? 50 + s.length : 0; };
  const best = books.map((b) => [score(b), b]).sort((a, b) => b[0] - a[0])[0];
  return best && best[0] ? best[1].slug : "";
}
const trackNo = (n) => { const m = n.match(/^\s*(\d{1,4})\b/); return m ? +m[1] : null; };
const label = (n) => n.replace(/\.[a-z0-9]+$/i, "").replace(/^\s*\d{1,4}\s*[-_. ]+/, "").replace(/_/g, " ").trim() || n;

async function take(list) {
  const s = $("sendStatus"); s.classList.remove("bad"); s.textContent = "Reading your files…";
  try {
    for (const file of list) {
      const e = ext(file.name);
      if (e === "zip") {
        const z = await JSZip.loadAsync(file);
        for (const x of Object.values(z.files)) {
          const parts = x.name.split("/"), base = parts.pop();
          if (x.dir || base.startsWith(".") || parts[0] === "__MACOSX" || !(ext(base) === "epub" || isAudio(base))) continue;
          add(new File([await x.async("blob")], base), parts.join("/"));
        }
      } else if (e === "epub" || isAudio(file.name)) add(file, file.webkitRelativePath?.split("/").slice(0, -1).join("/"));
    }
    jobs.sort((a, b) => a.file.name.localeCompare(b.file.name, undefined, { numeric: true }));
    s.textContent = jobs.length ? "Check that each file is matched to the right book, then press Upload." : "Choose EPUB, MP3, M4A, M4B or zip files.";
  } catch { s.textContent = "One of those files couldn't be opened. Try choosing it again."; s.classList.add("bad"); }
  drawJobs();
}
const add = (file, folder) => jobs.push({ file, slug: guess(file.name, folder), state: "", bad: false });
function drawJobs() {
  $("queue").replaceChildren(...jobs.map((j) => {
    const kind = isAudio(j.file.name) ? "audiobook" : "ebook";
    const pick = el("select", {}, new Option("Skip this file", ""), ...data.books.filter((b) => b.kind === kind).map((b) => new Option(b.title, b.slug)));
    pick.value = j.slug; pick.disabled = j.done || j.busy;
    pick.setAttribute("aria-label", `Book for ${j.file.name}`);
    // Tracks usually come as a set, so choosing a book for one fills in the tracks not matched yet.
    pick.onchange = () => { j.slug = pick.value; if (kind === "audiobook" && pick.value) jobs.forEach((o) => { if (!o.slug && !o.done && isAudio(o.file.name)) o.slug = pick.value; }); drawJobs(); };
    j.cell = el("span", { textContent: j.state, className: j.bad ? "bad" : "" });
    return el("div", { className: "job" }, el("span", { textContent: `${j.file.name} (${mb(j.file.size)})` }), pick, j.cell);
  }));
  $("send").hidden = !jobs.some((j) => j.slug && !j.done);
}
$("files").onchange = (e) => { const l = [...e.target.files]; e.target.value = ""; take(l); };
for (const t of ["dragover", "dragleave", "drop"]) $("drop").addEventListener(t, (e) => { e.preventDefault(); $("drop").classList.toggle("over", t === "dragover"); if (t === "drop") take([...e.dataTransfer.files]); });
for (const t of ["dragover", "drop"]) addEventListener(t, (e) => e.preventDefault());

// ---- sending files
function send(url, blob, mime, onpart) {
  return new Promise((ok, no) => {
    const x = new XMLHttpRequest();
    x.open("PUT", url); x.setRequestHeader("Content-Type", mime);
    x.upload.onprogress = (e) => e.lengthComputable && onpart(e.loaded / e.total);
    x.onload = () => (x.status < 300 ? ok() : no(new Error(x.status === 413 ? "Too big for storage." : "Storage refused the file. It may be full.")));
    x.onerror = () => no(new Error("The connection dropped. Press Upload to try again."));
    x.send(blob);
  });
}
async function put(slug, blob, name, extra, onpart) {
  const u = await call("upload", { slug, name });
  await send(u.url, blob, u.mime, onpart);
  await call("attach", { slug, path: u.path, ...extra });
}
// Splits a long MP3 between frames, so each part plays by itself. Returns null when no clean break is found.
const RATES = { 3: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], 2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160] };
const HZ = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
function frame(b, i) {
  if (b[i] !== 255 || (b[i + 1] & 0xe0) !== 0xe0) return 0;
  const ver = (b[i + 1] >> 3) & 3, layer = (b[i + 1] >> 1) & 3, br = b[i + 2] >> 4, sr = (b[i + 2] >> 2) & 3;
  if (ver === 1 || layer !== 1 || !br || br === 15 || sr === 3) return 0;
  return Math.floor(((ver === 3 ? 144 : 72) * RATES[ver === 3 ? 3 : 2][br] * 1000) / HZ[ver][sr]) + ((b[i + 2] >> 1) & 1);
}
async function split(file) {
  const cuts = [0];
  while (file.size - cuts.at(-1) > PART) {
    const at = cuts.at(-1) + PART, b = new Uint8Array(await file.slice(at, at + 32768).arrayBuffer());
    let hit = -1;
    for (let i = 0; i < 8192 && hit < 0; i++) { let p = i, ok = 0; while (ok < 4) { const n = frame(b, p); if (!n) break; p += n; ok++; } if (ok === 4) hit = i; }
    if (hit < 0) return null;
    cuts.push(at + hit);
  }
  return cuts.map((c, i) => file.slice(c, cuts[i + 1] ?? file.size));
}
$("send").onclick = async () => {
  const btn = $("send"), s = $("sendStatus"), todo = jobs.filter((j) => j.slug && !j.done);
  btn.disabled = true; s.classList.remove("bad");
  let done = 0, failed = 0;
  const next = {};
  for (const j of todo) {
    j.busy = true;
    const show = (t, bad) => { j.state = t; j.bad = !!bad; j.cell.textContent = t; j.cell.classList.toggle("bad", !!bad); };
    try {
      s.textContent = `Uploading ${done + failed + 1} of ${todo.length}. Keep this page open.`;
      if (!isAudio(j.file.name)) {
        if (j.file.size > LIMIT) throw new Error("Over 50 MB, which is too big.");
        await put(j.slug, j.file, j.file.name, { label: label(j.file.name) }, (p) => show(`${Math.round(p * 100)}%`));
      } else {
        let parts = [j.file];
        if (j.file.size > LIMIT) { parts = ext(j.file.name) === "mp3" ? await split(j.file) : null; if (!parts) throw new Error("Over 50 MB. Save it as smaller MP3s."); }
        // Positions leave room between tracks so a split chapter keeps its place.
        next[j.slug] ??= Math.max(0, ...filesOf(j.slug).map((f) => Math.ceil(f.position / 100)));
        const n = trackNo(j.file.name) ?? ++next[j.slug];
        for (let i = j.sent ?? 0; i < parts.length; i++) {
          await put(j.slug, parts[i], j.file.name, { position: n * 100 + i, label: label(j.file.name) + (parts.length > 1 ? `, part ${i + 1}` : "") }, (p) => show(`${Math.round(((i + p) / parts.length) * 100)}%`));
          j.sent = i + 1;
        }
      }
      j.done = true; done++; show("Uploaded");
    } catch (e) { failed++; show(e.message, true); }
    j.busy = false;
  }
  try { await refresh(); } catch { /* the uploads are safe; the list redraws next time */ }
  drawJobs(); btn.disabled = false;
  s.textContent = `${done} uploaded.${failed ? ` ${failed} didn't go through. Press Upload to try them again.` : ""}`;
  s.classList.toggle("bad", !!failed);
};
