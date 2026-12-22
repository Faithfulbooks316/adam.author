// Pulls the opening of the story out of an EPUB, skipping the title page, copyright page and contents.
export type Block = { h?: string; p?: string };
const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "—", ndash: "–", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" };
const plain = (s: string) => s.replace(/<[^>]*>/g, "")
  .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
    if (e[0] !== "#") return NAMED[e] ?? m;
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1);
    return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "";
  }).replace(/\s+/g, " ").trim();
const words = (s: string) => (s.match(/\S+/g) ?? []).length;
const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, "i"))?.[1] ?? "";
const FRONT = /^(copyright|all rights reserved|title page|(table of )?contents|also by|other books|about the author|acknowledge?ments|dedication|isbn)/i;

export function blocksOf(html: string): Block[] {
  const body = (html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? html).replace(/<!--[\s\S]*?-->|<(script|style|head|nav|table)\b[\s\S]*?<\/\1>/gi, "");
  const out: Block[] = [];
  for (const m of body.matchAll(/<(h[1-6]|p|li|blockquote)\b[^>]*>([\s\S]*?)(?=<\/\1>|<(?:h[1-6]|p|li|blockquote)\b)/gi)) {
    const text = plain(m[2].replace(/<br[^>]*>/gi, " "));
    if (text) out.push(/^h/i.test(m[1]) ? { h: text } : { p: text });
  }
  return out;
}

export function sample(read: (name: string) => string | null, most = 2500): Block[] {
  const opfPath = attr(read("META-INF/container.xml")?.match(/<(?:\w+:)?rootfile\b[^>]*>/i)?.[0] ?? "", "full-path");
  const opf = read(opfPath);
  if (!opf) return [];
  const items = new Map([...opf.matchAll(/<(?:\w+:)?item\b[^>]*>/gi)].map(([t]) => [attr(t, "id"), t]));
  const base = "https://x/" + opfPath;
  const parts = [...opf.matchAll(/<(?:\w+:)?itemref\b[^>]*>/gi)].flatMap(([t]) => {
    const item = items.get(attr(t, "idref"));
    if (!item || /\bnav\b/.test(attr(item, "properties"))) return [];
    const html = read(decodeURIComponent(new URL(attr(item, "href"), base).pathname.slice(1)));
    if (!html) return [];
    const blocks = blocksOf(html);
    return [{ blocks, n: blocks.reduce((s, b) => s + words(b.p ?? ""), 0) }];
  });
  const limit = Math.min(most, Math.floor(parts.reduce((s, x) => s + x.n, 0) / 10));
  const isFront = (x: { blocks: Block[] }) => {
    const t = x.blocks.slice(0, 3).map((b) => b.h ?? b.p ?? "");
    return t.some((s) => FRONT.test(s)) || x.blocks.slice(0, 14).some((b) => /©|\bISBN\b|all rights reserved/i.test(b.p ?? ""));
  };
  let n = 0;
  const out: Block[] = [];
  for (const x of parts) {
    if (isFront(x) || (!out.length && x.n < 120)) continue;
    for (const b of x.blocks) {
      const w = words(b.p ?? "");
      if (n + w > limit) {
        while (out.length && out[out.length - 1].h) out.pop();
        return out;
      }
      n += w; out.push(b);
    }
  }
  return out;
}
