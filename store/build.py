#!/usr/bin/env python3
"""Builds the static store pages into public/. Run: python3 build.py
Prices are not in here. The pages read them live from the books table in Supabase."""
import html, json, pathlib, re
from books import BOOKS

HERE = pathlib.Path(__file__).parent
OUT = HERE / "public"
SITE = "https://faithfulboooks.shop"
E = html.escape
TRILOGY = list(BOOKS)
BUNDLE = "watchers-countdown"
MAIL = "faithfulbookspublishing@outlook.com"
# Titles, blurbs and covers for the static book pages, so links shared on Facebook show the right book.
# Prices and buy buttons still load live from Supabase. Refresh this file from the store's /catalog address.
CATALOG = json.loads((HERE / "catalog.json").read_text())


def excerpt(fname, chap, start, _, count):
    t = (HERE / "src" / fname).read_text()
    i = t.index("#### " + chap)
    t = t[i:t.find("\n#### ", i + 5)]
    lines = [re.sub(r"\s+", " ", l).strip() for l in t.split("\n")]
    lines = [l for l in lines if l]
    k = next(n for n, l in enumerate(lines) if l.startswith(start))
    return "\n".join(f"<p>{E(l)}</p>" for l in lines[k:k + count])


def shell(title, desc, body, theme="gold", og=None, path="/", scripts="", robots=""):
    img = f'<meta property="og:image" content="{SITE}/assets/{og}">' if og else ""
    return f"""<!doctype html>
<html lang="en" data-theme="{theme}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{E(title)}</title>
<meta name="description" content="{E(desc)}">
<link rel="canonical" href="{SITE}{path}">
<meta property="og:title" content="{E(title)}">
<meta property="og:description" content="{E(desc)}">
<meta property="og:type" content="website">
{img}{robots}
<link rel="icon" href="/assets/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/store.css">
</head>
<body>
{body}
{scripts}
</body>
</html>
"""


NAV = f"""<header class="top"><a class="brand" href="/">Faithful Books</a>
<nav aria-label="Main"><a href="/daughters-of-men/">Book One</a><a href="/red-hair-double-teeth/">Book Two</a><a href="/watchers-of-xibalba/">Book Three</a><a href="/{BUNDLE}/">The trilogy</a><a href="/#library">All books</a><a href="/read/">My books</a></nav></header>"""
FOOT = f"""<footer class="foot"><p>© 2026 Adam J. Hanrahan. Published by Faithful Books.</p>
<p><a href="/#library">All books</a> <a href="/read/">Find my book</a> <a href="/privacy/">Privacy</a> <a href="mailto:{MAIL}">Contact</a></p></footer>"""
STORE_JS = '<script src="/assets/store.js" defer></script><script type="module" src="/assets/chat.js"></script>'


def buy(slug):
    return f'<div class="buy" data-buy="{slug}"><p class="buy-status" role="status">Loading the store…</p></div>'


def film(v, label):
    shape = "tall" if v["h"] > v["w"] else "wide"
    stem = v["src"].rsplit(".", 1)[0]
    return f"""<section class="film {shape}">
  <video controls playsinline preload="none" poster="/assets/{stem}-poster.jpg" width="{v['w']}" height="{v['h']}" src="/assets/{v['src']}" aria-label="{E(label)}"></video>
  <div><h2>{E(v['head'])}</h2><p>{E(v['text'])}</p></div>
</section>"""


def fan(cls="fan"):
    return f'<div class="{cls}">' + "".join(
        f'<img src="/assets/{s}.jpg" width="800" height="1280" alt="Cover of {E(BOOKS[s]["full"])}">' for s in TRILOGY) + "</div>"


def figures(quotes):
    return "\n".join(f"<figure><blockquote>{E(q)}</blockquote><figcaption>{E(c)}</figcaption></figure>" for q, c in quotes)


def pairs(items):
    return "\n".join(f"<div><h3>{E(h)}</h3><p>{E(p)}</p></div>" for h, p in items)


def paras(items):
    return "\n".join(f"<p>{E(p)}</p>" for p in items)


