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

const textOf = (sig: string) => sig.split(" ¦")[0];
const similar = (a: string, b: string) => { const A = new Set(a.split(" ")), B = b.split(" "); return B.filter((w) => A.has(w)).length / Math.max(A.size, B.length, 1) >= 0.4; };

/** The blocks of `now` that differ from `base`, read in order (longest common run kept). For each: the wording it replaces when one
 *  can be told (a block rewritten), "" when it is new, null when it only stands where something was removed (a bar, nothing to highlight). */
function changedBlocks(base: string[], now: string[]): Map<number, string | null> {
  const n = base.length, m = now.length; const out = new Map<number, string | null>();
  if (!n) { for (let j = 0; j < m; j++) out.set(j, ""); return out; }
  if (n * m > 6_000_000) { const had = new Map<string, number>(); for (const s of base) had.set(s, (had.get(s) ?? 0) + 1); now.forEach((s, j) => { const c = had.get(s) ?? 0; if (c) had.set(s, c - 1); else out.set(j, ""); }); return out; }
  const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = base[i] === now[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const pairs: [number, number][] = []; let i = 0, j = 0;
  while (i < n && j < m) { if (base[i] === now[j]) { pairs.push([i, j]); i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++; }
  let bi = 0, nj = 0;
  const gap = (be: number, ne: number) => {
    const dels = base.slice(bi, be); let d = 0;
    for (let k = nj; k < ne; k++) {
      // a block that looks like one that left is that block rewritten; the others are new
      let hit = -1; for (let x = d; x < dels.length; x++) if (similar(textOf(dels[x]), textOf(now[k]))) { hit = x; break; }
      if (hit >= 0) { out.set(k, textOf(dels[hit])); d = hit + 1; } else out.set(k, "");
    }
    // text removed with nothing written in its place: the bar goes on the block that now stands there
    if (dels.length && ne === nj) { const at = Math.min(ne, m - 1); if (at >= 0 && !out.has(at)) out.set(at, null); }
    bi = be; nj = ne;
  };
  for (const [pi, pj] of pairs) { gap(pi, pj); bi = pi + 1; nj = pj + 1; }
  gap(n, m);
  return out;
}

/** DOC-19 · inside a revised block, the words that are new are highlighted, as Web Manuals does (lavender). `was`: the wording the
 *  block replaces ("" = the whole block is new). Mark-up is left as it is: only the text between the tags is wrapped. */
function highlightWords(blockHtml: string, was: string): string {
  const norm = (w: string) => w.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").toLowerCase().trim();
  const parts = blockHtml.split(/(<[^>]+>)/);
  const words: { part: number; tok: number }[] = []; const toks: string[][] = [];
  parts.forEach((p, pi) => { if (p.startsWith("<")) { toks.push([]); return; } const t = p.split(/(\s+)/); toks.push(t); t.forEach((w, ti) => { if (w && !/^\s+$/.test(w) && norm(w)) words.push({ part: pi, tok: ti }); }); });
  if (!words.length) return blockHtml;
  const now = words.map((w) => norm(toks[w.part][w.tok])); const base = was ? was.split(" ").filter(Boolean) : [];
  const added = new Array<boolean>(now.length).fill(true);
  if (base.length && base.length * now.length <= 4_000_000) {
    const n = base.length, m = now.length; const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = base[i] === now[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    let i = 0, j = 0; while (i < n && j < m) { if (base[i] === now[j]) { added[j] = false; i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++; }
  }
  if (!added.some(Boolean)) return blockHtml;
  const flag = new Map<string, boolean>(); words.forEach((w, k) => flag.set(`${w.part}:${w.tok}`, added[k]));
  return parts.map((p, pi) => {
    if (p.startsWith("<")) return p;
    let out = ""; let open = false; const t = toks[pi];
    t.forEach((w, ti) => {
      const f = flag.get(`${pi}:${ti}`);
      if (f === undefined) { // a space: it stays inside the highlight when the next word is added too
        const nextAdded = (() => { for (let x = ti + 1; x < t.length; x++) { const g = flag.get(`${pi}:${x}`); if (g !== undefined) return g; } return false; })();
        if (open && !nextAdded) { out += "</span>"; open = false; }
        out += w; return;
      }
      if (f && !open) { out += '<span class="revhl">'; open = true; }
      if (!f && open) { out += "</span>"; open = false; }
      out += w;
    });
    return out + (open ? "</span>" : "");
  }).join("");
}

/** The chapter with a bar along what differs from the text it was written from, and the new words highlighted. Unchanged, or already
 *  carrying the marks of its publisher: returned as it is. */
export function withRevbars(html: string, baseHtml: string | null | undefined): string {
  if (baseHtml === null || baseHtml === undefined || !html || html.includes('class="revbar"')) return html;
  const now = leafBlocks(html); if (!now.length) return html;
  const base = leafBlocks(baseHtml).map((b) => b.sig);
  const changed = changedBlocks(base, now.map((b) => b.sig)); if (!changed.size) return html;
  let out = ""; let pos = 0; let run = false;
  now.forEach((b, k) => {
    const mark = changed.has(k); const was = changed.get(k); const gap = html.slice(pos, b.start);
    const body = (h: string) => (mark && was !== null && was !== undefined ? highlightWords(h, was) : h);
    // a list item cannot sit in a wrapper: it carries the mark itself; the other blocks are wrapped, neighbours in one bar
    if (b.tag === "li") {
      if (run) { out += "</div>"; run = false; }
      out += gap; const openTag = html.slice(b.start, b.openEnd);
      out += mark ? (/\bclass="/.test(openTag) ? openTag.replace(/\bclass="/, 'class="revbar ') : openTag.replace(/^<li\b/i, '<li class="revbar"')) + body(html.slice(b.openEnd, b.end)) : html.slice(b.start, b.end);
    } else {
      const touching = !gap.replace(/<!--[\s\S]*?-->/g, "").trim();
      if (run && !(mark && touching)) { out += "</div>"; run = false; }
      out += gap;
      if (mark && !run) { out += '<div class="revbar">'; run = true; }
      out += body(html.slice(b.start, b.end));
    }
    pos = b.end;
  });
  if (run) out += "</div>";
  return out + html.slice(pos);
}

/** A new revision starts from the text of the previous one, without the bars of that one: they marked its changes, not the next ones. */
/** DOC-19 · the highlights of the previous revision go too: the lavender spans Web Manuals put on its new words and its margin markers. */
export const stripRevbars = (html: string) => html.replace(/<div class="revbar">/g, "<div>").replace(/(<li\b[^>]*\bclass=")revbar ?/g, "$1").replace(/<li class="">/g, "<li>")
  .replace(/<span class=['"]wm-diff-(?:add|delete)-marker['"]>(?:\s|&nbsp;)*<\/span>/g, "").replace(/<span class=['"](?:wm-diff-add|revhl)['"]>/g, "<span>");
