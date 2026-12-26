import test from "node:test"; import assert from "node:assert/strict";
import app, { parse, clean, prompt } from "./src/index.js";
const books = [
  { slug: "daughters-of-men", title: "The Daughters of Men", kind: "ebook", price_cents: 0, ready: true, page: "/daughters-of-men/" },
  { slug: "psyops", title: "PSYOPS", kind: "ebook", price_cents: 300, ready: false, fallback_url: "https://adamhanrahan.gumroad.com" },
  { slug: "watchers-countdown", title: "Trilogy", kind: "bundle", price_cents: 999, ready: false, fallback_url: "https://adamhanrahan.gumroad.com/l/watchers-2-3" }];
test("markers become cards, unknown slugs are dropped", () => {
  const r = parse("Start here.\nBOOKS: daughters-of-men, made-up, [psyops]\nOPEN: daughters-of-men", books, null);
  assert.equal(r.reply, "Start here."); assert.deepEqual(r.books.map((b) => b.slug), ["daughters-of-men", "psyops"]); assert.equal(r.open, "daughters-of-men");
});
test("a book with no file never opens, and unconfirmed prices are not stated", () => {
  const r = parse("Hi\nOPEN: psyops\nBOOKS: psyops, watchers-countdown", books, null);
  assert.equal(r.open, null); assert.equal(r.books[0].price, ""); assert.equal(r.books[1].price, "");
  assert.ok(!prompt(books, null).includes("$3.00"));
});
test("history is trimmed and must end with the reader", () => {
  assert.equal(clean([{ role: "system", content: "x" }, { role: "user", content: "a".repeat(900) }])[0].content.length, 600);
  assert.deepEqual(clean([{ role: "assistant", content: "hi" }]), []); assert.deepEqual(clean("x"), []);
});
test("whole request: origin, limit, fallback model", async () => {
  globalThis.fetch = async () => Response.json({ books, checkout: null });
  const used = [];
  const env = { LIMIT: { limit: async () => ({ success: true }) }, AI: { run: async (m) => { used.push(m); if (used.length === 1) throw new Error("busy"); return { response: "Try it.\nBOOKS: psyops" }; } } };
  const ask = (o, e = env) => app.fetch(new Request("https://w/chat", { method: "POST", headers: { Origin: o }, body: JSON.stringify({ messages: [{ role: "user", content: "hi" }] }) }), e);
  assert.equal((await ask("https://evil.com")).status, 403);
  assert.equal((await ask("https://faithfulboooks.shop.evil.com")).status, 403);
  const r = await ask("https://faithfulboooks.shop"); assert.equal(r.status, 200); assert.equal((await r.json()).books[0].slug, "psyops"); assert.equal(used.length, 2);
  assert.equal((await ask("https://truth2power.netlify.app", { ...env, LIMIT: { limit: async () => ({ success: false }) } })).status, 429);
});
import { inline, sitemap } from "./src/pages.js";
test("catalog text can't break out of its script tag", () => { const s = inline({ t: "</script><b>" }); assert.ok(!s.includes("<")); assert.equal(JSON.parse(s).t, "</script><b>"); });
test("sitemap lists each page once", () => { const s = sitemap(books); assert.match(s, /\/book\/psyops\/</); assert.equal(s.match(/daughters-of-men/g).length, 1); });