def book_page(slug, b):
    et, f, ch, st, _, n = b["excerpt"]
    ns, nh, np = b["next"]
    trailer = film(b["video"], f"Trailer for {b['full']}") if b["video"] else ""
    body = f"""{NAV}
<main>
<section class="hero">
  <img class="cover" src="/assets/{slug}.jpg" width="800" height="1280" alt="Cover of {E(b['full'])}" fetchpriority="high">
  <div class="hero-text">
    <p class="series">The Watchers' Countdown, Book {b['n']}</p>
    <h1><small>{E(b['over'])}</small>{E(b['title'])}</h1>
    <p class="hook">{E(b['hook'])}</p>
    <p class="lede">{E(b['lede'])}</p>
    {buy(slug)}
    <ul class="facts">{''.join(f'<li>{E(x)}</li>' for x in b['facts'])}</ul>
  </div>
</section>
{trailer}
<section class="story"><h2>{E(b['story_head'])}</h2>{paras(b['story'])}</section>
<section class="quotes" aria-label="Lines from the book">{figures(b['quotes'])}</section>
<section class="reasons"><h2>{E(b['reasons_head'])}</h2><div class="grid">{pairs(b['reasons'])}</div></section>
<section class="sample"><h2>Read the opening</h2><h3>{E(et)}</h3>
<div class="page">{excerpt(f, ch, st, _, n)}</div></section>
<section class="close"><h2>{E(b['close_head'])}</h2><p>{E(b['close'])}</p>{buy(slug)}</section>
<aside class="set">{fan("fan small")}<div><h2>Get the whole trilogy</h2>
<p>The fall, the war and the last day of the count. Three novels in one purchase, <span data-price="{BUNDLE}">together</span>.</p>
<a class="go" href="/{BUNDLE}/">See the trilogy</a></div></aside>
<aside class="next"><img src="/assets/{ns}.jpg" width="800" height="1280" alt="" loading="lazy"><div><h2>{E(nh)}</h2><p>{E(np)}</p><a href="/{ns}/">See {E(BOOKS[ns]['title'])}</a></div></aside>
<p class="note">{E(b['note'])}</p>
</main>
{FOOT}"""
    return shell(f"{b['full']} | Adam J. Hanrahan", b["meta"], body, b["theme"], f"{slug}.jpg", f"/{slug}/", STORE_JS)


BUNDLE_STORY = [
    "It starts with a promise made by frightened angels. Two hundred of them stand on a mountain, look down at the fires of men, and swear to fall together so that nobody has to carry the guilt alone. Everything in these three books is what that promise costs.",
    "They come down with gifts. That is the part people forget. They bring bronze and medicine and the roads of the stars, and every gift works. What they want in return is spoken quietly, or not at all. By the time anyone thinks to ask, there are children in the villages with hair like copper and two rows of teeth, and a priest is building a calendar that is really a clock.",
    "Then the children grow. They come up out of the Grand Canyon with their own hands full, and most peoples take what they are offered. On a high mesa, one people doesn't. The war that follows is long, and it comes down to a champion, an old pine, and a duel he knows is a trap.",
    "And then it is 2012. The clock has twenty-four days left on it. A crate arrives at a door in Boston, and a woman who doesn't believe a word of any of this checks her father's arithmetic and finds that it holds.",
    "Five thousand years. One question, asked over and over by someone who sounds as if he loves you: what would you like? And one answer that has ever worked. Keep your hands closed.",
]


