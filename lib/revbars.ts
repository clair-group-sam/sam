/* DOC-18 (07/12, Guillaume) · revision bars. The authority must see what changed in a revision: a bar runs along every passage that
 * differs from the revision it was written from. A manual that comes from Web Manuals carries the bars its publisher put. A revision
 * written in S.A.M. gets them here, computed when the chapter is shown (screen, PDF): its text against the text it started from
 * (body.base_html). Nothing is stored in the text, so a bar can never outlive its revision. */

const LEAF = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "table", "figure", "blockquote", "pre", "li"]);
const VOID = new Set(["img", "br", "hr", "input", "col", "meta", "link", "area", "source", "wbr"]);
type Block = { start: number; end: number; tag: string; openEnd: number; sig: string };

/** What a block says, whatever its mark-up: its words, and the pictures it shows. */
const sigOf = (html: string) => {
  const imgs = [...html.matchAll(/<img\b[^>]*\bsrc="([^"]*)"/gi)].map((m) => m[1].split("?")[0]).join(",");
  const text = html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim().toLowerCase();
  return text + (imgs ? ` ¦${imgs}` : "");
};

/** The blocks a reader sees as units — paragraphs, titles, list items, tables, figures — wherever the wrappers put them. */
export function leafBlocks(html: string): Block[] {
  const out: Block[] = []; const stack: string[] = []; let open: { start: number; depth: number; tag: string; openEnd: number } | null = null;
  const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b[^>]*?(\/?)>/g; let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    if (!m[2]) continue; const tag = m[2].toLowerCase();
    if (m[1]) { // closing tag: back to the matching opening one, tolerant of mark-up that forgot to close
      const at = stack.lastIndexOf(tag); if (at < 0) continue; stack.length = at;
      if (open && stack.length <= open.depth) { const end = re.lastIndex; const inner = html.slice(open.start, end); const sig = sigOf(inner); if (sig) out.push({ start: open.start, end, tag: open.tag, openEnd: open.openEnd, sig }); open = null; }
      continue;
    }
    if (VOID.has(tag) || m[3]) continue;
    if (!open && LEAF.has(tag)) open = { start: m.index, depth: stack.length, tag, openEnd: re.lastIndex };
    stack.push(tag);
  }
  return out;
}

/** The blocks of `now` that are not in `base` in the same order (longest common run kept), and where something was removed. */
function changedBlocks(base: string[], now: string[]): Set<number> {
  const n = base.length, m = now.length; const changed = new Set<number>();
  if (!n) { for (let j = 0; j < m; j++) changed.add(j); return changed; }
  if (n * m > 6_000_000) { const had = new Map<string, number>(); for (const s of base) had.set(s, (had.get(s) ?? 0) + 1); now.forEach((s, j) => { const c = had.get(s) ?? 0; if (c) had.set(s, c - 1); else changed.add(j); }); return changed; }
  const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = base[i] === now[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (base[i] === now[j]) { i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { // a block of the base is gone: the bar goes on the block that now stands at that place
      i++; if (base[i] !== now[j] || i >= n) { /* more changes follow at this place: they carry the bar */ } changed.add(Math.min(j, m - 1));
    } else { changed.add(j); j++; }
  }
  for (; j < m; j++) changed.add(j);
  if (i < n && m) changed.add(m - 1);   // the end of the chapter was removed
  return changed;
}

/** The chapter with a bar along what differs from the text it was written from. Unchanged, or already carrying bars: returned as it is. */
export function withRevbars(html: string, baseHtml: string | null | undefined): string {
  if (baseHtml === null || baseHtml === undefined || !html || html.includes('class="revbar"')) return html;
  const now = leafBlocks(html); if (!now.length) return html;
  const base = leafBlocks(baseHtml).map((b) => b.sig);
  const changed = changedBlocks(base, now.map((b) => b.sig)); if (!changed.size) return html;
  let out = ""; let pos = 0; let run = false;
  now.forEach((b, k) => {
    const mark = changed.has(k); const gap = html.slice(pos, b.start);
    // a list item cannot sit in a wrapper: it carries the mark itself; the other blocks are wrapped, neighbours in one bar
    if (b.tag === "li") {
      if (run) { out += "</div>"; run = false; }
      out += gap; const openTag = html.slice(b.start, b.openEnd);
      out += mark ? (/\bclass="/.test(openTag) ? openTag.replace(/\bclass="/, 'class="revbar ') : openTag.replace(/^<li\b/i, '<li class="revbar"')) + html.slice(b.openEnd, b.end) : html.slice(b.start, b.end);
    } else {
      const touching = !gap.replace(/<!--[\s\S]*?-->/g, "").trim();
      if (run && !(mark && touching)) { out += "</div>"; run = false; }
      out += gap;
      if (mark && !run) { out += '<div class="revbar">'; run = true; }
      out += html.slice(b.start, b.end);
    }
    pos = b.end;
  });
  if (run) out += "</div>";
  return out + html.slice(pos);
}

/** A new revision starts from the text of the previous one, without the bars of that one: they marked its changes, not the next ones. */
export const stripRevbars = (html: string) => html.replace(/<div class="revbar">/g, "<div>").replace(/(<li\b[^>]*\bclass=")revbar ?/g, "$1").replace(/<li class="">/g, "<li>");
