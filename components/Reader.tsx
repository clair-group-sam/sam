"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Heading, Part } from "@/lib/docs";

export type TocItem = { id: string; ref: string; title: string | null; part: string; headings: Heading[] };
type Hit = { ref: string; title: string | null; snippet: string; n: number };
type Props = {
  manualId: string; revId: string; parts: Part[]; toc: TocItem[];
  active: { ref: string; title: string | null; html: string; part: string; pages: number; cover?: boolean } | null;
  /** DOC-15 · the document plate: what the Web Manuals page header carried (brand, code, page, date, issue / revision) */
  plate?: { brand: string; code: string; docTitle: string; issue: number; rev: string; pg: string; date: string; pageRev: string; owner: string; logo?: string; fbDate?: string; fbRev?: string } | null;
  initialQuery?: string;
  /** DOC-17 · the chapters of this revision that carry revised passages (revision bars), in reading order: "next change" walks them */
  changedRefs?: string[];
  /** the passage to land on (start of its text, letters and figures only), from "What changed" */
  initialChange?: string;
};

type Chapter = NonNullable<Props["active"]>;
type Loaded = { ref: string; title: string | null; html: string; pages: number; firstPage: string; cover: boolean; start: { pg: string; date: string; rev: string; logo?: string } | null };
export default function Reader({ manualId, revId, parts, toc, active: first, plate: plate0 = null, initialQuery = "", changedRefs = [], initialChange = "" }: Props) {
  const router = useRouter();
  // DOC-16 · a chapter opens without reloading the page: only its text is asked for, the contents and the header stay in place; the chapters
  // around the one being read are fetched ahead. The address still changes, so a link or a reload lands on the same chapter.
  const [active, setActive] = useState<Chapter | null>(first);
  const [plate, setPlate] = useState(plate0);
  const [loading, setLoading] = useState(false);
  useEffect(() => { setActive(first); setPlate(plate0); }, [first?.ref, first?.html, revId]); // eslint-disable-line react-hooks/exhaustive-deps
  const store = useRef(new Map<string, Promise<Loaded | null>>());
  useEffect(() => { store.current = new Map(); }, [revId]);
  const load = (ref: string) => { const k = ref; let p = store.current.get(k); if (!p) { p = fetch(`/api/docs/section?manual=${manualId}&rev=${revId}&sec=${encodeURIComponent(ref)}`).then((r) => (r.ok ? (r.json() as Promise<Loaded>) : null)).catch(() => null); store.current.set(k, p); p.then((v) => { if (!v) store.current.delete(k); }); } return p; };
  const go = async (ref: string, hash = "") => {
    const url = `/docs/manual/${manualId}?rev=${revId}&sec=${encodeURIComponent(ref)}${hash}`;
    setLoading(true); const c = await load(ref); setLoading(false);
    if (!c) { router.push(url); return; }
    setActive({ ref: c.ref, title: c.title, html: c.html, part: toc.find((t) => t.ref === c.ref)?.part ?? "?", pages: c.pages, cover: c.cover });
    if (plate0) setPlate({ ...plate0, pg: c.cover ? "cover" : c.start?.pg ?? c.firstPage, date: c.start?.date || plate0.fbDate || "", pageRev: c.start?.rev || plate0.fbRev || plate0.pageRev, logo: c.start?.logo ?? plate0.logo });
    window.history.pushState(null, "", url);
    const box = art.current?.parentElement; if (box) box.scrollTop = 0;
    if (hash) setTimeout(() => toView(document.getElementById(hash.slice(1))), 60);
  };
  // DOC-17 · the changes of the revision, read in the text: a change = revised passages that touch; "next" moves to the following
  // one, then to the next chapter that has some. Nothing is computed ahead: the marks are those of the chapter on screen.
  const groups = useRef<HTMLElement[][]>([]);
  const pending = useRef<"first" | "last" | string | null>(initialChange || null);
  const [chgN, setChgN] = useState(0); const [chgI, setChgI] = useState(0);
  const focusChange = (k: number) => {
    const g = groups.current[k - 1]; if (!g) return;
    art.current?.querySelectorAll(".chg-on").forEach((x) => x.classList.remove("chg-on"));
    g.forEach((x) => x.classList.add("chg-on")); setChgI(k); toView(g[0], false);
  };
  const hops = useRef(0); const stepRef = useRef<(dir: 1 | -1) => void>(() => undefined);
  const changedIdx = changedRefs.map((r) => toc.findIndex((t) => t.ref === r)).filter((i) => i >= 0);
  const stepChange = (dir: 1 | -1) => {
    const k = chgI + dir;
    if (chgN && k >= 1 && k <= chgN) { focusChange(k); return; }
    if (chgN && chgI === 0) { focusChange(dir === 1 ? 1 : chgN); return; }
    const here0 = toc.findIndex((t) => t.ref === active?.ref);
    const target = dir === 1 ? changedIdx.find((i) => i > here0) : [...changedIdx].reverse().find((i) => i < here0);
    if (target === undefined) return;
    pending.current = dir === 1 ? "first" : "last"; void go(toc[target].ref);
  };
  stepRef.current = stepChange;
  const [mode, setMode] = useState<"toc" | "full">(initialQuery ? "full" : "toc");
  const [q, setQ] = useState(initialQuery);
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<Set<string>>(() => new Set(parts.map((p) => p.key)));
  const [progress, setProgress] = useState(0);
  // chapters whose sub-chapters are shown in the contents: they stay open while the reader moves from one chapter to another
  const [shown, setShown] = useState<Set<string>>(() => new Set(active ? [active.ref] : []));
  const [here, setHere] = useState<string | null>(null); // the sub-chapter being read, shown in the contents
  // the page being read: the last page mark above the top of the reading area
  const [cur, setCur] = useState<{ pg: string; date: string; rev: string } | null>(null);
  useEffect(() => { setCur(null); setHere(null); if (active) setShown((x) => (x.has(active.ref) ? x : new Set(x).add(active.ref))); }, [active?.ref]);
  const toggle = (ref: string) => setShown((x) => { const n = new Set(x); if (n.has(ref)) n.delete(ref); else n.add(ref); return n; });
  const withSubs = toc.filter((t) => t.headings.length > 0);
  const allShown = withSubs.length > 0 && withSubs.every((t) => shown.has(t.ref));
  const art = useRef<HTMLDivElement>(null);
  // moves inside the reading area only: scrollIntoView also shifts the clipped cards around it, and the top of the page can no longer be reached
  const toView = (node: Element | null, center = false) => { const box = art.current?.parentElement; if (!box || !node) return; const d = node.getBoundingClientRect().top - box.getBoundingClientRect().top; box.scrollTo({ top: box.scrollTop + d - (center ? box.clientHeight / 2 : 8), behavior: "smooth" }); };
  const colorOf = useMemo(() => Object.fromEntries(parts.map((p) => [p.key, p.color])), [parts]);
  const idx = toc.findIndex((t) => t.ref === active?.ref);
  const prev = idx > 0 ? toc[idx - 1] : null, next = idx >= 0 && idx < toc.length - 1 ? toc[idx + 1] : null;
  useEffect(() => { const t = setTimeout(() => { if (next) void load(next.ref); if (prev) void load(prev.ref); }, 400); return () => clearTimeout(t); }, [active?.ref]); // eslint-disable-line react-hooks/exhaustive-deps
  const href = (ref: string, extra = "") => `/docs/manual/${manualId}?rev=${revId}&sec=${encodeURIComponent(ref)}${extra}`;

  // full-text search (debounced)
  useEffect(() => {
    if (mode !== "full" || q.trim().length < 2) { setHits(null); return; }
    const t = setTimeout(async () => {
      setBusy(true);
      try { const r = await fetch(`/api/docs/search?rev=${revId}&q=${encodeURIComponent(q)}`); const j = await r.json(); setHits(j.hits ?? []); } finally { setBusy(false); }
    }, 250);
    return () => clearTimeout(t);
  }, [q, mode, revId]);

  // chapter content is injected by hand (not by React) so that highlights survive re-renders
  useEffect(() => {
    const el = art.current; if (!el) return;
    el.innerHTML = active?.html ?? "";
    const words = q.trim().toLowerCase().split(/[\s-]+/).filter((w) => w.length > 2);
    if (mode !== "full" || !words.length) return;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = []; let n: Node | null;
    while ((n = walker.nextNode())) nodes.push(n as Text);
    const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
    let first: HTMLElement | null = null;
    for (const t of nodes) {
      if (!re.test(t.data)) continue; re.lastIndex = 0;
      const frag = document.createDocumentFragment(); let last = 0; let m: RegExpExecArray | null;
      while ((m = re.exec(t.data))) { frag.appendChild(document.createTextNode(t.data.slice(last, m.index))); const mk = document.createElement("mark"); mk.className = "hl"; mk.textContent = m[0]; frag.appendChild(mk); first = first ?? mk; last = m.index + m[0].length; }
      frag.appendChild(document.createTextNode(t.data.slice(last))); t.replaceWith(frag);
    }
    if (first) toView(first, true);
  }, [q, mode, active?.ref, active?.html]);

  // DOC-17 · after the chapter is on screen: its changes are counted, and the one asked for is shown
  useEffect(() => {
    const el = art.current; if (!el) return;
    // a bar around nothing (a marker left by the publisher with no text and no figure) is not a change to read
    const bars = [...el.querySelectorAll<HTMLElement>(".revbar")].filter((b) => !b.parentElement?.closest(".revbar") && (/[A-Za-z0-9\u00c0-\u024f]/.test(b.textContent ?? "") || !!b.querySelector("img,svg,figure")));
    const gs: HTMLElement[][] = [];
    for (const b of bars) { const p = b.previousElementSibling; if (gs.length && p && gs[gs.length - 1].includes(p as HTMLElement)) gs[gs.length - 1].push(b); else gs.push([b]); }
    groups.current = gs; setChgN(gs.length); setChgI(0);
    const want = pending.current; pending.current = null;
    // arrived here by "next change" and the chapter has none to show: carry on to the following one (a few hops at most)
    if ((want === "first" || want === "last") && !gs.length && hops.current < 12) { hops.current++; const dir = want === "first" ? 1 : -1; setTimeout(() => stepRef.current(dir), 0); return; }
    hops.current = 0;
    if (!want || !gs.length) return;
    const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9\u00c0-\u024f]+/g, "");
    let k = want === "first" ? 1 : want === "last" ? gs.length : 0;
    if (!k) { const key = norm(want); k = gs.findIndex((g) => norm(g.map((x) => x.textContent ?? "").join(" ")).startsWith(key.slice(0, 32))) + 1; if (!k) k = gs.findIndex((g) => norm(g.map((x) => x.textContent ?? "").join(" ")).includes(key.slice(0, 24))) + 1; }
    if (k) setTimeout(() => focusChange(k), 80);
  }, [q, mode, active?.ref, active?.html]); // eslint-disable-line react-hooks/exhaustive-deps

  // reading progress + keyboard navigation
  useEffect(() => {
    const el = art.current?.parentElement; if (!el) return;
    const onScroll = () => {
      const max = el.scrollHeight - el.clientHeight; setProgress(max > 0 ? Math.min(100, Math.round((el.scrollTop / max) * 100)) : 100);
      // DOC-15 · the page being read: the last page mark above the middle of what is visible (the last one once the end is reached)
      const r = el.getBoundingClientRect(); const top = Math.max(r.top, 0), bottom = Math.min(r.bottom, window.innerHeight); const line = top + (bottom - top) * 0.6;
      const marks = [...el.querySelectorAll<HTMLElement>(".pgmark")]; const atEnd = max > 0 && el.scrollTop >= max - 4 && r.bottom <= window.innerHeight + 4;
      const l = atEnd ? marks[marks.length - 1] : marks.filter((m) => m.getBoundingClientRect().top <= line).pop();
      const nx = l ? { pg: l.dataset.pg ?? "", date: l.dataset.date ?? "", rev: l.dataset.rev ?? "" } : null;
      setCur((c) => (c?.pg === nx?.pg ? c : nx));
      const hd = [...el.querySelectorAll<HTMLElement>("h2[id],h3[id]")].filter((x) => x.getBoundingClientRect().top <= top + 90).pop();
      setHere((c) => (c === (hd?.id ?? null) ? c : hd?.id ?? null));
    };
    onScroll(); el.addEventListener("scroll", onScroll); window.addEventListener("scroll", onScroll, { passive: true });
    const onKey = (e: KeyboardEvent) => { if ((e.target as HTMLElement)?.tagName === "INPUT") return; if (e.key === "ArrowRight" && next) void go(next.ref); if (e.key === "ArrowLeft" && prev) void go(prev.ref); };
    window.addEventListener("keydown", onKey);
    return () => { el.removeEventListener("scroll", onScroll); window.removeEventListener("scroll", onScroll); window.removeEventListener("keydown", onKey); };
  });

  const ql = q.trim().toLowerCase();
  const filtered = mode === "toc" && ql ? toc.filter((t) => `${t.ref} ${t.title ?? ""}`.toLowerCase().includes(ql) || t.headings.some((h) => h.text.toLowerCase().includes(ql))) : toc;
  const grouped = parts.map((p) => ({ part: p, items: filtered.filter((t) => t.part === p.key) })).filter((g) => g.items.length);

  return (
    <>
      <div className="findbar">
        <div className="seg">
          <button type="button" className={mode === "toc" ? "on" : ""} onClick={() => setMode("toc")}>Contents</button>
          <button type="button" className={mode === "full" ? "on" : ""} onClick={() => setMode("full")}>Full text</button>
        </div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={mode === "toc" ? "Filter chapters and sub-chapters…" : "Search every word of this manual…"} autoFocus={!!initialQuery} />
        {q && <button type="button" className="clr" onClick={() => { setQ(""); setHits(null); }} aria-label="Clear">×</button>}
        <span className="mini">{mode === "full" ? (busy ? "searching…" : hits ? `${hits.length} passage${hits.length === 1 ? "" : "s"}` : "type at least 2 letters") : `${filtered.length} / ${toc.length} chapters`}</span>
        {active && <span className="mini ml-auto">Chapter {idx + 1} / {toc.length}, {progress}% read</span>}
      </div>
      {changedRefs.length > 0 && (() => { const here0 = idx; const before = changedIdx.some((i) => i < here0), after = changedIdx.some((i) => i > here0);
        const canPrev = chgI > 1 || (chgN > 0 && chgI === 0) || before, canNext = (chgN > 0 && chgI < chgN) || after; const pos = changedRefs.indexOf(active?.ref ?? "");
        return <div className="chgbar" role="group" aria-label="Changes of this revision">
          <span className="chgbar-t"><i className="chgdot" />Changes of this revision</span>
          <span className="mini">{chgN ? <>this chapter: {chgI ? <b>{chgI} / {chgN}</b> : <b>{chgN} change{chgN === 1 ? "" : "s"}</b>}{pos >= 0 ? `, chapter ${pos + 1} of ${changedRefs.length} revised` : ""}</> : `none in this chapter, ${changedRefs.length} chapter${changedRefs.length === 1 ? "" : "s"} revised`}</span>
          <span className="ml-auto flex gap-2">
            <button type="button" className="btn" disabled={!canPrev} onClick={() => stepChange(-1)}>‹ Previous change</button>
            <button type="button" className="btn primary" disabled={!canNext} onClick={() => stepChange(1)}>{chgN && chgI === 0 ? "First change" : chgI >= chgN && after ? "Next chapter revised ›" : "Next change ›"}</button>
          </span>
        </div>; })()}

      <div className="flex gap-4 items-start">
        <aside className="card toc">
          {mode === "full" && hits && (
            <div className="hits">
              {hits.map((h, i) => (
                <Link key={i} href={href(h.ref)} onClick={(e) => { e.preventDefault(); router.push(href(h.ref)); }} className={"hit" + (active?.ref === h.ref ? " on" : "")}>
                  <span className="badge" style={{ background: colorOf[partOfRef(h.ref)] }}>{h.ref}</span>
                  <span className="t">{h.title}</span>
                  <span className="n">{h.n}</span>
                  <span className="s">…{h.snippet}…</span>
                </Link>
              ))}
              {!hits.length && <div className="p-4 text-slate6 text-sm">No chapter contains {q.trim().split(/\s+/).length > 1 ? "all these words" : "this word"} (preliminary pages are left out). Try fewer or shorter words.</div>}
            </div>
          )}
          {(mode === "toc" || !hits) && withSubs.length > 0 && !ql && (
            <div className="tocall"><button type="button" onClick={() => { setShown(allShown ? new Set() : new Set(withSubs.map((t) => t.ref))); setOpen(new Set(parts.map((p) => p.key))); }}>{allShown ? "Close all" : "Expand all"}</button></div>
          )}
          {(mode === "toc" || !hits) && grouped.map(({ part, items }) => (
            <div key={part.key} className="tocpart">
              {items.length > 1 && <button type="button" className="ph" style={{ color: part.color }} onClick={() => setOpen((s) => { const n = new Set(s); if (n.has(part.key)) n.delete(part.key); else n.add(part.key); return n; })}>
                <i style={{ background: part.color }} />{part.label}<span className="mini">{items.length}</span><b>{open.has(part.key) ? "▾" : "▸"}</b>
              </button>}
              {(items.length === 1 || open.has(part.key) || !!ql) && items.map((t) => (
                <div key={t.id}>
                  <Link href={href(t.ref)} className={"tocch" + (active?.ref === t.ref ? " on" : "")}
                    onMouseEnter={() => { if (active?.ref !== t.ref) void load(t.ref); }}
                    onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); if (active?.ref === t.ref) { if (t.headings.length) toggle(t.ref); } else void go(t.ref); }}>
                    <span className="badge" style={{ background: part.color }}>{t.ref}</span><span>{t.title}</span>{changedRefs.includes(t.ref) && <i className="chgdot" title="Revised in this revision" />}
                    {t.headings.length > 0 && <b className="fold" role="button" aria-label={shown.has(t.ref) ? "Hide the sub-chapters" : "Show the sub-chapters"} onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggle(t.ref); }}>{shown.has(t.ref) ? "▾" : "▸"}</b>}
                  </Link>
                  {(shown.has(t.ref) || !!ql) && t.headings.filter((h) => !ql || h.text.toLowerCase().includes(ql) || `${t.ref} ${t.title ?? ""}`.toLowerCase().includes(ql)).map((h) => (
                    <a key={h.id} href={active?.ref === t.ref ? `#${h.id}` : href(t.ref) + `#${h.id}`} className={"sh l" + h.level + (active?.ref === t.ref && here === h.id ? " on" : "")} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); if (active?.ref === t.ref) toView(document.getElementById(h.id)); else void go(t.ref, `#${h.id}`); }}>{(() => { const mm = /^([A-Z]{0,3}\.?\d+(?:\.\d+)*\.?)\s+(\S[\s\S]*)$/.exec(h.text); return mm ? <><span className="shn">{mm[1]}</span><span>{mm[2]}</span></> : <span>{h.text}</span>; })()}</a>
                  ))}
                </div>
              ))}
            </div>
          ))}
          {!grouped.length && mode === "toc" && <div className="p-4 text-slate6 text-sm">No chapter matches.</div>}
        </aside>

        <section className={"card flex-1 min-w-0 readwrap" + (loading ? " loading" : "")} style={{ borderTopColor: active ? colorOf[active.part] : undefined }}>
          {active ? (<>
            {plate ? (
              <div className="docplate" style={{ "--pc": colorOf[active.part] } as React.CSSProperties}>
                <div className="pl-logo">{plate.logo ? <img src={plate.logo} alt={plate.brand} /> : <b>{plate.brand}</b>}</div>
                <div className="pl-title" title={parts.find((p) => p.key === active.part)?.label}><span>{plate.docTitle}</span><h2>{active.cover || /^\d+(\.\d+)*\s/.test(active.title ?? "") ? active.title : <><i>{active.ref}</i>{active.title}</>}</h2></div>
                <dl className="pl-kv"><dt>Page</dt><dd>{(cur ?? plate).pg || "-"}</dd><dt>Date</dt><dd>{(cur?.date || plate.date) || "-"}</dd><dt>Iss / Rev</dt><dd>{cur?.rev || plate.pageRev}</dd></dl>
              </div>
            ) : (
            <div className="chaphead" style={{ background: `${colorOf[active.part]}12` }}>
              <span className="badge big" style={{ background: colorOf[active.part] }}>{active.ref}</span>
              <div title={parts.find((p) => p.key === active.part)?.label}><h2>{active.title}</h2></div>
              <span className="mini ml-auto">{active.pages} page{active.pages > 1 ? "s" : ""}</span>
            </div>)}
            <div className="readscroll">
              <article ref={art} className={"reader" + (active.cover ? " iscover" : "")} onClick={(e) => { const a = (e.target as HTMLElement).closest("a[data-nav]") as HTMLAnchorElement | null; if (a) { e.preventDefault(); const u = new URL(a.href); const sec = u.searchParams.get("sec");
                // a link to another chapter of this revision opens like a click in the contents; anything else is a real navigation
                if (u.pathname === `/docs/manual/${manualId}` && u.searchParams.get("rev") === revId && sec && toc.some((t) => t.ref === sec)) { if (sec === active.ref) { if (u.hash) toView(document.getElementById(u.hash.slice(1))); } else void go(sec, u.hash); }
                else { router.push(u.pathname + u.search + u.hash); if (u.hash) setTimeout(() => toView(document.getElementById(u.hash.slice(1))), 400); } } }} style={{ "--pc": colorOf[active.part] } as React.CSSProperties} />
              {plate && <div className="docfoot"><span>{plate.code}, {plate.docTitle}, Iss {plate.issue} Rev {plate.rev}</span><span>© {plate.owner}</span><span className="mono">{(cur ?? plate).pg}</span></div>}
              <div className="pager">
                {prev ? <Link href={href(prev.ref)} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); void go(prev.ref); }}>‹ {prev.ref} {prev.title}</Link> : <span />}
                {next ? <Link href={href(next.ref)} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); void go(next.ref); }}>{next.ref} {next.title} ›</Link> : <span />}
              </div>
            </div>
          </>) : <div className="cb text-slate6">Nothing to read.</div>}
        </section>
      </div>
    </>
  );
}
function partOfRef(ref: string): string { const m = /^([A-Za-z]+|\d+)/.exec(ref); return m ? m[1].toUpperCase() : "?"; }