def bundle_page():
    rows = "".join(f"""<article><img src="/assets/{s}.jpg" width="800" height="1280" alt="" loading="lazy"><div><p class="series">Book {b['n']}</p><h3>{E(b['title'])}</h3><p>{E(b['lede'])}</p><p><a href="/{s}/">Read more about {E(b['title'])}</a></p></div></article>""" for s, b in BOOKS.items())
    body = f"""{NAV}
<main>
<section class="hero">
  {fan()}
  <div class="hero-text">
    <p class="series">Three novels by Adam J. Hanrahan</p>
    <h1>The Watchers' Countdown</h1>
    <p class="hook">Two hundred fell. One people refused. The clock is still running.</p>
    <p class="lede">The complete trilogy, from the oath on Mount Hermon to the last morning of the Maya Long Count. All three EPUBs come straight from the author.</p>
    {buy(BUNDLE)}
    <ul class="facts"><li>Three novels, about 270,000 words</li><li>EPUB, read online or download</li><li>One purchase, one receipt, all three books</li></ul>
  </div>
</section>
<section class="story"><h2>One story, five thousand years long</h2>{paras(BUNDLE_STORY)}</section>
{film(dict(src="keep-your-hands-closed.mp4", w=1080, h=1920, head="Keep your hands closed", text="The bright one walks into a village with everything its people have ever wanted. He offers all of it. Then a whole plaza closes its hands. From Chapter 18 of The Daughters of Men."), "Keep Your Hands Closed, a scene from The Daughters of Men")}
<section class="inside"><h2>What's in the trilogy</h2>{rows}</section>
<section class="reasons" data-direct="{BUNDLE}" hidden><h2>What happens after you buy</h2><div class="grid">{pairs([
    ("The books open right away", "Pay with PayPal or a card. All three books land on your shelf on this site, ready to read in the browser."),
    ("You keep the files", "Download each EPUB and read it in Apple Books, Google Play Books, Kobo or any app that opens EPUB files."),
    ("You can get back in", "Your receipt number and PayPal email open your books again on another phone or computer."),
    ("The author gets paid", "You're buying from the man who wrote them, with no bookstore in between."),
])}</div></section>
<section class="close"><h2>Start on the mountain. Finish at the door.</h2>{buy(BUNDLE)}</section>
<section class="print" data-if="paperback-pair" hidden><h2>Rather hold them in your hands?</h2>
<p>Get The Daughters of Men and Red Hair, Double Teeth as a pair of paperbacks, sent to you by the author.</p>{buy("paperback-pair")}</section>
<p class="note">These are works of fiction. They draw on 1 Enoch and Genesis 6, and they don't represent the beliefs of the Hopi, the Maya or any other living people.</p>
</main>
{FOOT}"""
    return shell("The Watchers' Countdown: the complete trilogy | Adam J. Hanrahan",
                 "All three Watchers' Countdown novels by Adam J. Hanrahan as EPUBs: The Daughters of Men, Red Hair, Double Teeth, and Watchers of Xibalba.",
                 body, "gold", "red-hair-double-teeth.jpg", f"/{BUNDLE}/", STORE_JS)


def home_page():
    cards = "".join(f"""<article><a href="/{s}/"><img src="/assets/{s}.jpg" width="800" height="1280" alt="Cover of {E(b['full'])}"></a>
<h3><a href="/{s}/">{E(b['title'])}</a></h3><p>{E(b['hook'])}</p><p class="tag" data-price="{s}"></p></article>""" for s, b in BOOKS.items())
    body = f"""{NAV}
<main>
<section class="masthead">
  <h1><small>Adam Joseph</small>Hanrahan</h1>
  <p class="roles">Author, truth seeker, storyteller of the hidden realms</p>
  <p class="hook">“Where survival isn't the victory, staying human is.”</p>
  <p class="acts"><a class="go" href="/{BUNDLE}/">Get the trilogy</a> <a class="go ghost" href="/daughters-of-men/">Read Book One free</a></p>
</section>
<section class="shelfrow"><h2>The Watchers' Countdown</h2>
<p class="lede">The Book of Enoch says two hundred Watchers came down on Mount Hermon and took the daughters of men. These three novels follow what they started, from the oath on the mountain to the last day of the Maya count.</p>
<div class="three">{cards}</div></section>
<section class="offer"><div><h2>All three novels, straight from the author</h2><p>The complete trilogy as EPUBs, from the oath on Mount Hermon to the last day of the Maya count.</p></div>{buy(BUNDLE)}</section>
<section class="library" id="library"><h2>The full library</h2><div id="catalog"><p class="buy-status" role="status">Loading the books…</p></div></section>
<section class="about" id="about"><h2>About the author</h2>
<p>Adam Joseph Hanrahan is a bold voice in contemporary literature, fearlessly exploring the intersections of ancient wisdom, modern conspiracy, spiritual warfare, and cutting-edge technology. Drawing from personal experience with America's criminal justice system, deep research into governmental operations, and profound spiritual insights, he crafts narratives that challenge readers to question everything they think they know about reality.</p>
<p>Self-taught through seven years of trial and error, he developed a reliable method to go from conception to publishing within three months, and now mentors other first-time independent authors through the same process.</p></section>
<section class="reasons" id="services"><h2>For fellow authors</h2><div class="grid">{pairs([
    ("Formatting and editing, $20 an hour", "Professional formatting and editing for print and digital, guaranteed to meet your publisher's standards or your money back. Most projects take 15 to 20 hours."),
    ("Free first-time author consultation", "Five complete manuscripts came before the system that works. Email to set up a free call and learn how to go from idea to published book."),
])}</div></section>
<section class="contact" id="contact"><h2>Get in touch</h2>
<p>Books, press and author services: <a href="mailto:{MAIL}">{MAIL}</a></p>
<p>More from Adam: <a href="https://adamhanrahan.gumroad.com" target="_blank" rel="noopener">Gumroad</a>, <a href="https://ko-fi.com/faithfulbooks" target="_blank" rel="noopener">Ko-fi</a></p></section>
</main>
{FOOT}"""
    return shell("Adam Joseph Hanrahan, author | Faithful Books",
                 "Books by Adam J. Hanrahan: The Watchers' Countdown trilogy, spiritual warfare, government exposés and dark speculative fiction. Read Book One free.",
                 body, "home", "daughters-of-men.jpg", "/", STORE_JS)


