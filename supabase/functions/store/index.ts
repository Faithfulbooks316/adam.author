// Faithful Books store: PayPal and Stripe checkout, free claims, bundles, and private ebook and audiobook delivery.
// Public endpoint by design (verify_jwt off). Every file needs an access key,
// and prices always come from the books table, never from the browser.
// Secrets (Supabase > Edge Functions > Secrets): PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET, PAYPAL_ENV=live,
// STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET. Each payment method switches on when its keys are present.
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const PP_ID = (Deno.env.get("PAYPAL_CLIENT_ID") ?? "").trim();
const PP_SECRET = (Deno.env.get("PAYPAL_CLIENT_SECRET") ?? "").trim();
const PP_LIVE = (Deno.env.get("PAYPAL_ENV") ?? "").trim().toLowerCase() === "live";
const PP = PP_LIVE ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
const ST_KEY = (Deno.env.get("STRIPE_SECRET_KEY") ?? "").trim();
const ST_HOOK = (Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "").trim();
const ST_LIVE = ST_KEY.startsWith("sk_live_") || ST_KEY.startsWith("rk_live_");
// Stripe sends buyers back only to the store's own addresses.
const SITES = /^https:\/\/((www\.)?faithfulboooks\.shop|adam-author\.hanrahanadam508-86e\.workers\.dev|(www\.)?adamhanrahan\.com)$/;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, apikey, authorization",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

class Fail extends Error {
  constructor(public status: number, message: string) { super(message); }
}
const must = <T>(r: { data: T; error: unknown }): T => {
  if (r.error) { console.error(r.error); throw new Fail(500, "The store had a problem. Please try again."); }
  return r.data;
};
const randomHex = (n: number) =>
  [...crypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, "0")).join("");
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

async function sha256(s: string) {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
}
async function issueKey(orderId: string) {
  const key = randomHex(24);
  must(await db.from("access_keys").insert({ key_hash: await sha256(key), order_id: orderId }));
  return key;
}
const cleanEmail = (v: unknown) => {
  const e = String(v ?? "").trim().toLowerCase();
  if (e.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Fail(400, "Please enter a valid email address.");
  return e;
};
async function getBook(slug: unknown) {
  const b = must(await db.from("books").select("*").eq("slug", String(slug ?? "")).eq("active", true).maybeSingle());
  if (!b) throw new Fail(404, "That book isn't in the store.");
  return b as any;
}
const contents = (b: any): string[] => (b.kind === "bundle" ? b.includes : [b.slug]);

// Slugs that have at least one file to deliver.
async function stocked(): Promise<Set<string>> {
  const seen = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const rows = must(await db.from("book_files").select("book_slug").order("id").range(from, from + 999)) as any[];
    rows.forEach((r) => seen.add(r.book_slug));
    if (rows.length < 1000) return seen;
  }
}
const isReady = (b: any, have: Set<string>) =>
  b.kind === "print" || (contents(b).length > 0 && contents(b).every((s) => have.has(s)));
// Nobody can pay for, or claim, a book whose file isn't uploaded.
async function mustBeReady(b: any) {
  if (!isReady(b, await stocked())) throw new Fail(503, "This book isn't ready yet. You have not been charged.");
}

// What the buyer gets back once an order is good. Print orders ship, so they carry no reading key.
async function handOver(order: any) {
  const b = must(await db.from("books").select("kind").eq("slug", order.book_slug).single()) as any;
  if (b.kind === "print") return { slug: order.book_slug, kind: "print", receipt: order.receipt_code };
  return { slug: order.book_slug, kind: b.kind, key: await issueKey(order.id), receipt: order.receipt_code };
}
const what = (book: any) => (book.kind === "print" ? book.title : `${book.title} (${book.kind === "audiobook" ? "audiobook" : "EPUB"})`).slice(0, 127);

