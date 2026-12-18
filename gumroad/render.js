// Renders Gumroad cover (1280x720) and thumbnail (600x600) graphics for each product.
// Usage: node gumroad/render.js   (from the repo root)
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const SRC = path.join(__dirname, 'src');
const OUT = path.join(__dirname, 'graphics');
fs.mkdirSync(OUT, { recursive: true });

const products = [
  {
    id: 'daughters',
    books: ['daughters-book.jpg'],
    accent: '#e0bd63',
    glow: 'rgba(224,189,99,.28)',
    kicker: "The Watchers' Countdown · Book One",
    hook: 'Two hundred Watchers came down on Mount Hermon wanting daughters.',
    sub: 'The story Genesis 6 only hints at, told from inside the descent.',
    chips: ['Full novel · EPUB', '50 chapters', 'Instant download'],
    price: 'FREE',
    priceNote: 'Start the series here',
  },
  {
    id: 'redhair',
    books: ['redhair-book.jpg'],
    accent: '#f26a35',
    glow: 'rgba(242,106,53,.30)',
    kicker: "The Watchers' Countdown · Book Two",
    hook: 'They never die of age. They never stop growing.',
    sub: 'Red-haired giants, a sealed door in the Grand Canyon, and seven years of war.',
    chips: ['Full novel · EPUB', 'Reads on any device', 'Instant download'],
    price: '$5.99',
    priceNote: 'or $9.99 with Book 3 + audiobook',
  },
  {
    id: 'xibalba',
    books: ['xibalba-book.jpg'],
    accent: '#d8b46a',
    glow: 'rgba(80,160,140,.28)',
    kicker: "The Watchers' Countdown · Book Three",
    hook: 'They weren’t counting to the end of the world. They were counting down to a jailbreak.',
    sub: 'Ebook + the complete audiobook, every chapter as its own MP3.',
    chips: ['EPUB ebook', 'Full audiobook · 48 MP3 tracks', 'Instant download'],
    price: '$5.99',
    priceNote: 'or $9.99 with Book 2',
  },
  {
    id: 'bundle',
    books: ['redhair-book.jpg', 'xibalba-book.jpg'],
    accent: '#f0a85a',
    glow: 'rgba(242,106,53,.25)',
    kicker: "The Watchers' Countdown · Books 2 & 3",
    hook: 'Two novels. One countdown. The giants are waking.',
    sub: 'Red Hair, Double Teeth + Watchers of Xibalba, with the full Xibalba audiobook.',
    chips: ['2 EPUB ebooks', 'Full audiobook · 48 MP3 tracks', 'Save $1.99'],
    price: '$9.99',
    priceNote: '$11.98 if bought separately',
  },
];

const fontsCss = fs.readFileSync(path.join(SRC, 'fonts.css'), 'utf8');
const url = (f) => 'file://' + path.join(SRC, f);

const base = (p) => `
<style>
${fontsCss.replace(/url\((f\d\.woff2)\)/g, (_, f) => `url(${url(f)})`)}
*{margin:0;padding:0;box-sizing:border-box}
body{background:#07080a;overflow:hidden;font-family:'Cormorant Garamond',serif;color:#f3ead8}
.bg{position:absolute;inset:-60px;background:url(${url(p.books[0])}) center/cover;filter:blur(38px) brightness(.32) saturate(1.2)}
.vignette{position:absolute;inset:0;background:radial-gradient(ellipse at 28% 50%, ${p.glow}, transparent 60%),linear-gradient(90deg, rgba(4,5,7,.15) 0%, rgba(4,5,7,.75) 55%, rgba(4,5,7,.92) 100%)}
.book{position:absolute;border-radius:3px;box-shadow:0 30px 60px rgba(0,0,0,.75),0 0 0 1px rgba(255,255,255,.06);background-size:cover;background-position:center}
.book::after{content:'';position:absolute;inset:0;border-radius:3px;background:linear-gradient(90deg,rgba(255,255,255,.18) 0,rgba(255,255,255,0) 3%,rgba(0,0,0,.25) 4%,rgba(0,0,0,0) 8%)}
.kicker{font-family:'Archivo',sans-serif;font-weight:600;letter-spacing:.22em;text-transform:uppercase;color:${p.accent}}
.hook{font-family:'Cinzel',serif;font-weight:800;line-height:1.12;color:#fbf4e4;text-shadow:0 2px 12px rgba(0,0,0,.6)}
.sub{font-style:italic;color:#d9cdb5}
.chips{display:flex;flex-wrap:wrap;gap:10px}
.chip{font-family:'Archivo',sans-serif;font-weight:600;border:1px solid ${p.accent}88;color:#f3ead8;background:rgba(0,0,0,.35);border-radius:999px}
.price{font-family:'Cinzel',serif;font-weight:800;color:#0b0b0c;background:${p.accent};border-radius:6px;display:inline-block;box-shadow:0 10px 30px ${p.glow}}
.pnote{font-family:'Archivo',sans-serif;font-weight:600;color:#cfc3aa;letter-spacing:.04em}
.author{font-family:'Cinzel',serif;font-weight:600;letter-spacing:.18em;color:#e9dfc9}
</style>`;