READ = f"""<div id="shelf">{NAV}
<main class="shelf"><h1>My books</h1>
<p id="notice" class="alert" role="alert" hidden></p>
<div id="saved"></div>
<section class="find"><h2>Find my book</h2>
<p>Bought a book on another device? Enter the email on your PayPal account and the receipt number from your PayPal receipt, listed as the invoice ID. It starts with FB-.</p>
<form id="recover"><label>PayPal email<input type="email" name="email" autocomplete="email" required></label>
<label>Receipt number<input name="receipt" placeholder="FB-" autocomplete="off" required></label>
<button>Find my book</button><p class="buy-status" role="status"></p></form></section>
</main>{FOOT}</div>
<div id="player" hidden>{NAV}
<main class="listen"><p><a href="#" id="playerBack">Back to my books</a></p>
<div class="now"><div id="playerCover"></div><div><h1 id="playerTitle"></h1><p id="trackName" class="hook"></p>
<audio id="audio" controls preload="metadata"></audio>
<div class="controls"><button id="trackPrev">Previous</button><button id="back15">Back 15 seconds</button><button id="ahead30">Ahead 30 seconds</button><button id="trackNext">Next</button>
<label>Speed<select id="speed"><option>0.8</option><option selected>1</option><option>1.25</option><option>1.5</option><option>1.75</option><option>2</option></select></label></div>
<p><button id="trackSave" class="ghost">Download this track</button></p><p id="playerStatus" class="buy-status" role="status"></p></div></div>
<h2>Chapters</h2><ol id="tracks"></ol></main>{FOOT}</div>
<div id="reader" hidden>
<div class="bar"><button id="toShelf">My books</button><p id="bookTitle"></p>
<label class="toc"><span class="sr">Chapter</span><select id="toc"></select></label>
<button id="smaller" aria-label="Smaller text">A−</button><button id="bigger" aria-label="Larger text">A+</button>
<button id="paper">Light page</button><a id="save" download>Download EPUB</a></div>
<div id="view"></div>
<div class="turn"><button id="prev">Previous page</button><a id="onward" hidden></a><button id="next">Next page</button></div>
</div>"""


BOOK = f"""{NAV}
<main id="book"><section class="close"><p class="buy-status" role="status">Loading the book…</p></section></main>
{FOOT}"""

STUDIO = f"""<header class="top"><a class="brand" href="/">Faithful Books</a><nav><a href="/">See the store</a></nav></header>
<main class="studio"><h1>Studio</h1>
<form id="login"><label>Studio password<input type="password" name="password" autocomplete="current-password" required></label><button>Open the studio</button><p class="buy-status" role="status"></p></form>
<div id="desk" hidden>
<p id="state" class="state"></p>
<section id="drop"><h2>Add your files</h2>
<p>Drop EPUBs, audiobook tracks or a zip of them here. On a phone, tap Choose files and open Google Drive from the menu.</p>
<p><label class="pick">Choose files<input id="files" type="file" multiple accept=".epub,.mp3,.m4a,.m4b,.zip,application/epub+zip,audio/*"></label></p>
<div id="queue"></div><p><button id="send" hidden>Upload</button></p><p id="sendStatus" class="buy-status" role="status"></p></section>
<section><h2>Books</h2><div id="list"></div><p><button id="addBook" class="ghost">Add a book</button></p></section>
<section><h2>Recent orders</h2><div id="orders"></div></section>
</div></main>"""