// ---------- PayPal ----------
async function paypal(path: string, init: RequestInit = {}) {
  if (!PP_ID || !PP_SECRET) throw new Fail(503, "PayPal checkout isn't switched on yet.");
  const t = await fetch(`${PP}/v1/oauth2/token`, {
    method: "POST",
    headers: { Authorization: "Basic " + btoa(`${PP_ID}:${PP_SECRET}`), "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
  });
  if (!t.ok) { console.error("paypal auth", t.status); throw new Fail(502, "PayPal isn't responding. Please try again."); }
  const { access_token } = await t.json();
  const r = await fetch(PP + path, {
    ...init,
    headers: { Authorization: `Bearer ${access_token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  return { ok: r.ok, status: r.status, body: await r.json().catch(() => ({})) };
}

// ---------- Stripe ----------
async function stripe(path: string, form?: Record<string, string>) {
  if (!ST_KEY) throw new Fail(503, "Card checkout isn't switched on yet.");
  const r = await fetch("https://api.stripe.com/v1/" + path, {
    method: form ? "POST" : "GET",
    headers: { Authorization: `Bearer ${ST_KEY}`, ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
    body: form ? new URLSearchParams(form) : undefined,
  });
  return { ok: r.ok, status: r.status, body: await r.json().catch(() => ({})) as any };
}
// Marks a Stripe order paid once Stripe confirms the money and the amount matches. Safe to run twice.
async function settleStripe(order: any, s: any) {
  if (order.status === "paid") return order;
  if (order.status === "refunded") throw new Fail(403, "That order was refunded.");
  const shipping = s.collected_information?.shipping_details ?? s.shipping_details ?? null;
  const email = s.customer_details?.email?.toLowerCase() ?? null;
  if (s.payment_status !== "paid") {
    if (s.status === "complete") must(await db.from("orders").update({ status: "pending", email }).eq("id", order.id));
    throw new Fail(409, `Your payment is still clearing. Your receipt number is ${order.receipt_code}. Use it under Find my book once it clears.`);
  }
  if (s.amount_total !== order.amount_cents || String(s.currency).toUpperCase() !== order.currency) {
    console.error("stripe mismatch", s.id, s.amount_total, s.currency);
    throw new Fail(409, "The payment didn't match the order. Please contact us with your receipt.");
  }
  const row = must(await db.from("orders").update({
    status: "paid", email, paid_at: new Date().toISOString(),
    shipping: shipping ? { name: shipping.name ?? null, address: shipping.address ?? null } : null,
  }).eq("id", order.id).select("*").single());
  return row as any;
}
async function stripeOrder(sessionId: string) {
  const order = must(await db.from("orders").select("*").eq("stripe_session_id", sessionId).maybeSingle()) as any;
  if (!order) throw new Fail(404, "We can't find that order.");
  return order;
}
// Stripe signs each webhook with STRIPE_WEBHOOK_SECRET: "t=<time>,v1=<hmac of time.body>".
async function stripeSigned(body: string, header: string) {
  if (!ST_HOOK) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=", 2)).filter((p) => p.length === 2).map(([k, v]) => [k, v]));
  const all = header.split(",").filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  const t = Number(parts.t);
  if (!t || Math.abs(Date.now() / 1000 - t) > 300 || !all.length) return false;
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(ST_HOOK), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const want = hex(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`${t}.${body}`)));
  return all.some((v) => v.length === want.length && [...v].reduce((d, c, i) => d | (c.charCodeAt(0) ^ want.charCodeAt(i)), 0) === 0);
}
async function stripeWebhook(req: Request) {
  const body = await req.text();
  if (!(await stripeSigned(body, req.headers.get("Stripe-Signature") ?? ""))) return json({ error: "Bad signature" }, 400);
  const ev = JSON.parse(body);
  if (["checkout.session.completed", "checkout.session.async_payment_succeeded"].includes(ev.type)) {
    const s = ev.data?.object ?? {};
    const order = must(await db.from("orders").select("*").eq("stripe_session_id", String(s.id)).maybeSingle()) as any;
    if (order) await settleStripe(order, s).catch((e) => { if (!(e instanceof Fail && e.status === 409)) throw e; });
  }
  return json({ received: true });
}

type Route = (b: Record<string, unknown>, req: Request) => Promise<unknown>;
const routes: Record<string, Route> = {
  async catalog() {
    const rows = must(await db.from("books")
      .select("slug,title,subtitle,price_cents,currency,kind,includes,category,blurb,cover,page,fallback_url,links")
      .eq("active", true).order("series_position")) as any[];
    const have = await stocked();
    const paypalOn = !!(PP_ID && PP_SECRET);
    return {
      books: rows.map((b) => ({ ...b, ready: isReady(b, have) })),
      // Non-null whenever any way to pay is on. client_id is set only when PayPal is.
      checkout: paypalOn || ST_KEY ? { client_id: paypalOn ? PP_ID : null, live: PP_LIVE, stripe: !!ST_KEY, stripe_live: ST_LIVE } : null,
    };
  },

  // ----- PayPal -----
  async "create-order"(b) {
    const book = await getBook(b.slug);
    if (book.price_cents === 0) throw new Fail(400, "This book is free. No payment is needed.");
    await mustBeReady(book);
    const print = book.kind === "print";
    const receipt = "FB-" + randomHex(8).toUpperCase();
    const r = await paypal("/v2/checkout/orders", {
      method: "POST",
      body: JSON.stringify({
        intent: "CAPTURE",
        purchase_units: [{
          custom_id: book.slug,
          invoice_id: receipt,
          description: what(book),
          amount: { currency_code: book.currency, value: (book.price_cents / 100).toFixed(2) },
        }],
        application_context: {
          shipping_preference: print ? "GET_FROM_FILE" : "NO_SHIPPING", user_action: "PAY_NOW", brand_name: "Faithful Books",
        },
      }),
    });
    if (!r.ok) { console.error("create", r.status, r.body); throw new Fail(502, "PayPal couldn't start the order. You have not been charged."); }
    must(await db.from("orders").insert({
      book_slug: book.slug, kind: "paid", provider: "paypal", paypal_order_id: r.body.id, receipt_code: receipt,
      amount_cents: book.price_cents, currency: book.currency,
    }));
    return { id: r.body.id };
  },

  async "capture-order"(b) {
    const id = String(b.order_id ?? "");
    if (!/^[A-Z0-9]{8,32}$/i.test(id)) throw new Fail(400, "That order number isn't valid.");
    const order = must(await db.from("orders").select("*").eq("paypal_order_id", id).maybeSingle()) as any;
    if (!order) throw new Fail(404, "We can't find that order.");
    if (order.status === "refunded") throw new Fail(403, "That order was refunded.");
    if (order.status !== "paid") {
      let r = await paypal(`/v2/checkout/orders/${id}/capture`, {
        method: "POST", headers: { "PayPal-Request-Id": `cap-${id}`, Prefer: "return=representation" }, body: "{}",
      });
      const issue = r.body?.details?.[0]?.issue;
      if (!r.ok && issue === "INSTRUMENT_DECLINED") return { retry: true };
      if (!r.ok && issue === "ORDER_ALREADY_CAPTURED") r = await paypal(`/v2/checkout/orders/${id}`);
      if (!r.ok) { console.error("capture", r.status, r.body); throw new Fail(502, "PayPal couldn't finish the payment. Check PayPal before you try again."); }
      const unit = r.body?.purchase_units?.[0];
      const cap = unit?.payments?.captures?.[0];
      const paid = Math.round(Number(cap?.amount?.value) * 100);
      const email = r.body?.payer?.email_address?.toLowerCase() ?? null;
      const shipping = unit?.shipping ? { name: unit.shipping.name?.full_name ?? null, address: unit.shipping.address ?? null } : null;
      if (cap?.status === "PENDING") {
        must(await db.from("orders").update({ status: "pending", paypal_capture_id: cap.id, email, shipping }).eq("id", order.id));
        throw new Fail(409, `PayPal is still clearing your payment. Your receipt number is ${order.receipt_code}. Use it under Find my book once the payment clears.`);
      }
      if (cap?.status !== "COMPLETED" || paid !== order.amount_cents || cap.amount.currency_code !== order.currency) {
        console.error("capture mismatch", id, cap?.status, paid);
        throw new Fail(409, "The payment didn't match the order. Please contact us with your PayPal receipt.");
      }
      must(await db.from("orders").update({ status: "paid", paypal_capture_id: cap.id, email, shipping, paid_at: new Date().toISOString() }).eq("id", order.id));
    }
    return await handOver(order);
  },

  // ----- Stripe: hosted checkout page, then back to /read/ -----
  async "stripe-session"(b, req) {
    const book = await getBook(b.slug);
    if (book.price_cents === 0) throw new Fail(400, "This book is free. No payment is needed.");
    await mustBeReady(book);
    const origin = req.headers.get("Origin") ?? "";
    const site = SITES.test(origin) ? origin : "https://faithfulboooks.shop";
    const receipt = "FB-" + randomHex(8).toUpperCase();
    const form: Record<string, string> = {
      mode: "payment",
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": book.currency.toLowerCase(),
      "line_items[0][price_data][unit_amount]": String(book.price_cents),
      "line_items[0][price_data][product_data][name]": what(book),
      success_url: `${site}/read/?stripe={CHECKOUT_SESSION_ID}`,
      cancel_url: `${site}${book.page || `/book/${book.slug}/`}`,
      "metadata[slug]": book.slug,
      "metadata[receipt]": receipt,
      "payment_intent_data[description]": `${what(book)}, receipt ${receipt}`,
      "payment_intent_data[metadata][receipt]": receipt,
    };
    if (book.kind === "print") form["shipping_address_collection[allowed_countries][0]"] = "US";
    const r = await stripe("checkout/sessions", form);
    if (!r.ok || !r.body.url) { console.error("stripe session", r.status, r.body?.error?.message); throw new Fail(502, "Card checkout couldn't start. You have not been charged."); }
    must(await db.from("orders").insert({
      book_slug: book.slug, kind: "paid", provider: "stripe", stripe_session_id: r.body.id, receipt_code: receipt,
      amount_cents: book.price_cents, currency: book.currency,
    }));
    return { url: r.body.url };
  },

  async "stripe-confirm"(b) {
    const id = String(b.session_id ?? "");
    if (!/^cs_(live|test)_[A-Za-z0-9]{10,200}$/.test(id)) throw new Fail(400, "That order number isn't valid.");
    let order = await stripeOrder(id);
    if (order.status !== "paid") {
      const r = await stripe(`checkout/sessions/${id}`);
      if (!r.ok) { console.error("stripe get", r.status); throw new Fail(502, "We couldn't check your payment. Please try again in a moment."); }
      order = await settleStripe(order, r.body);
    }
    return await handOver(order);
  },

  async "claim-free"(b) {
    const book = await getBook(b.slug);
    if (book.price_cents !== 0 || !["ebook", "audiobook"].includes(book.kind)) throw new Fail(403, "This book isn't free.");
    await mustBeReady(book);
    const email = cleanEmail(b.email);
    const newsletter = b.newsletter === true;
    const row = must(await db.from("orders").insert({ book_slug: book.slug, kind: "free", provider: "free", status: "free", email, newsletter }).select("id").single()) as any;
    return { slug: book.slug, kind: book.kind, key: await issueKey(row.id) };
  },

  // Lost link: the FB- receipt number plus the email used to pay.
  async recover(b) {
    const email = cleanEmail(b.email);
    const code = String(b.receipt ?? "").trim().toUpperCase();
    const nope = new Fail(404, "No purchase matches that email and receipt number.");
    if (!/^FB-[A-F0-9]{16}$/.test(code)) throw nope;
    let order = must(await db.from("orders").select("*").eq("receipt_code", code).eq("email", email).maybeSingle()) as any;
    if (!order || !["paid", "pending"].includes(order.status)) throw nope;
    if (order.status === "pending" && order.stripe_session_id) {
      const r = await stripe(`checkout/sessions/${order.stripe_session_id}`);
      if (!r.ok) throw new Fail(409, "Your payment is still clearing. Please try again later.");
      order = await settleStripe(order, r.body);
    } else if (order.status === "pending") {
      const r = await paypal(`/v2/payments/captures/${order.paypal_capture_id}`);
      if (!r.ok || r.body.status !== "COMPLETED") throw new Fail(409, "PayPal is still clearing this payment. Please try again later.");
      if (Math.round(Number(r.body.amount?.value) * 100) !== order.amount_cents || r.body.amount?.currency_code !== order.currency) throw nope;
      must(await db.from("orders").update({ status: "paid", paid_at: new Date().toISOString() }).eq("id", order.id));
    }
    const d = await handOver(order);
    if (d.kind === "print") throw new Fail(409, "That receipt is for paperbacks, which come by mail. Please contact us about your delivery.");
    return d;
  },

  // Lists every book the key covers. With a slug, an ebook also gets a short-lived file link and an
  // audiobook gets its track list. With a slug and a track, returns a link to that track.
  async open(b) {
    const key = String(b.key ?? "");
    const bad = new Fail(403, "This reading link isn't valid.");
    if (!/^[a-f0-9]{48}$/.test(key)) throw bad;
    const hash = await sha256(key);
    const row = must(await db.from("access_keys").select("order_id, orders(status, books(slug,kind,includes))").eq("key_hash", hash).maybeSingle()) as any;
    if (!row || !["paid", "free"].includes(row.orders.status) || row.orders.books.kind === "print") throw bad;
    const slugs = contents(row.orders.books);
    const owned = must(await db.from("books").select("slug,title,kind,cover").in("slug", slugs).order("series_position")) as any[];
    const want = b.slug ? String(b.slug) : owned.length === 1 ? owned[0].slug : null;
    if (!b.track) await db.from("access_keys").update({ last_used_at: new Date().toISOString() }).eq("key_hash", hash);
    if (!want) return { books: owned };
    const book = owned.find((f) => f.slug === want);
    if (!book) throw new Fail(403, "That book isn't part of this purchase.");
    const files = must(await db.from("book_files").select("id,bucket,path,label,bytes").eq("book_slug", want).order("position").order("created_at").limit(1000)) as any[];
    const gone = new Fail(503, "The book file isn't available right now. Your copy is still reserved, so please try again later.");
    if (!files.length) throw gone;
    const link = async (f: any, seconds: number) => {
      const s = await db.storage.from(f.bucket).createSignedUrl(f.path, seconds);
      if (s.error) { console.error(s.error); throw gone; }
      return s.data.signedUrl;
    };
    if (book.kind === "audiobook") {
      if (b.track) {
        const f = files.find((x) => x.id === String(b.track));
        if (!f) throw new Fail(404, "That track isn't part of this book.");
        return { track: f.id, url: await link(f, 6 * 3600) };
      }
      return { books: owned, slug: want, title: book.title, kind: book.kind, tracks: files.map(({ id, label, bytes }) => ({ id, label, bytes })) };
    }
    return { books: owned, slug: want, title: book.title, kind: book.kind, url: await link(files[0], 120) };
  },
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const name = new URL(req.url).pathname.split("/").pop() ?? "";
  try {
    if (name === "stripe-webhook" && req.method === "POST") return await stripeWebhook(req);
    const route = Object.hasOwn(routes, name) ? routes[name] : null;
    if (!route || (req.method !== "POST" && name !== "catalog")) return json({ error: "Not found" }, 404);
    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    return json(await route(body && typeof body === "object" ? body : {}, req));
  } catch (e) {
    if (e instanceof Fail) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: "The store had a problem. Please try again." }, 500);
  }
});
