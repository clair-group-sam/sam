import Link from "next/link";
import { frdt } from "@/lib/dates";
import { fr as frd } from "@/lib/dates";
import { DeleteTest } from "@/components/DeleteTest";
import { isTestData as isTestObj } from "@/lib/testdata";
import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { canDownloadPdf, getSession } from "@/lib/session";
import DownloadMenu from "@/components/DownloadMenu";
import { supabaseServer } from "@/lib/supabase-server";
import { PageHeader } from "@/components/Page";
import { STEPS, STEP_LABEL, partOf, partsOf, structureHtml, type Heading, type Manual, type Revision, type Section } from "@/lib/docs";
import Reader, { type TocItem } from "@/components/Reader";
import AskManual from "@/components/AskManual";
import ReadEnd from "@/components/ReadEnd";
import { acknowledge, saveAudience, setNature, toggleFavourite } from "./actions";
import EntityBand from "@/components/EntityBand";
import ManualClass from "@/components/ManualClass";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { audienceTokens, describeTokens, peopleFor, resolveReaders, postsOf, POSTS } from "@/lib/audience";
import { diffBlocks, revbarGroups, type RevGroup, type Row, type Word } from "@/lib/diff";
import ChangeSummary from "@/components/ChangeSummary";
import { ENT } from "@/lib/nav";
import { chapterHtml, type ChapterRow } from "@/lib/chapter-render";
import { startRevision } from "@/app/(app)/docs/editor/[rev]/actions";
import { isCmm, ownsManual } from "@/lib/revisions";
import { Icon } from "@/lib/icons";

type Reading = { person_id: string; acknowledged_at: string | null; via: string | null; people: { display_name: string; job_title: string | null } | null };