def static_book(b):
    path = f"/book/{b['slug']}/"
    cover = f'<img class="cover" src="{E(b["cover"])}" alt="Cover of {E(b["title"])}">' if b["cover"] else ""
    body = f"""{NAV}
<main id="book"><section class="hero">{cover}<div class="hero-text"><p class="series">{E(b['category'] or '')}</p><h1>{E(b['title'])}</h1>
<p class="hook">{E(b['subtitle'] or '')}</p><p class="lede">{E(b['blurb'] or '')}</p><p class="buy-status" role="status">Loading the store…</p></div></section></main>
{FOOT}"""
    data = {"@context": "https://schema.org", "@type": "Book", "name": b["title"], "description": b["blurb"], "url": SITE + path, "bookFormat": "https://schema.org/EBook",
            "author": {"@type": "Person", "name": "Adam J. Hanrahan"}, "publisher": {"@type": "Organization", "name": "Faithful Books"}}
    if b["cover"]: data["image"] = SITE + b["cover"]
    ld = '<script type="application/ld+json">' + json.dumps(data, ensure_ascii=False).replace("<", "\\u003c") + "</script>"
    title = b["title"] + (f": {b['subtitle']}" if b["subtitle"] and len(b["title"] + b["subtitle"]) < 60 else "")
    return shell(f"{title} | Adam J. Hanrahan", b["blurb"] or b["title"], body, "home", b["cover"].removeprefix("/assets/") if b["cover"] else None, path, ld + STORE_JS)


PRIVACY = f"""{NAV}
<main><section class="privacy"><h1>Privacy</h1>
<p>This is what faithfulboooks.shop collects, and why.</p>
<h2>When you get a free book</h2><p>We keep the email address you enter and which book you opened. You only get emails about new books if you tick the box, and you can ask to be taken off the list at any time.</p>
<h2>When you buy</h2><p>PayPal and Gumroad handle payments on their own pages. We never see your card number. For orders paid here with PayPal, we keep your email, what you bought, the amount and the receipt number, so you can open your books again. For paperbacks we also keep the mailing address.</p>
<h2>When you use the book assistant</h2><p>Your questions go to an AI service run by Cloudflare to be answered. The conversation stays in your browser and we don't store it. Please don't share private details in it.</p>
<h2>Counting visits</h2><p>We keep daily totals of page views, samples opened and buy clicks, and which website people came from. The totals hold no names, email addresses or cookies. If your browser sends a Global Privacy Control signal, your visit isn't counted.</p>
<h2>What's saved in your browser</h2><p>Your shelf, your place in each book and your reading settings are saved on your own device. Clearing your browser data removes them.</p>
<h2>Who else is involved</h2><p>Netlify hosts the site, Supabase stores the books and orders, and Cloudflare runs the assistant. We don't sell your information.</p>
<h2>Ask us</h2><p>To see, correct or delete what we hold about you, email <a href="mailto:{MAIL}">{MAIL}</a>.</p>
</section></main>
{FOOT}"""


def put(path, text):
    p = OUT / path
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(text)


def main():
    noindex = '<meta name="robots" content="noindex">'
    for slug, b in BOOKS.items():
        put(f"{slug}/index.html", book_page(slug, b))
    put(f"{BUNDLE}/index.html", bundle_page())
    put("index.html", home_page())
    put("read/index.html", shell(
        "My books | Faithful Books", "Read or listen to the Faithful Books you own in your browser, or download them.", READ, path="/read/", robots=noindex,
        scripts="".join(f'<script src="/assets/{s}" defer></script>' for s in ("vendor/jszip.min.js", "vendor/epub.min.js", "read.js"))))
    put("book/index.html", shell("Book | Faithful Books", "A book by Adam J. Hanrahan.", BOOK, "home", path="/book/", scripts=STORE_JS).replace('<link rel="canonical" href="https://faithfulboooks.shop/book/">\n', ""))
    put("studio/index.html", shell("Studio | Faithful Books", "Private.", STUDIO, "home", path="/studio/", robots=noindex,
        scripts='<script src="/assets/vendor/jszip.min.js" defer></script><script src="/assets/studio.js" defer></script>'))
    put("404.html", shell("Page not found | Faithful Books", "That page isn't here.", f"""{NAV}
<main><section class="close"><h1>That page isn't here</h1><p>The link may be old. The books are all still on the shelf.</p><p><a class="go" href="/">See the books</a></p></section></main>{FOOT}""", "home", robots=noindex))
    singles = [b for b in CATALOG if not b["page"]]
    for b in singles:
        put(f"book/{b['slug']}/index.html", static_book(b))
    put("privacy/index.html", shell("Privacy | Faithful Books", "What faithfulboooks.shop collects, and why.", PRIVACY, "home", path="/privacy/"))
    pages = ["/", f"/{BUNDLE}/", *(f"/{s}/" for s in TRILOGY), *(f"/book/{b['slug']}/" for b in singles)]
    put("sitemap.xml", '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "".join(f"<url><loc>{SITE}{p}</loc></url>\n" for p in pages) + "</urlset>\n")
    put("robots.txt", f"User-agent: *\nAllow: /\nDisallow: /studio/\nSitemap: {SITE}/sitemap.xml\n")


main()
