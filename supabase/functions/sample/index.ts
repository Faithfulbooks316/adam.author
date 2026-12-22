// Faithful Books samples: opens a book's EPUB in private storage and returns only its opening as plain text.
// Public by design (verify_jwt off). It never returns the file, a link to it, or more than a tenth of the book.
import { createClient } from "npm:@supabase/supabase-js@2";
import { strFromU8, unzipSync } from "npm:fflate@0.8.2";
import { sample } from "./epub.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json", "Cache-Control": status === 200 ? "public, max-age=3600" : "no-store" },
});
const kept = new Map<string, unknown>();

Deno.serve(async (req) => {
  if (req.method !== "GET") return json({ error: "Not found" }, 404);
  const slug = new URL(req.url).searchParams.get("slug") ?? "";
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return json({ error: "That book isn't in the store." }, 404);
  try {
    const b = await db.from("books").select("title,kind").eq("slug", slug).eq("active", true).maybeSingle();
    if (b.error) throw b.error;
    if (!b.data || b.data.kind !== "ebook") return json({ error: "There's no sample for that one." }, 404);
    const f = await db.from("book_files").select("id,bucket,path").eq("book_slug", slug).order("position").order("created_at").limit(1).maybeSingle();
    if (f.error) throw f.error;
    if (!f.data) return json({ error: "The sample isn't up yet. Please check back soon." }, 404);
    if (!kept.has(f.data.id)) {
      const file = await db.storage.from(f.data.bucket).download(f.data.path);
      if (file.error) throw file.error;
      const zip = unzipSync(new Uint8Array(await file.data.arrayBuffer()), { filter: (e) => /\.(xml|opf|x?html?)$/i.test(e.name) && e.originalSize < 5_000_000 });
      const blocks = sample((name) => (zip[name] ? strFromU8(zip[name]) : null));
      if (!blocks.length) throw new Error("no readable text in " + slug);
      if (kept.size > 40) kept.clear();
      kept.set(f.data.id, blocks);
    }
    return json({ slug, title: b.data.title, blocks: kept.get(f.data.id) });
  } catch (e) {
    console.error(e);
    return json({ error: "The sample didn't open. Please try again." }, 500);
  }
});