function coverHtml(p) {
  const two = p.books.length === 2;
  const books = two
    ? `<div class="book" style="left:70px;top:120px;width:270px;height:432px;transform:rotate(-6deg);background-image:url(${url(p.books[0])})"></div>
       <div class="book" style="left:230px;top:150px;width:290px;height:464px;transform:rotate(4deg);background-image:url(${url(p.books[1])})"></div>`
    : `<div class="book" style="left:110px;top:90px;width:340px;height:544px;transform:perspective(1400px) rotateY(12deg);background-image:url(${url(p.books[0])})"></div>`;
  return `<!doctype html><html><head><meta charset="utf-8">${base(p)}</head><body style="width:1280px;height:720px;position:relative">
  <div class="bg"></div><div class="vignette"></div>${books}
  <div style="position:absolute;left:600px;right:70px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center;gap:22px">
    <div class="kicker" style="font-size:16px">${p.kicker}</div>
    <div class="hook" style="font-size:${p.hook.length > 70 ? 38 : 46}px">${p.hook}</div>
    <div class="sub" style="font-size:25px">${p.sub}</div>
    <div class="chips">${p.chips.map((c) => `<span class="chip" style="font-size:15px;padding:8px 16px">${c}</span>`).join('')}</div>
    <div style="display:flex;align-items:center;gap:18px;margin-top:6px">
      <span class="price" style="font-size:40px;padding:8px 22px">${p.price}</span>
      <span class="pnote" style="font-size:16px">${p.priceNote}</span>
    </div>
    <div class="author" style="font-size:17px;margin-top:4px">ADAM J. HANRAHAN</div>
  </div></body></html>`;
}

function thumbHtml(p) {
  const two = p.books.length === 2;
  const books = two
    ? `<div class="book" style="left:95px;top:95px;width:230px;height:368px;transform:rotate(-7deg);background-image:url(${url(p.books[0])})"></div>
       <div class="book" style="left:265px;top:110px;width:240px;height:384px;transform:rotate(5deg);background-image:url(${url(p.books[1])})"></div>`
    : `<div class="book" style="left:170px;top:60px;width:260px;height:416px;background-image:url(${url(p.books[0])})"></div>`;
  return `<!doctype html><html><head><meta charset="utf-8">${base(p)}</head><body style="width:600px;height:600px;position:relative">
  <div class="bg"></div><div class="vignette" style="background:radial-gradient(ellipse at 50% 45%, ${p.glow}, transparent 65%)"></div>${books}
  <div style="position:absolute;left:0;right:0;bottom:34px;display:flex;justify-content:center;gap:12px;align-items:center">
    <span class="price" style="font-size:34px;padding:6px 20px">${p.price}</span>
    ${two ? '<span class="chip" style="font-size:15px;padding:8px 14px">2 ebooks + audiobook</span>' : p.id === 'xibalba' ? '<span class="chip" style="font-size:15px;padding:8px 14px">Ebook + audiobook</span>' : ''}
  </div></body></html>`;
}

(async () => {
  const browser = await chromium.launch();
  for (const p of products) {
    for (const [kind, html, w, h] of [
      ['cover', coverHtml(p), 1280, 720],
      ['thumb', thumbHtml(p), 600, 600],
    ]) {
      const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
      const file = path.join(OUT, `${p.id}-${kind}.html`);
      fs.writeFileSync(file, html);
      await page.goto('file://' + file);
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: path.join(OUT, `${p.id}-${kind}.png`) });
      await page.close();
      fs.unlinkSync(file);
    }
  }
  await browser.close();
  console.log('done');
})();
