// Daily tallies for the store: event + page + where the visit came from. Stores no IP, cookie, id or free text.
import { createClient } from "npm:@supabase/supabase-js@2";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const ORIGINS = /^https:\/\/(www\.)?faithfulboooks\.shop$/;
const EVENTS = new Set(["view", "sample", "claim", "buy", "paid"]);

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin") ?? "";
  const headers = { "Access-Control-Allow-Origin": ORIGINS.test(origin) ? origin : "https://faithfulboooks.shop", "Access-Control-Allow-Headers": "content-type", "Access-Control-Allow-Credentials": "true", Vary: "Origin" };
  const done = (status: number) => new Response(null, { status, headers });
  if (req.method === "OPTIONS") return done(204);
  if (req.method !== "POST" || !ORIGINS.test(origin)) return done(403);
  if (/bot|crawl|spider|preview|facebookexternalhit/i.test(req.headers.get("User-Agent") ?? "")) return done(204);
  const text = await req.text();
  if (text.length > 400) return done(413);
  let b: Record<string, unknown> = {};
  try { b = JSON.parse(text) ?? {}; } catch { return done(400); }
  const event = String(b.event ?? ""), slug = String(b.slug ?? ""), source = String(b.source ?? "direct");
  if (!EVENTS.has(event) || !/^[a-z0-9-]{0,60}$/.test(slug) || !/^[a-z0-9._-]{1,40}$/.test(source)) return done(400);
  const { error } = await db.rpc("count_event", { p_event: event, p_slug: slug, p_source: source });
  if (error) { console.error(error); return done(500); }
  return done(204);
});
