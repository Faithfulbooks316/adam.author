import json, html, pathlib
d = json.load(open('tasks.json'))
def sec(title, items, extra=None):
    return title, items
parts_md = [f"# {d['project']}\n\nUpdated: {d['updated']}\n\n> {d['instructions_for_assistant']}\n"]
parts_html = []
def fmt(it):
    s = f"[{it['id']}] {it['task']}"
    if it.get('campaign'): s += f" ({it['campaign']})"
    if it.get('owner'): s += f" - owner: {it['owner']}"
    if it.get('needs'): s += f" - needs {it['needs']}"
    return s
for key, title in [('needs_adam','Blocked on Adam'),('today','Today'),('on_hold','On hold'),('weekly','Weekly')]:
    parts_md.append(f"## {title}\n" + "\n".join("- " + fmt(i) for i in d[key]) + "\n")
    parts_html.append(f"<h2>{title}</h2><ul>" + "".join(f"<li>{html.escape(fmt(i))}</li>" for i in d[key]) + "</ul>")
parts_md.append("## Rules\n" + "\n".join(f"- {k}: {v}" for k,v in d['rules'].items()) + "\n")
parts_html.append("<h2>Rules</h2><ul>" + "".join(f"<li><b>{k}</b>: {html.escape(v)}</li>" for k,v in d['rules'].items()) + "</ul>")
open('TODAY.md','w').write("\n".join(parts_md))
open('index.html','w').write(f"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>{html.escape(d['project'])}</title>
<style>body{{font:16px/1.5 system-ui,sans-serif;max-width:760px;margin:2rem auto;padding:0 1rem;background:#111;color:#eee}}h1{{font-size:1.4rem}}h2{{margin-top:1.6rem;border-bottom:1px solid #444}}li{{margin:.3rem 0}}.n{{background:#222;padding:.8rem;border-left:4px solid #c33}}a{{color:#8cf}}</style></head><body>
<h1>{html.escape(d['project'])}</h1><p>Updated {d['updated']} &middot; <a href="tasks.json">tasks.json</a> &middot; <a href="TODAY.md">TODAY.md</a></p>
<p class="n">{html.escape(d['instructions_for_assistant'])}</p>{''.join(parts_html)}</body></html>""")