/** Browser tab: entity + code first, so two manuals with the same code (OM-A of two entities) are never confused. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { data } = await supabaseAdmin().from("manuals").select("entity,code,title").eq("id", id).maybeSingle();
  const m = data as { entity: string; code: string; title: string } | null;
  return { title: m ? `${ENT[m.entity]?.name ?? m.entity}, ${m.code}, ${m.title}` : "S.A.M." };
}

export default async function ManualPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; sec?: string; rev?: string; q?: string; chg?: string }> }) {
  const { id } = await params;
  const { tab = "read", sec, rev, q = "", chg = "" } = await searchParams;
  const s = await getSession();
  if (!s) redirect("/login");
  const sb = await supabaseServer();
  const { data: m } = await sb.from("manuals").select("*").eq("id", id).maybeSingle();
  if (!m) notFound();
  const manual = m as Manual;
  // recently opened (Library shortcuts) and favourite state
  let fav = false;
  if (s.person) {
    const adm = supabaseAdmin();
    await adm.from("manual_views").upsert({ person_id: s.person.id, manual_id: manual.id, viewed_at: new Date().toISOString() }, { onConflict: "person_id,manual_id" });
    const { data: f } = await adm.from("manual_favourites").select("manual_id").eq("person_id", s.person.id).eq("manual_id", manual.id).maybeSingle();
    fav = !!f;
  }
  const multi = s.group || s.entities.length > 1;
  const { data: revsData } = await sb.from("revisions").select("*").eq("manual_id", id).order("published_at", { ascending: false, nullsFirst: true }).order("created_at", { ascending: false });
  const revs = (revsData ?? []) as Revision[];
  const published = revs.filter((r) => r.step === "published" || r.step === "repository").sort((a, b) => (b.published_at ?? "").localeCompare(a.published_at ?? ""));
  const workings = revs.filter((r) => r.step !== "published" && r.step !== "repository").sort((a, b) => STEPS.indexOf(b.step) - STEPS.indexOf(a.step));
  const working = workings[0] ?? null;
  // PRJ-01: CAA applications linked to the revisions in progress
  const { data: afRows } = workings.length ? await supabaseAdmin().from("authority_files").select("id,revision_id,stage,portal_ref").in("revision_id", workings.map((r) => r.id)).not("stage", "in", "(closed,standby)") : { data: [] };
  const authFiles = new Map(((afRows ?? []) as { id: string; revision_id: string; stage: string; portal_ref: string | null }[]).map((a) => [a.revision_id, a]));
  const editing = workings.find((r) => r.step === "draft" || r.step === "approved_np") ?? null;
  const current = (rev ? revs.find((r) => r.id === rev) : null) ?? published[0] ?? working ?? null;

  let sections: Section[] = [];
  const selfUids = new Map<string, string>();
  let readings: Reading[] = [];
  let mine: Reading | null = null;
  if (current) {
    const { data: sd } = await sb.from("revision_sections").select("id,ord,ref,title,changed,deleted_at,uid:body->>uid,headings:body->headings,structured:body->structured,pages:body->pages").eq("revision_id", current.id).order("ord");
    const live = ((sd ?? []) as unknown as (Omit<Section, "body"> & { deleted_at: string | null; uid: string | null; headings: Heading[] | null; structured: boolean | null; pages: string[] | null })[]).filter((x) => !x.deleted_at);
    for (const x of live) if (x.uid) selfUids.set(x.uid, x.ref);
    sections = live.map((x) => ({ id: x.id, ord: x.ord, ref: x.ref, title: x.title, changed: x.changed, body: { headings: x.headings ?? undefined, structured: !!x.structured, pages: x.pages ?? undefined } }));
    const { data: rd } = await sb.from("readings").select("person_id,acknowledged_at,via,people(display_name,job_title)").eq("revision_id", current.id);
    readings = (rd ?? []) as unknown as Reading[];
    mine = readings.find((r) => r.person_id === s.person?.id) ?? null;
  }
  // FB-008 · without ?sec, open the first content chapter: the imported cover / table of contents / LEP (part 0) duplicate the sidebar
  const FRONT = /^(cover|couverture|table des mati|contents|sommaire|liste des pages|list of effective|r[ée]visions?$|record of revisions|liste de diffusion|distribution list)/i;
  const isFront = (x: { ref: string; title: string | null }) => partOf(x.ref) === "0" || FRONT.test((x.title ?? "").trim());
  const activeMeta = sections.find((x) => x.ref === sec) ?? sections.find((x) => !isFront(x)) ?? sections.find((x) => x.ord === 1) ?? sections[0] ?? null;
  let active: Section | null = null;
  if (activeMeta) {
    const { data: one } = await sb.from("revision_sections").select("id,ord,ref,title,body,changed").eq("id", activeMeta.id).maybeSingle();
    active = (one as Section | null) ?? null;
  }
  // headings: stored at import; otherwise (legacy rows) computed for the active chapter only
  const activeStructured = active ? (active.body.structured ? { html: active.body.html ?? "", headings: active.body.headings ?? [] } : structureHtml(active.body.html ?? `<p>${active.body.text ?? ""}</p>`, `s${active.ord}`, active.ref)) : null;
  const parts = partsOf(sections.map((x) => x.ref));
  const toc: TocItem[] = sections.map((x) => ({ id: x.id, ref: x.ref, title: x.title, part: partOf(x.ref), headings: (x.id === active?.id ? activeStructured?.headings : x.body.headings) ?? [] }));
  // DOC-16 · the chapter made ready to read (links, charts): the same code serves the chapters opened afterwards without reloading the page
  const activeHtml = active && activeStructured ? await chapterHtml(supabaseAdmin, { manualId: manual.id, revId: current?.id ?? null, sections: sections.map((x) => ({ id: x.id, ref: x.ref, uid: [...selfUids].find(([, r]) => r === x.ref)?.[0] ?? null, headings: x.body.headings ?? [] })), active: active as unknown as ChapterRow, structured: activeStructured, bars: !!(current as (Revision & { based_on?: string | null }) | null)?.based_on }) : "";
  const stepIdx = current ? STEPS.indexOf(current.step) : -1;
  const canAudience = isCmm(s) || ownsManual(s, manual.owner_role);

  // DOC-17 · What changed. A revision written in S.A.M. (or whose previous revision is in S.A.M.) is compared with it, before / after.
  // A revision that arrived alone by import has no "before": its changes are the passages the publisher marked with a revision bar,
  // grouped under their sub-chapter, each one a link that opens the text at that place. Tables of contents and page lists are left out.
  const TOCISH = /table of contents|table des mati|sommaire|list of effective|liste des pages|record of revisions/i;
  // left out by what they are (cover, contents, list of pages, record of revisions), not by their number: a manual may keep real text in part 0
  const quiet = (x: { ref: string; title: string | null }) => FRONT.test((x.title ?? "").trim()) || TOCISH.test(x.title ?? "");
  type Change = { id: string; ref: string; title: string | null; note: string; rows: Row[] | null; groups: RevGroup[] };
  let changes: Change[] = []; let baseRevLabel = ""; let unmarked: { ref: string; title: string | null }[] = []; let frontCount = 0;
  // the chapters that carry revision bars, for "next change" in the text (asked to the database: the texts are not loaded for it)
  let changedRefs: string[] = [];
  if (current && (tab === "read" || tab === "changed") && sections.some((x) => x.changed)) {
    const { data: mk } = await sb.from("revision_sections").select("ref").eq("revision_id", current.id).eq("changed", true).is("deleted_at", null).like("body->>html", '%class="revbar"%');
    const marked = new Set(((mk ?? []) as { ref: string }[]).map((x) => x.ref));
    changedRefs = sections.filter((x) => marked.has(x.ref) && !quiet(x)).map((x) => x.ref);
    // a revision written in S.A.M. stores no bar (they are drawn when the chapter is shown): its changed chapters are the ones to walk
    if (!changedRefs.length && (current as Revision & { based_on?: string | null }).based_on) changedRefs = sections.filter((x) => x.changed && !quiet(x)).map((x) => x.ref);
  }
  if (tab === "changed" && current) {
    const basedOn = (current as Revision & { based_on?: string | null }).based_on ?? null;
    const older = published.filter((r) => r.id !== current.id && (!current.published_at || (r.published_at ?? "") <= current.published_at));
    const base = (basedOn ? revs.find((r) => r.id === basedOn) : null) ?? (current.step === "published" || current.step === "repository" ? older[0] : published[0]) ?? null;
    baseRevLabel = base ? `Rev ${base.rev}` : "";
    const { data: cd } = await sb.from("revision_sections").select("id,ref,title,body,base_ref,deleted_at").eq("revision_id", current.id).eq("changed", true).order("ord");
    const cur = (cd ?? []) as (Section & { base_ref?: string | null; deleted_at?: string | null })[];
    const baseByUid = new Map<string, string>(), baseByRef = new Map<string, string>();
    if (base && cur.length) {
      const { data: bd } = await sb.from("revision_sections").select("ref,body").eq("revision_id", base.id);
      for (const b of (bd ?? []) as Section[]) { const u = (b.body as { uid?: string }).uid; if (u) baseByUid.set(u, b.body.html ?? ""); baseByRef.set(b.ref, b.body.html ?? ""); }
    }
    const all = cur.map((c) => {
      const after = c.deleted_at ? "" : c.body.html ?? "";
      const u = (c.body as { uid?: string }).uid;
      const before = (u ? baseByUid.get(u) : undefined) ?? baseByRef.get(c.base_ref ?? c.ref);
      const note = c.deleted_at ? `Deleted in Rev ${current.rev}` : !c.base_ref && basedOn ? "New chapter" : c.base_ref && c.base_ref !== c.ref ? `Renumbered, was ${c.base_ref}` : "";
      const rows = before !== undefined ? diffBlocks(before, after) : null;
      return { id: c.id, ref: c.ref, title: c.title, note, rows: rows && rows.some((r) => r.kind !== "same") ? rows : null, same: !!rows && !rows.some((r) => r.kind !== "same"), groups: before === undefined ? revbarGroups(after) : [] };
    });
    frontCount = all.filter((c) => quiet(c)).length;
    changes = all.filter((c) => !quiet(c) && (c.rows || c.groups.length || c.note));
    unmarked = all.filter((c) => !quiet(c) && !c.rows && !c.groups.length && !c.note).map((c) => ({ ref: c.ref, title: c.title }));
  }
  const BOILER = /^(imported from web manuals|draft in progress in web manuals)/i;
  const summaryText = current?.summary && !BOILER.test(current.summary.trim()) ? current.summary.trim() : "";
  const nChanges = changes.reduce((n, c) => n + (c.rows ? c.rows.filter((r, i, a) => r.kind !== "same" && (i === 0 || a[i - 1].kind === "same")).length : c.groups.length || 1), 0);

  // Readers: who must read (audience) and who has acknowledged
  let audience: string[] = []; let expected: { id: string; display_name: string; job_title: string | null; roles: string[] }[] = []; let entityPeople: { id: string; display_name: string; job_title: string | null; roles: string[] }[] = []; let audienceText = "";
  let entityPosts: string[] = POSTS;
  if (tab === "readers" && s.role !== "user") {
    const admin = supabaseAdmin();
    const [tok, ppl, rd] = await Promise.all([audienceTokens(admin, manual.id), peopleFor(admin, manual.entity), current ? admin.from("readings").select("person_id,acknowledged_at,via,people(display_name,job_title)").eq("revision_id", current.id) : Promise.resolve({ data: [] })]);
    audience = tok; entityPeople = ppl; expected = resolveReaders(ppl, manual.entity, tok);
    // the posts offered are those of the manual's entity (NP management), plus any post already ticked
    entityPosts = [...new Set([...(await postsOf(admin, manual.entity)), ...tok.filter((t) => t.startsWith("ROLE:")).map((t) => t.slice(5))])];
    readings = ((rd as { data: unknown }).data ?? []) as Reading[];
    audienceText = describeTokens(tok, ENT[manual.entity]?.name ?? manual.entity, new Map(ppl.map((p) => [p.id, p.display_name])));
  }
  const office = s.role !== "user";
  const tabs = [["read", "Read"], ["changed", "What changed"], ...(office ? [["history", "History"], ["readers", "Readers"]] : [])] as [string, string][];

  return (
    <>
      <EntityBand entity={manual.entity} current={s.entity} multi={multi} />
      <PageHeader stacked eyebrow={`Documents, ${manual.entity}, ${manual.code}`} title={manual.title}
        tag={<ManualClass internal={!!(manual as Manual & { internal?: boolean }).internal} entity={manual.entity} />}
        sub={current ? `${manual.code}, owner ${(manual as Manual & { owner_name?: string | null }).owner_name ?? manual.owner_role}${manual.path ? `, folder ${manual.path}` : ""}${published.length ? `, ${published.length} published revision${published.length > 1 ? "s" : ""}` : ""}` : "No revision yet"}
        right={<>
          {current && !mine?.acknowledged_at && (
            <form action={acknowledge}><input type="hidden" name="revision_id" value={current.id} /><input type="hidden" name="manual_id" value={manual.id} />
              <button className="btn primary" type="submit">I have read Rev {current.rev}</button></form>
          )}
          {mine?.acknowledged_at && <span className="pill green">Read on {frd(mine.acknowledged_at)}</span>}
          {isCmm(s) ? (
            <form action={setNature} className="flex items-center" title="Nature of the document (Compliance): a regulated manual follows the DOC-09 cycle with an authority route; an internal document is reviewed and published by its author">
              <input type="hidden" name="manual_id" value={manual.id} />
              <select name="nature" className="nature" defaultValue={(manual as Manual & { internal?: boolean }).internal ? "internal" : "regulated"} style={{ cursor: "pointer" }}>
                <option value="regulated">regulated manual</option><option value="internal">internal document</option>
              </select>
              <button type="submit" className="btn" style={{ height: 28, padding: "0 8px", fontSize: 12, marginLeft: 4 }}>Set</button>
            </form>
          ) : <span className="nature" style={{ alignSelf: "center" }}>{(manual as Manual & { internal?: boolean }).internal ? "internal document" : "regulated manual"}</span>}
          <form action={toggleFavourite}><input type="hidden" name="manual_id" value={manual.id} /><button type="submit" className={"star" + (fav ? "" : " off")} title={fav ? "Remove from my favourites" : "Add to my favourites (Library shortcuts)"}><Icon name="star" size={18} filled={fav} /></button></form>
          {canDownloadPdf(s.roles) && revs.length > 0 && (
            <DownloadMenu manualId={manual.id}
              published={published[0] ? { id: published[0].id, label: `Iss ${published[0].issue} Rev ${published[0].rev}`, sub: published[0].published_at ? `effective ${published[0].published_at}` : "published" } : null}
              drafts={workings.map((w) => ({ id: w.id, label: `Rev ${w.rev}`, sub: STEP_LABEL[w.step] }))}
              archive={published.slice(1).map((r) => ({ id: r.id, label: `Iss ${r.issue} Rev ${r.rev}`, sub: r.published_at ?? "published" }))} />
          )}
          {(isCmm(s) || ownsManual(s, manual.owner_role)) && editing && <Link href={`/docs/editor/${editing.id}`} className="btn">Open the draft (Rev {editing.rev})</Link>}
          {(isCmm(s) || ownsManual(s, manual.owner_role)) && !editing && (published[0] || working) && (
            <form action={startRevision}><input type="hidden" name="from_revision" value={(published[0] ?? working)!.id} /><button className="btn" type="submit">{working ? `Start Rev ${String(parseInt(working.rev, 10) + 1).padStart(working.rev.length, "0")} (parallel)` : "Start a new revision"}</button></form>
          )}
        </>} />

      {current && !(current.step === "published" || current.step === "repository") && (
        <div className="previewbar mb-4">
          <div><b>Preview. Rev {current.rev} is not published</b> ({STEP_LABEL[current.step]}). This is how readers will see it once published{published[0] ? `; today they read Rev ${published[0].rev}` : ""}.</div>
          {(isCmm(s) || ownsManual(s, manual.owner_role)) && <Link className="btn primary" href={`/docs/editor/${current.id}?tab=write${sec ? `&sec=${encodeURIComponent(sec)}` : ""}`}>Edit this draft</Link>}
          {published[0] && <Link className="btn" href={`/docs/manual/${manual.id}?rev=${published[0].id}${sec ? `&sec=${encodeURIComponent(sec)}` : ""}`}>Read the published Rev {published[0].rev}</Link>}
        </div>
      )}
      {current && (current.step === "published" || current.step === "repository") && tab !== "history" && (
        <div className="statusline mb-4">
          <span className="pill green">Published, Iss {current.issue} Rev {current.rev}{current.published_at ? `, ${frd(current.published_at)}` : ""}</span>
          {current.authority_route === "approval" && <span className="mini">approved by the civil aviation authority before publication</span>}
          {current.authority_route === "notification" && <span className="mini">notified to the civil aviation authority</span>}
          {workings.map((w) => <Link key={w.id} href={`/docs/manual/${manual.id}?rev=${w.id}`} className="pill amber">Rev {w.rev}, {STEP_LABEL[w.step]}</Link>)}
          {!workings.length && s.role !== "user" && <span className="mini">no revision in progress</span>}
        </div>
      )}
      {current && !(current.step === "published" || current.step === "repository") && s.role !== "user" && (
        <div className="mini mb-2">CAA application: {authFiles.get(current.id) ? <Link className="underline" href={`/proj/auth/${authFiles.get(current.id)!.id}`}>{authFiles.get(current.id)!.portal_ref ?? "open"}, {authFiles.get(current.id)!.stage}</Link> : <>none yet{(isCmm(s) || ownsManual(s, manual.owner_role)) && <>, <Link className="underline" href={`/proj/auth/new?entity=${manual.entity}&revision=${current.id}`}>open one</Link></>}</>}</div>
      )}
      {current && !(current.step === "published" || current.step === "repository") && (
        <div className="steps mb-5">
          {STEPS.filter((st) => st !== "repository" || manual.to_tmcad_repository).map((st, i) => (
            <div key={st} className={"step" + (i < stepIdx ? " done" : i === stepIdx ? " now" : "")}><i /><span>{STEP_LABEL[st]}</span></div>
          ))}
        </div>
      )}

      <div className="tabs mb-4">
        {tabs.map(([k, l]) => <Link key={k} href={`/docs/manual/${manual.id}?tab=${k}${current ? `&rev=${current.id}` : ""}`} className={"tab" + (tab === k ? " on" : "")}>{l}</Link>)}
        {published.length > 1 && <span className="mini ml-auto">Other published revisions: {published.slice(1).map((r) => <Link key={r.id} className="underline mr-2" href={`/docs/manual/${manual.id}?rev=${r.id}`}>Rev {r.rev}</Link>)}</span>}
      </div>

      {tab === "read" && current && <AskManual manualId={manual.id} revisionId={current.id} rev={current.rev} />}
      {(tab === "read" || tab === "changed") && current && s.person && !mine?.acknowledged_at && published[0]?.id === current.id && <ReadEnd manualId={manual.id} revId={current.id} />}
      {tab === "read" && current && (
        <Reader manualId={manual.id} revId={current.id} parts={parts} toc={toc} initialQuery={q} changedRefs={changedRefs} initialChange={chg}
          plate={active ? (() => { const st = (active.body as { page_start?: { pg: string; date: string; rev: string; logo?: string } | null }).page_start ?? null; const pad = (n: number) => String(n).padStart(2, "0");
            return { brand: ENT[manual.entity]?.name ?? manual.entity, code: manual.code, docTitle: manual.title, issue: current.issue, rev: current.rev, pg: st?.pg ?? active.body.pages?.[0] ?? "", date: st?.date ?? (current.published_at ? frd(current.published_at) : ""), pageRev: st?.rev || `${pad(current.issue)} / ${current.rev}`, owner: ENT[manual.entity]?.name ?? manual.entity, logo: st?.logo, fbDate: current.published_at ? frd(current.published_at) : "", fbRev: `${pad(current.issue)} / ${current.rev}` }; })() : null}
          active={active ? { ref: active.ref, title: active.title, html: activeHtml, part: partOf(active.ref), pages: active.body.pages?.length ?? 0, cover: /^(cover|couverture|page de garde)$/i.test((active.title ?? "").trim()) } : null} />
      )}
      {tab === "read" && !current && <section className="card"><div className="cb text-slate6">No revision to read yet.</div></section>}

      {tab === "changed" && (
        <section className="card"><div className="ch"><span className="eyebrow">What changed in Rev {current?.rev ?? "—"}{baseRevLabel ? `, compared with ${baseRevLabel}` : ""}</span><span className="mini">{changes.length ? `${nChanges} change${nChanges === 1 ? "" : "s"} in ${changes.length} chapter${changes.length === 1 ? "" : "s"}` : "no change to show"}</span></div>
          <div className="cb">
            <div className="chgsum">
              <div className="eyebrow mb-1">In short</div>
              {current && canAudience ? <ChangeSummary revisionId={current.id} initial={summaryText} />
                : summaryText ? <p style={{ whiteSpace: "pre-line" }}>{summaryText}</p> : <p className="text-slate6">No summary has been written for this revision.</p>}
            </div>
            {!changes.length && <p className="mb-3">{sections.some((x) => x.changed) ? "This revision came into S.A.M. alone: there is no earlier text to compare it with, and no passage is marked as revised. Read it in “Read”." : "No chapter is marked as changed in this revision."}</p>}
            {changes.length > 0 && (
              <div className="chgwrap">
                <nav className="chgnav" aria-label="Chapters revised">
                  <div className="eyebrow mb-1">Chapters revised</div>
                  {changes.map((c) => <a key={c.id} href={`#c-${c.id}`}><span className="mono">{c.ref}</span><span className="t">{c.title}</span><b>{c.rows ? c.rows.filter((r, i, a) => r.kind !== "same" && (i === 0 || a[i - 1].kind === "same")).length : c.groups.length || ""}</b></a>)}
                  {changedRefs.length > 0 && current && <Link className="btn primary mt-3" href={`/docs/manual/${manual.id}?rev=${current.id}&sec=${encodeURIComponent(changedRefs[0])}&chg=first`}>Read them in the text ›</Link>}
                </nav>
                <div className="min-w-0">
                  {changes.map((c) => (
                    <div key={c.id} id={`c-${c.id}`} className="wchg">
                      <div className="wchg-h"><span className="mono">{c.ref}</span> <b>{c.title}</b>{c.note && <span className="pill amber">{c.note}</span>}<Link className="mini underline ml-auto" href={`/docs/manual/${manual.id}?rev=${current?.id}&sec=${encodeURIComponent(c.ref)}${c.groups.length || c.rows ? "&chg=first" : ""}`}>Open the chapter ›</Link></div>
                      {c.rows ? <DiffTable rows={c.rows} left={baseRevLabel} right={`Rev ${current?.rev}`} />
                        : c.groups.length ? <div className="wchg-pass">{c.groups.map((g, gi) => (
                            <div key={gi} className="chgitem">
                              {g.heading && (gi === 0 || c.groups[gi - 1].heading !== g.heading) && <div className="chgitem-h">{g.heading}</div>}
                              <Link className="chgitem-b" href={`/docs/manual/${manual.id}?rev=${current?.id}&sec=${encodeURIComponent(c.ref)}&chg=${encodeURIComponent(g.key || "first")}`} title="Open the text at this passage">
                                {g.lines.slice(0, 4).map((t, i) => <p key={i}>{t}</p>)}
                                {g.lines.length > 4 && <p className="mini">and {g.lines.length - 4} more line{g.lines.length - 4 === 1 ? "" : "s"} in this passage</p>}
                                <span className="chgitem-go">read in the text ›</span>
                              </Link>
                            </div>))}</div>
                        : <p className="mini" style={{ padding: "8px 12px" }}>{c.note}</p>}
                    </div>
                  ))}
                  {!baseRevLabel && <p className="mini mb-2">These are the passages marked as revised by the publisher of the manual. The earlier wording is not in S.A.M.: a before / after comparison will be shown from the next revision.</p>}
                  {unmarked.length > 0 && <p className="mini mb-2">Also carrying this revision number, with no passage marked: {unmarked.map((u, i) => <span key={u.ref}>{i ? ", " : ""}<Link className="underline" href={`/docs/manual/${manual.id}?rev=${current?.id}&sec=${encodeURIComponent(u.ref)}`}>{u.ref}</Link></span>)}.</p>}
                  {frontCount > 0 && <p className="mini mb-2">The cover, tables of contents and lists of pages were reissued too ({frontCount}): they are not listed.</p>}
                </div>
              </div>
            )}
            {current && s.person && !mine?.acknowledged_at && published[0]?.id === current.id && (
              <form action={acknowledge} className="mt-5"><input type="hidden" name="revision_id" value={current.id} /><input type="hidden" name="manual_id" value={manual.id} />
                <button className="btn primary" type="submit">I have read the changes of Rev {current.rev}</button></form>
            )}
          </div>
        </section>
      )}

      {tab === "history" && office && (
        <section className="card"><table className="tbl">
          <thead><tr><th>Issue / Rev</th><th>Step</th><th>Authority route</th><th>Published</th><th>Summary</th></tr></thead>
          <tbody>{revs.map((r) => (
            <tr key={r.id}><td className="mono"><Link className="underline" href={`/docs/manual/${manual.id}?rev=${r.id}`}>Iss {r.issue} Rev {r.rev}</Link></td><td>{STEP_LABEL[r.step]}</td><td className="mini">{r.authority_route ?? "—"}{r.authority_ref ? `, ${r.authority_ref}` : ""}</td><td className="mono">{frd(r.published_at)}</td><td className="mini">{r.summary}</td></tr>
          ))}</tbody>
        </table></section>
      )}

      {tab === "readers" && office && (<>
        <section className="card mb-4"><div className="ch"><span className="eyebrow">Readers, Rev {current?.rev}</span>
          <span className="mini">{expected.length === 0 ? <>no one attached to {ENT[manual.entity]?.name ?? manual.entity} yet. People arrive at their first sign-in once their Microsoft 365 group is mapped: <Link href="/set/groups" className="underline">Settings › Entra groups sync</Link></> : <>{expected.filter((p) => readings.some((r) => r.person_id === p.id && r.acknowledged_at)).length} / {expected.length} acknowledged</>}</span></div>
          <table className="tbl"><thead><tr><th>Person</th><th>Post</th><th>Acknowledged</th><th>Via</th></tr></thead>
            <tbody>
              {expected.map((p) => { const r = readings.find((x) => x.person_id === p.id); return (
                <tr key={p.id}><td><b>{p.display_name}</b><div className="mini">{p.job_title}</div></td><td className="mini">{p.roles.join(", ")}</td>
                  <td className="mono">{r?.acknowledged_at ? frdt(r.acknowledged_at) : <span className="pill amber">to read</span>}</td><td className="mini">{r?.via === "opened" ? "opened in S.A.M." : r?.via === "reading" ? "read to the end in S.A.M." : r?.via === "teams" ? "Teams" : r?.via === "app" ? "button in S.A.M." : r?.via ?? ""}</td></tr>); })}
              {readings.filter((r) => r.acknowledged_at && !expected.some((p) => p.id === r.person_id)).map((r) => (
                <tr key={r.person_id}><td><b>{r.people?.display_name}</b><div className="mini">{r.people?.job_title} · not in the readers list</div></td><td /><td className="mono">{frdt(r.acknowledged_at)}</td><td className="mini">{r.via ?? ""}</td></tr>))}
              {!expected.length && <tr><td colSpan={4} className="p-5 text-slate6">Nobody must read this manual with the current list (below).</td></tr>}
            </tbody></table>
        </section>
        <section className="card"><div className="ch"><span className="eyebrow">Who must read this manual</span><span className="mini">{audienceText}</span></div>
          {canAudience ? (
            <form action={saveAudience} className="cb">
              <input type="hidden" name="manual_id" value={manual.id} />
              <label className="flex items-center gap-2 mb-3"><input type="checkbox" name="all" defaultChecked={audience.includes("ALL")} /> <b>All staff of {ENT[manual.entity]?.name ?? manual.entity}</b><span className="mini">(everyone attached to the entity; group functions only when named below)</span></label>
              <div className="eyebrow mb-1">Post holders and their deputies <span className="mini" style={{ fontWeight: 400 }}>posts of {ENT[manual.entity]?.name ?? manual.entity}, from NP management</span></div>
              <div className="audgrid mb-3">{entityPosts.map((p) => <label key={p} className="audchk"><input type="checkbox" name="post" value={p} defaultChecked={audience.includes(`ROLE:${p}`)} /> {p}</label>)}</div>
              <div className="eyebrow mb-1">People by name</div>
              <div className="audgrid people mb-3">{entityPeople.map((p) => <label key={p.id} className="audchk"><input type="checkbox" name="person" value={p.id} defaultChecked={audience.includes(`PERSON:${p.id}`)} /> {p.display_name}<span className="mini"> {p.roles.join(", ")}</span></label>)}
                {!entityPeople.length && <span className="mini">Nobody of this entity has signed in to S.A.M. yet.</span>}</div>
              <button className="btn primary" type="submit">Save the readers list</button>
              <p className="mini mt-2">Used for the update notice at each publication and for the reading status above. Aircraft-type filtering for crews comes with “My manuals”.</p>
            </form>
          ) : <div className="cb mini">Set by Compliance or the manual's owner ({manual.owner_role}).</div>}
        </section>
      </>)}
      {s.superadmin && !s.viewAs && isTestObj(manual.code, manual.title) && <DeleteTest kind="manual" id={manual.id} what={`${manual.code}, ${manual.title}, every revision`} />}
    </>
  );
}

function Words({ w }: { w: Word[] }) {
  return <>{w.map((x, i) => x.k === "=" ? <span key={i}>{x.t} </span> : x.k === "+" ? <ins key={i}>{x.t} </ins> : <del key={i}>{x.t} </del>)}</>;
}
/** Side by side; unchanged paragraphs are folded, one kept on each side of a change for context. */
function DiffTable({ rows, left, right }: { rows: Row[]; left: string; right: string }) {
  const changedAt = (i: number) => !!rows[i] && rows[i].kind !== "same";
  const keep = rows.map((_, i) => changedAt(i) || changedAt(i - 1) || changedAt(i + 1));
  const out: ReactNode[] = []; let folded = 0;
  rows.forEach((r, i) => {
    if (!keep[i]) { folded++; return; }
    if (folded) { out.push(<tr key={`f${i}`} className="fold"><td colSpan={2}>⋯ {folded} unchanged paragraph{folded === 1 ? "" : "s"}</td></tr>); folded = 0; }
    out.push(<tr key={i} className={r.kind}><td><Words w={r.left} /></td><td><Words w={r.right} /></td></tr>);
  });
  if (folded) out.push(<tr key="fend" className="fold"><td colSpan={2}>⋯ {folded} unchanged paragraph{folded === 1 ? "" : "s"}</td></tr>);
  if (!rows.some((r) => r.kind !== "same")) return <p className="mini">Marked as changed, but the text is identical to {left} (formatting only).</p>;
  return <table className="wdiff"><thead><tr><th>{left}</th><th>{right}</th></tr></thead><tbody>{out}</tbody></table>;
}
